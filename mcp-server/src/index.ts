#!/usr/bin/env node

import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Directorio raíz del proyecto Foundry (`/sc`).
 * Se resuelve por defecto como `../sc` respecto a `/mcp-server` (tanto desde `src/` como desde `dist/`),
 * y puede sobreescribirse mediante la variable de entorno `FOUNDRY_PROJECT_DIR`.
 */
const FOUNDRY_PROJECT_DIR = process.env.FOUNDRY_PROJECT_DIR
  ? path.resolve(process.env.FOUNDRY_PROJECT_DIR)
  : path.resolve(__dirname, "../../sc");

const DEFAULT_ANVIL_RPC_URL = "http://127.0.0.1:8545";
const MAX_EXEC_BUFFER = 10 * 1024 * 1024; // 10 MB

const EVM_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;
const BYTES32_HEX_REGEX = /^0x[a-fA-F0-9]{64}$/;
const UINT_STRING_REGEX = /^\d+$/;

const CERTIFICATE_TUPLE_RETURN =
  "((uint256,bytes32,address,address,uint8,string,uint256,uint256,uint8,string))";
const REVOCATION_TUPLE_RETURN = "((uint256,bytes32,address,string,uint256))";
const ISSUER_TUPLE_RETURN =
  "((address,string,string,string,uint8,bool,uint256,uint256,uint256))";

interface CommandResult {
  success: boolean;
  exitCode: number;
  command: string;
  cwd: string;
  stdout: string;
  stderr: string;
}

/**
 * Construye el entorno de ejecución asegurando que `~/.foundry/bin` forme parte del `PATH`.
 * Esto permite que clientes MCP gráficos o de IDE encuentren `forge` y `cast` aunque no carguen `~/.bashrc`.
 */
function buildFoundryEnv(): NodeJS.ProcessEnv {
  const foundryBin = path.join(os.homedir(), ".foundry", "bin");
  const currentPath = process.env.PATH ?? "";
  const pathParts = currentPath.split(path.delimiter).filter(Boolean);

  if (!pathParts.includes(foundryBin)) {
    pathParts.unshift(foundryBin);
  }

  return {
    ...process.env,
    PATH: pathParts.join(path.delimiter),
  };
}

/**
 * Ejecuta un binario externo de forma segura (`execFile`, sin shell intermedia) evitando inyección de comandos.
 */
async function runFoundryCommand(
  binary: "forge" | "cast",
  args: string[],
  timeoutMs = 120_000,
): Promise<CommandResult> {
  const printableCommand = [binary, ...args].join(" ");

  try {
    const { stdout, stderr } = await execFileAsync(binary, args, {
      cwd: FOUNDRY_PROJECT_DIR,
      env: buildFoundryEnv(),
      timeout: timeoutMs,
      maxBuffer: MAX_EXEC_BUFFER,
    });

    return {
      success: true,
      exitCode: 0,
      command: printableCommand,
      cwd: FOUNDRY_PROJECT_DIR,
      stdout: stdout.trim(),
      stderr: stderr.trim(),
    };
  } catch (error: unknown) {
    const err = error as {
      code?: number | string;
      stdout?: string;
      stderr?: string;
      message?: string;
    };

    const exitCode = typeof err.code === "number" ? err.code : 1;
    const stdout = (err.stdout ?? "").trim();
    const stderr = (err.stderr ?? err.message ?? "Error desconocido ejecutando Foundry").trim();

    return {
      success: false,
      exitCode,
      command: printableCommand,
      cwd: FOUNDRY_PROJECT_DIR,
      stdout,
      stderr,
    };
  }
}

/**
 * Realiza una llamada JSON-RPC directa como respaldo cuando `cast` no está disponible o para diagnóstico rápido.
 */
async function callJsonRpc(rpcUrl: string, method: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);

  try {
    const response = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method,
        params: [],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    const payload = (await response.json()) as {
      result?: string;
      error?: { code: number; message: string };
    };

    if (payload.error) {
      throw new Error(`RPC error ${payload.error.code}: ${payload.error.message}`);
    }
    if (typeof payload.result !== "string") {
      throw new Error(`Respuesta RPC inesperada para ${method}`);
    }

    return payload.result;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Formatea una respuesta JSON legible para el cliente MCP.
 */
function toToolResponse(payload: unknown, isError = false) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
    isError,
  };
}

const server = new McpServer({
  name: "pfm4-foundry-mcp-server",
  version: "1.0.0",
});

// =============================================================================
// Tool 1: run_forge_build
// =============================================================================

server.tool(
  "run_forge_build",
  "Compila los contratos inteligentes Solidity en /sc ejecutando `forge build` y devuelve la salida y estado.",
  {
    force: z
      .boolean()
      .optional()
      .describe("Fuerza recompilación limpia pasando `--force`."),
    sizes: z
      .boolean()
      .optional()
      .describe("Muestra el tamaño en bytes de los contratos compilados pasando `--sizes`."),
  },
  async ({ force, sizes }) => {
    const args: string[] = ["build"];
    if (force) args.push("--force");
    if (sizes) args.push("--sizes");

    const result = await runFoundryCommand("forge", args, 120_000);
    return toToolResponse(result, !result.success);
  },
);

// =============================================================================
// Tool 2: run_forge_test
// =============================================================================

server.tool(
  "run_forge_test",
  "Ejecuta la suite de pruebas de Foundry (`forge test`) en /sc con soporte para filtro de test y nivel de verbosidad.",
  {
    matchTest: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .describe("Patrón regex opcional para filtrar pruebas (`--match-test`)."),
    matchContract: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .describe("Patrón regex opcional para filtrar contrato de pruebas (`--match-contract`)."),
    verbosity: z
      .enum(["-v", "-vv", "-vvv", "-vvvv", "-vvvvv"])
      .optional()
      .default("-vv")
      .describe("Nivel de verbosidad de Foundry (por defecto `-vv`)."),
    gasReport: z
      .boolean()
      .optional()
      .describe("Incluye reporte de consumo de gas (`--gas-report`)."),
  },
  async ({ matchTest, matchContract, verbosity, gasReport }) => {
    const args: string[] = ["test", verbosity];

    if (matchTest) {
      args.push("--match-test", matchTest);
    }
    if (matchContract) {
      args.push("--match-contract", matchContract);
    }
    if (gasReport) {
      args.push("--gas-report");
    }

    const result = await runFoundryCommand("forge", args, 180_000);
    return toToolResponse(result, !result.success);
  },
);

// =============================================================================
// Tool 3: check_anvil_status
// =============================================================================

server.tool(
  "check_anvil_status",
  "Comprueba si un nodo Anvil (o nodo EVM) responde en la URL RPC indicada usando `cast chain-id` con respaldo JSON-RPC.",
  {
    rpcUrl: z
      .string()
      .url()
      .refine((u) => u.startsWith("http://") || u.startsWith("https://"), {
        message: "rpcUrl debe comenzar con http:// o https://",
      })
      .optional()
      .default(DEFAULT_ANVIL_RPC_URL)
      .describe("URL RPC del nodo a comprobar (por defecto `http://127.0.0.1:8545`)."),
  },
  async ({ rpcUrl }) => {
    const chainIdRes = await runFoundryCommand(
      "cast",
      ["chain-id", "--rpc-url", rpcUrl],
      10_000,
    );

    if (chainIdRes.success && chainIdRes.stdout.length > 0) {
      const blockRes = await runFoundryCommand(
        "cast",
        ["block-number", "--rpc-url", rpcUrl],
        10_000,
      );

      return toToolResponse({
        online: true,
        method: "cast",
        rpcUrl,
        chainId: Number.parseInt(chainIdRes.stdout, 10),
        blockNumber: blockRes.success ? Number.parseInt(blockRes.stdout, 10) : null,
      });
    }

    // Respaldo directo por JSON-RPC en caso de que cast falle por entorno
    try {
      const [chainIdHex, blockNumberHex] = await Promise.all([
        callJsonRpc(rpcUrl, "eth_chainId"),
        callJsonRpc(rpcUrl, "eth_blockNumber"),
      ]);

      return toToolResponse({
        online: true,
        method: "json-rpc-fallback",
        rpcUrl,
        chainId: Number.parseInt(chainIdHex, 16),
        blockNumber: Number.parseInt(blockNumberHex, 16),
        castWarning: chainIdRes.stderr || undefined,
      });
    } catch (rpcErr: unknown) {
      const rpcMessage = rpcErr instanceof Error ? rpcErr.message : String(rpcErr);
      return toToolResponse(
        {
          online: false,
          rpcUrl,
          message: "No se detectó un nodo Anvil/EVM respondiendo en la URL indicada.",
          castError: chainIdRes.stderr || undefined,
          rpcError: rpcMessage,
        },
        false,
      );
    }
  },
);

// =============================================================================
// Tool 4: get_certificate_onchain
// =============================================================================

server.tool(
  "get_certificate_onchain",
  "Consulta datos o estado on-chain del contrato `AcademicCertification` mediante `cast call` (por ID, hash SHA-256, existencia, expiración, revocación, emisor o firma personalizada).",
  {
    contractAddress: z
      .string()
      .regex(EVM_ADDRESS_REGEX, "Debe ser una dirección EVM válida (0x + 40 caracteres hex).")
      .describe("Dirección del contrato `AcademicCertification` desplegado."),
    rpcUrl: z
      .string()
      .url()
      .refine((u) => u.startsWith("http://") || u.startsWith("https://"), {
        message: "rpcUrl debe comenzar con http:// o https://",
      })
      .optional()
      .default(DEFAULT_ANVIL_RPC_URL)
      .describe("URL RPC del nodo EVM (por defecto `http://127.0.0.1:8545`)."),
    queryType: z
      .enum(["byId", "byHash", "exists", "isExpired", "revocation", "issuer", "custom"])
      .optional()
      .describe(
        "Tipo de consulta predefinida (`byId`, `byHash`, `exists`, `isExpired`, `revocation`, `issuer`) o `custom` para firma libre.",
      ),
    certificateId: z
      .union([z.number().int().positive(), z.string().regex(UINT_STRING_REGEX)])
      .optional()
      .describe("ID numérico del certificado (usado en `byId`, `isExpired`, `revocation`)."),
    certificateHash: z
      .string()
      .regex(BYTES32_HEX_REGEX, "Debe ser un hash bytes32 válido (0x + 64 caracteres hex).")
      .optional()
      .describe("Hash SHA-256 `bytes32` del certificado (usado en `byHash`, `exists`)."),
    issuerAddress: z
      .string()
      .regex(EVM_ADDRESS_REGEX, "Debe ser una dirección EVM válida.")
      .optional()
      .describe("Dirección de institución emisora (usado en `issuer`)."),
    signature: z
      .string()
      .min(3)
      .max(300)
      .optional()
      .describe(
        "Firma Solidity para modo `custom` (ej. `admin()(address)` o `getRecipientCertificates(address)(uint256[])`).",
      ),
    args: z
      .array(z.string())
      .optional()
      .describe("Argumentos posicionales para `cast call` en modo `custom`."),
  },
  async ({
    contractAddress,
    rpcUrl,
    queryType,
    certificateId,
    certificateHash,
    issuerAddress,
    signature,
    args,
  }) => {
    // Inferencia conveniente del tipo de consulta si no se especificó explícitamente
    const resolvedQueryType =
      queryType ??
      (signature
        ? "custom"
        : certificateHash
          ? "byHash"
          : certificateId !== undefined
            ? "byId"
            : issuerAddress
              ? "issuer"
              : undefined);

    if (!resolvedQueryType) {
      return toToolResponse(
        {
          success: false,
          error:
            "Debes especificar `queryType` o proporcionar `certificateId`, `certificateHash`, `issuerAddress` o `signature`.",
        },
        true,
      );
    }

    let resolvedSignature: string;
    let resolvedArgs: string[];

    switch (resolvedQueryType) {
      case "byId": {
        if (certificateId === undefined) {
          return toToolResponse(
            { success: false, error: "El modo `byId` requiere `certificateId`." },
            true,
          );
        }
        resolvedSignature = `getCertificate(uint256)${CERTIFICATE_TUPLE_RETURN}`;
        resolvedArgs = [String(certificateId)];
        break;
      }
      case "byHash": {
        if (!certificateHash) {
          return toToolResponse(
            { success: false, error: "El modo `byHash` requiere `certificateHash`." },
            true,
          );
        }
        resolvedSignature = `getCertificateByHash(bytes32)${CERTIFICATE_TUPLE_RETURN}`;
        resolvedArgs = [certificateHash];
        break;
      }
      case "exists": {
        if (!certificateHash) {
          return toToolResponse(
            { success: false, error: "El modo `exists` requiere `certificateHash`." },
            true,
          );
        }
        resolvedSignature = "certificateExists(bytes32)(bool)";
        resolvedArgs = [certificateHash];
        break;
      }
      case "isExpired": {
        if (certificateId === undefined) {
          return toToolResponse(
            { success: false, error: "El modo `isExpired` requiere `certificateId`." },
            true,
          );
        }
        resolvedSignature = "isCertificateExpired(uint256)(bool)";
        resolvedArgs = [String(certificateId)];
        break;
      }
      case "revocation": {
        if (certificateId === undefined) {
          return toToolResponse(
            { success: false, error: "El modo `revocation` requiere `certificateId`." },
            true,
          );
        }
        resolvedSignature = `getRevocation(uint256)${REVOCATION_TUPLE_RETURN}`;
        resolvedArgs = [String(certificateId)];
        break;
      }
      case "issuer": {
        if (!issuerAddress) {
          return toToolResponse(
            { success: false, error: "El modo `issuer` requiere `issuerAddress`." },
            true,
          );
        }
        resolvedSignature = `getIssuer(address)${ISSUER_TUPLE_RETURN}`;
        resolvedArgs = [issuerAddress];
        break;
      }
      case "custom": {
        if (!signature) {
          return toToolResponse(
            { success: false, error: "El modo `custom` requiere `signature`." },
            true,
          );
        }
        resolvedSignature = signature;
        resolvedArgs = args ?? [];
        break;
      }
    }

    const castArgs = [
      "call",
      contractAddress,
      resolvedSignature,
      ...resolvedArgs,
      "--rpc-url",
      rpcUrl,
    ];

    const result = await runFoundryCommand("cast", castArgs, 20_000);

    return toToolResponse(
      {
        ...result,
        queryType: resolvedQueryType,
        contractAddress,
        rpcUrl,
        signature: resolvedSignature,
        args: resolvedArgs,
      },
      !result.success,
    );
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(
    `[pfm4-foundry-mcp-server] Iniciado sobre stdio (proyecto Foundry: ${FOUNDRY_PROJECT_DIR})`,
  );
}

main().catch((error) => {
  console.error("[pfm4-foundry-mcp-server] Error fatal:", error);
  process.exit(1);
});
