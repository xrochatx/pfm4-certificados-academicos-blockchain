# Servidor MCP de Foundry — PFM 4 (Certificación Académica Digital en Blockchain)

Servidor **Model Context Protocol (MCP)** implementado en Node.js y TypeScript sobre transporte **stdio** (`@modelcontextprotocol/sdk`) que expone herramientas reales de **Foundry** (`forge` y `cast`) apuntando al proyecto de contratos inteligentes en `../sc`.

---

## Herramientas expuestas

| Herramienta | Descripción | Parámetros principales |
| :--- | :--- | :--- |
| `run_forge_build` | Ejecuta `forge build` en `../sc` y devuelve salida/estado. | `force?` (`boolean`), `sizes?` (`boolean`) |
| `run_forge_test` | Ejecuta `forge test` en `../sc` con filtros y verbosidad configurables. | `matchTest?` (`string`), `matchContract?` (`string`), `verbosity?` (`-v`..`-vvvvv`, defecto `-vv`), `gasReport?` (`boolean`) |
| `check_anvil_status` | Verifica si un nodo Anvil/EVM responde mediante `cast chain-id` (con respaldo JSON-RPC). | `rpcUrl?` (`string`, defecto `http://127.0.0.1:8545`) |
| `get_certificate_onchain` | Consulta certificados, estado de expiración, revocación, emisores o llamadas personalizadas con `cast call`. | `contractAddress` (`0x...`), `rpcUrl?`, `queryType?` (`byId`, `byHash`, `exists`, `isExpired`, `revocation`, `issuer`, `custom`), `certificateId?`, `certificateHash?`, `issuerAddress?`, `signature?`, `args?` |

---

## Requisitos previos

- **Node.js** `>= 20` y **npm**
- **Foundry** instalado (`forge`, `cast`, `anvil` en `PATH` o en `~/.foundry/bin`)
- Contratos inteligentes ubicados en `../sc` (configurable mediante la variable de entorno opcional `FOUNDRY_PROJECT_DIR`)

---

## Instalación y compilación

Desde el directorio `/mcp-server`:

```bash
npm install
npm run build
```

Para ejecutarlo manualmente en modo stdio:

```bash
npm start
```

---

## Conexión a un cliente MCP

Agrega la siguiente entrada en la configuración MCP de tu IDE o cliente compatible (por ejemplo, **Antigravity IDE**, **Claude Desktop**, **Cursor** o clientes CLI MCP):

```json
{
  "mcpServers": {
    "pfm4-foundry": {
      "command": "node",
      "args": [
        "/home/xrochatx/proyectos/pfm-certificacion-academica/mcp-server/dist/index.js"
      ],
      "env": {
        "FOUNDRY_PROJECT_DIR": "/home/xrochatx/proyectos/pfm-certificacion-academica/sc"
      }
    }
  }
}
```

> **Nota de seguridad:** Todas las invocaciones a `forge` y `cast` se ejecutan mediante `child_process.execFile` (sin shell intermedia) y con validación estricta de esquemas mediante `zod`. Este servidor realiza únicamente operaciones de compilación, testing y lecturas on-chain (`cast call`), por lo que no requiere ni almacena claves privadas.
