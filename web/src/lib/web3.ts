import {
  Contract,
  Interface,
  JsonRpcProvider,
  type Provider,
  type Signer,
  isAddress,
  sha256,
  toUtf8Bytes,
} from "ethers";
import {
  ACADEMIC_CERTIFICATION_ABI,
  DEFAULT_CHAIN_ID,
  getNetworkConfig,
} from "@/contracts/config";

// =============================================================================
// Enums & Domain Types (sincronizados con AcademicCertification.sol)
// =============================================================================

export enum CertificateType {
  Diploma = 0,
  Certificate = 1,
  Badge = 2,
  Transcript = 3,
  Recognition = 4,
  Professional = 5,
}

export enum CertificateStatus {
  Valid = 0,
  Revoked = 1,
  Expired = 2,
}

export enum IssuerStatus {
  Active = 0,
  Suspended = 1,
  Revoked = 2,
}

export const CERTIFICATE_TYPE_LABELS: Record<CertificateType, string> = {
  [CertificateType.Diploma]: "Diploma",
  [CertificateType.Certificate]: "Certificado",
  [CertificateType.Badge]: "Insignia Digital",
  [CertificateType.Transcript]: "Expediente Académico",
  [CertificateType.Recognition]: "Reconocimiento",
  [CertificateType.Professional]: "Certificación Profesional",
};

export const CERTIFICATE_STATUS_LABELS: Record<CertificateStatus, string> = {
  [CertificateStatus.Valid]: "Valid",
  [CertificateStatus.Revoked]: "Revoked",
  [CertificateStatus.Expired]: "Expired",
};

export const ISSUER_STATUS_LABELS: Record<IssuerStatus, string> = {
  [IssuerStatus.Active]: "Active",
  [IssuerStatus.Suspended]: "Suspended",
  [IssuerStatus.Revoked]: "Revoked",
};

export interface CertificateData {
  id: number;
  certificateHash: string;
  issuer: string;
  recipient: string;
  certificateType: CertificateType;
  programName: string;
  issuedDate: number;
  expiryDate: number;
  status: CertificateStatus;
  metadataURI: string;
}

export interface IssuerData {
  issuerAddress: string;
  name: string;
  institutionId: string;
  metadataURI: string;
  status: IssuerStatus;
  isVerified: boolean;
  registeredDate: number;
  totalIssued: number;
  totalRevoked: number;
}

export interface RevocationData {
  certificateId: number;
  certificateHash: string;
  revokedBy: string;
  reason: string;
  revocationDate: number;
}

export interface ContractStats {
  admin: string;
  certificateCounter: number;
  totalCertificatesIssued: number;
  totalCertificatesRevoked: number;
  totalIssuers: number;
}

export interface CertificateJsonDocument {
  schemaVersion: string;
  standard: string;
  recipient: string;
  recipientName: string;
  certificateType: CertificateType;
  certificateTypeLabel: string;
  programName: string;
  issuer: string;
  issuerName: string;
  institutionId: string;
  issuedAtISO: string;
  expiryDate: number;
  metadataURI: string;
  notes?: string;
}

export interface IssueCertificateParams {
  certificateHash: string;
  recipient: string;
  certificateType: CertificateType;
  programName: string;
  expiryDate: number;
  metadataURI: string;
}

export interface RegisterIssuerParams {
  issuerAddress: string;
  name: string;
  institutionId: string;
  metadataURI: string;
}

export interface VerificationResult {
  found: boolean;
  isValid: boolean;
  effectiveStatus: CertificateStatus | null;
  certificate: CertificateData | null;
  revocation: RevocationData | null;
  issuer: IssuerData | null;
  computedHash?: string;
}

// =============================================================================
// Utilidades criptográficas y de formateo seguro de BigInt
// =============================================================================

const BYTES32_REGEX = /^0x[a-fA-F0-9]{64}$/;
const contractInterface = new Interface(ACADEMIC_CERTIFICATION_ABI);

export function toSafeNumber(value: bigint | number | string): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number(value);
  return Number(value);
}

export function isValidBytes32(hash: string): boolean {
  return BYTES32_REGEX.test(hash.trim());
}

export function isValidEvmAddress(address: string): boolean {
  return isAddress(address.trim());
}

export function shortenAddress(address: string, chars = 4): string {
  if (!address || address.length < chars * 2 + 2) return address;
  return `${address.slice(0, chars + 2)}...${address.slice(-chars)}`;
}

export function formatUnixTimestamp(timestamp: number): string {
  if (!timestamp || timestamp <= 0) return "Sin vencimiento";
  return new Date(timestamp * 1000).toLocaleString("es-ES", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/**
 * Calcula el hash SHA-256 (`bytes32` con prefijo `0x`) de una cadena UTF-8.
 * Determinista en navegador y SSR, compatible 1:1 con `sha256(...)` en Solidity.
 */
export function computeSha256Hex(input: string): string {
  return sha256(toUtf8Bytes(input));
}

/**
 * Serializa de forma determinista el documento JSON del certificado para hashing y descarga.
 */
export function serializeCertificateJson(doc: CertificateJsonDocument): string {
  return JSON.stringify(doc, null, 2);
}

/**
 * Decodifica errores personalizados del contrato `AcademicCertification` y errores RPC en mensajes claros.
 */
export function decodeContractError(error: unknown): string {
  const err = error as {
    code?: string | number;
    shortMessage?: string;
    reason?: string;
    message?: string;
    data?: string;
    info?: { error?: { data?: string; message?: string } };
  };

  if (err?.code === "ACTION_REJECTED" || err?.code === 4001) {
    return "Transacción cancelada por el usuario en la wallet.";
  }

  const revertData = err?.data || err?.info?.error?.data;
  if (typeof revertData === "string" && revertData.startsWith("0x") && revertData.length >= 10) {
    try {
      const parsed = contractInterface.parseError(revertData);
      if (parsed) {
        switch (parsed.name) {
          case "OnlyAdmin":
            return "Acción restringida exclusivamente al administrador del contrato.";
          case "NotAuthorizedIssuer":
            return "Tu cuenta no es un emisor verificado y activo (Active).";
          case "UnauthorizedIssuerRegistration":
            return "Solo la propia institución o el administrador pueden registrar esa dirección.";
          case "ZeroAddress":
            return "La dirección proporcionada no puede ser la dirección cero (0x0).";
          case "EmptyString":
            return `El campo obligatorio "${String(parsed.args[0])}" no puede estar vacío.`;
          case "InvalidCertificateHash":
            return "El hash SHA-256 del certificado es inválido (bytes32 cero).";
          case "DuplicateCertificateHash":
            return "Este hash SHA-256 ya fue emitido anteriormente en blockchain.";
          case "IssuerAlreadyRegistered":
            return "Esta institución emisora ya se encuentra registrada.";
          case "IssuerNotRegistered":
            return "La dirección consultada no corresponde a un emisor registrado.";
          case "IssuerAlreadyVerified":
            return "Este emisor ya fue verificado previamente.";
          case "IssuerStatusUnchanged":
            return "El emisor ya posee el estado seleccionado.";
          case "CertificateNotFound":
            return `No existe ningún certificado con el ID #${String(parsed.args[0])}.`;
          case "CertificateHashNotFound":
            return "No existe ningún certificado registrado con ese hash SHA-256.";
          case "CertificateAlreadyRevoked":
            return `El certificado #${String(parsed.args[0])} ya fue revocado anteriormente.`;
          case "CertificateNotRevoked":
            return `El certificado #${String(parsed.args[0])} no ha sido revocado.`;
          case "UnauthorizedCertificateRevoker":
            return "Solo la institución emisora original puede revocar este certificado.";
          case "InvalidExpiryDate":
            return "La fecha de expiración debe ser estrictamente futura (o 0 si no expira).";
          case "EmptyBatch":
            return "El lote debe contener al menos un certificado.";
          default:
            return `Error del contrato: ${parsed.name}`;
        }
      }
    } catch {
      // Continuar con fallback genérico
    }
  }

  if (err?.reason) return err.reason;
  if (err?.shortMessage) return err.shortMessage;
  if (err?.info?.error?.message) return err.info.error.message;
  if (err?.message) return err.message;
  return "Error inesperado al comunicarse con el contrato inteligente.";
}

// =============================================================================
// Parsers de tuplas retornadas por ethers v6
// =============================================================================

function parseCertificateTuple(raw: {
  id: bigint;
  certificateHash: string;
  issuer: string;
  recipient: string;
  certificateType: bigint;
  programName: string;
  issuedDate: bigint;
  expiryDate: bigint;
  status: bigint;
  metadataURI: string;
}): CertificateData {
  return {
    id: toSafeNumber(raw.id),
    certificateHash: raw.certificateHash,
    issuer: raw.issuer,
    recipient: raw.recipient,
    certificateType: toSafeNumber(raw.certificateType) as CertificateType,
    programName: raw.programName,
    issuedDate: toSafeNumber(raw.issuedDate),
    expiryDate: toSafeNumber(raw.expiryDate),
    status: toSafeNumber(raw.status) as CertificateStatus,
    metadataURI: raw.metadataURI,
  };
}

function parseIssuerTuple(raw: {
  issuerAddress: string;
  name: string;
  institutionId: string;
  metadataURI: string;
  status: bigint;
  isVerified: boolean;
  registeredDate: bigint;
  totalIssued: bigint;
  totalRevoked: bigint;
}): IssuerData {
  return {
    issuerAddress: raw.issuerAddress,
    name: raw.name,
    institutionId: raw.institutionId,
    metadataURI: raw.metadataURI,
    status: toSafeNumber(raw.status) as IssuerStatus,
    isVerified: Boolean(raw.isVerified),
    registeredDate: toSafeNumber(raw.registeredDate),
    totalIssued: toSafeNumber(raw.totalIssued),
    totalRevoked: toSafeNumber(raw.totalRevoked),
  };
}

function parseRevocationTuple(raw: {
  certificateId: bigint;
  certificateHash: string;
  revokedBy: string;
  reason: string;
  revocationDate: bigint;
}): RevocationData {
  return {
    certificateId: toSafeNumber(raw.certificateId),
    certificateHash: raw.certificateHash,
    revokedBy: raw.revokedBy,
    reason: raw.reason,
    revocationDate: toSafeNumber(raw.revocationDate),
  };
}

// =============================================================================
// Servicio Web3 para AcademicCertification
// =============================================================================

export function getReadProvider(chainId?: number | null): JsonRpcProvider {
  const network = getNetworkConfig(chainId ?? DEFAULT_CHAIN_ID);
  return new JsonRpcProvider(network.rpcUrl, network.chainId);
}

export function getAcademicContract(
  runner: Provider | Signer,
  chainId?: number | null,
): Contract {
  const network = getNetworkConfig(chainId ?? DEFAULT_CHAIN_ID);
  if (!network.contractAddress || !isAddress(network.contractAddress)) {
    throw new Error(
      `No hay dirección de contrato configurada para ${network.name} (chainId ${network.chainId}). Revisa tu archivo .env.local.`,
    );
  }
  return new Contract(
    network.contractAddress,
    ACADEMIC_CERTIFICATION_ABI,
    runner,
  );
}

export class AcademicCertificationService {
  private readonly chainId: number;
  private readonly provider: Provider;

  constructor(provider?: Provider | null, chainId?: number | null) {
    this.chainId = chainId ?? DEFAULT_CHAIN_ID;
    this.provider = provider ?? getReadProvider(this.chainId);
  }

  private getReadContract(): Contract {
    return getAcademicContract(this.provider, this.chainId);
  }

  private getWriteContract(signer: Signer): Contract {
    return getAcademicContract(signer, this.chainId);
  }

  // ---------------------------------------------------------------------------
  // Lecturas generales y gobernanza
  // ---------------------------------------------------------------------------

  async getContractStats(): Promise<ContractStats> {
    const contract = this.getReadContract();
    const [
      admin,
      certificateCounter,
      totalCertificatesIssued,
      totalCertificatesRevoked,
      totalIssuers,
    ] = await Promise.all([
      contract.admin() as Promise<string>,
      contract.certificateCounter() as Promise<bigint>,
      contract.totalCertificatesIssued() as Promise<bigint>,
      contract.totalCertificatesRevoked() as Promise<bigint>,
      contract.totalIssuers() as Promise<bigint>,
    ]);

    return {
      admin,
      certificateCounter: toSafeNumber(certificateCounter),
      totalCertificatesIssued: toSafeNumber(totalCertificatesIssued),
      totalCertificatesRevoked: toSafeNumber(totalCertificatesRevoked),
      totalIssuers: toSafeNumber(totalIssuers),
    };
  }

  async getAdmin(): Promise<string> {
    const contract = this.getReadContract();
    return (await contract.admin()) as string;
  }

  async getIssuer(issuerAddress: string): Promise<IssuerData | null> {
    if (!isValidEvmAddress(issuerAddress)) return null;
    try {
      const contract = this.getReadContract();
      const raw = await contract.getIssuer(issuerAddress);
      return parseIssuerTuple(raw);
    } catch {
      return null;
    }
  }

  async isAuthorizedIssuer(issuerAddress: string): Promise<boolean> {
    if (!isValidEvmAddress(issuerAddress)) return false;
    const contract = this.getReadContract();
    return Boolean(await contract.isAuthorizedIssuer(issuerAddress));
  }

  async getRegisteredIssuers(): Promise<IssuerData[]> {
    const contract = this.getReadContract();
    const filter = contract.filters.IssuerRegistered();
    const events = await contract.queryFilter(filter, 0, "latest");

    const seen = new Set<string>();
    const addresses: string[] = [];

    for (const event of events) {
      if ("args" in event && event.args?.issuerAddress) {
        const addr = String(event.args.issuerAddress);
        const key = addr.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          addresses.push(addr);
        }
      }
    }

    const issuers = await Promise.all(
      addresses.map((addr) => this.getIssuer(addr)),
    );
    return issuers.filter((item): item is IssuerData => item !== null);
  }

  // ---------------------------------------------------------------------------
  // Escrituras de gestión de emisores
  // ---------------------------------------------------------------------------

  async registerIssuer(
    signer: Signer,
    params: RegisterIssuerParams,
  ): Promise<{ txHash: string }> {
    const contract = this.getWriteContract(signer);
    const tx = await contract.registerIssuer(
      params.issuerAddress.trim(),
      params.name.trim(),
      params.institutionId.trim(),
      params.metadataURI.trim(),
    );
    const receipt = await tx.wait();
    return { txHash: receipt.hash as string };
  }

  async verifyIssuer(
    signer: Signer,
    issuerAddress: string,
  ): Promise<{ txHash: string }> {
    const contract = this.getWriteContract(signer);
    const tx = await contract.verifyIssuer(issuerAddress.trim());
    const receipt = await tx.wait();
    return { txHash: receipt.hash as string };
  }

  async updateIssuerStatus(
    signer: Signer,
    issuerAddress: string,
    newStatus: IssuerStatus,
  ): Promise<{ txHash: string }> {
    const contract = this.getWriteContract(signer);
    const tx = await contract.updateIssuerStatus(
      issuerAddress.trim(),
      newStatus,
    );
    const receipt = await tx.wait();
    return { txHash: receipt.hash as string };
  }

  // ---------------------------------------------------------------------------
  // Emisión individual y por lotes
  // ---------------------------------------------------------------------------

  async issueCertificate(
    signer: Signer,
    params: IssueCertificateParams,
  ): Promise<{ txHash: string; certificateId: number | null }> {
    const contract = this.getWriteContract(signer);
    const tx = await contract.issueCertificate(
      params.certificateHash,
      params.recipient.trim(),
      params.certificateType,
      params.programName.trim(),
      BigInt(params.expiryDate),
      params.metadataURI.trim(),
    );
    const receipt = await tx.wait();

    let certificateId: number | null = null;
    for (const log of receipt.logs ?? []) {
      try {
        const parsed = contractInterface.parseLog(log);
        if (parsed?.name === "CertificateIssued") {
          certificateId = toSafeNumber(parsed.args.certificateId as bigint);
          break;
        }
      } catch {
        // Ignorar logs de otros contratos
      }
    }

    return { txHash: receipt.hash as string, certificateId };
  }

  async batchIssueCertificates(
    signer: Signer,
    items: IssueCertificateParams[],
  ): Promise<{ txHash: string; certificateIds: number[] }> {
    const contract = this.getWriteContract(signer);
    const formatted = items.map((item) => ({
      certificateHash: item.certificateHash,
      recipient: item.recipient.trim(),
      certificateType: item.certificateType,
      programName: item.programName.trim(),
      expiryDate: BigInt(item.expiryDate),
      metadataURI: item.metadataURI.trim(),
    }));

    const tx = await contract.batchIssueCertificates(formatted);
    const receipt = await tx.wait();

    const certificateIds: number[] = [];
    for (const log of receipt.logs ?? []) {
      try {
        const parsed = contractInterface.parseLog(log);
        if (parsed?.name === "CertificateIssued") {
          certificateIds.push(toSafeNumber(parsed.args.certificateId as bigint));
        }
      } catch {
        // Ignorar logs de otros contratos
      }
    }

    return { txHash: receipt.hash as string, certificateIds };
  }

  // ---------------------------------------------------------------------------
  // Lectura, verificación y revocación de certificados
  // ---------------------------------------------------------------------------

  async getCertificate(certificateId: number): Promise<CertificateData | null> {
    if (!Number.isInteger(certificateId) || certificateId <= 0) return null;
    try {
      const contract = this.getReadContract();
      const raw = await contract.getCertificate(BigInt(certificateId));
      return parseCertificateTuple(raw);
    } catch {
      return null;
    }
  }

  async getCertificateByHash(
    certificateHash: string,
  ): Promise<CertificateData | null> {
    if (!isValidBytes32(certificateHash)) return null;
    try {
      const contract = this.getReadContract();
      const raw = await contract.getCertificateByHash(certificateHash.trim());
      return parseCertificateTuple(raw);
    } catch {
      return null;
    }
  }

  async certificateExists(certificateHash: string): Promise<boolean> {
    if (!isValidBytes32(certificateHash)) return false;
    const contract = this.getReadContract();
    return Boolean(await contract.certificateExists(certificateHash.trim()));
  }

  async isCertificateExpired(certificateId: number): Promise<boolean> {
    const contract = this.getReadContract();
    return Boolean(await contract.isCertificateExpired(BigInt(certificateId)));
  }

  async getRevocation(certificateId: number): Promise<RevocationData | null> {
    if (!Number.isInteger(certificateId) || certificateId <= 0) return null;
    try {
      const contract = this.getReadContract();
      const raw = await contract.getRevocation(BigInt(certificateId));
      return parseRevocationTuple(raw);
    } catch {
      return null;
    }
  }

  /**
   * Verificación pública sin coste de gas (lectura RPC directa) por ID o hash SHA-256.
   */
  async verifyCertificatePublic(query: {
    certificateId?: number;
    certificateHash?: string;
  }): Promise<VerificationResult> {
    let cert: CertificateData | null = null;
    let computedHash: string | undefined;

    if (query.certificateHash) {
      computedHash = query.certificateHash.trim();
      cert = await this.getCertificateByHash(computedHash);
    } else if (typeof query.certificateId === "number") {
      cert = await this.getCertificate(query.certificateId);
    }

    if (!cert) {
      return {
        found: false,
        isValid: false,
        effectiveStatus: null,
        certificate: null,
        revocation: null,
        issuer: null,
        computedHash,
      };
    }

    const [revocation, issuer] = await Promise.all([
      cert.status === CertificateStatus.Revoked
        ? this.getRevocation(cert.id)
        : Promise.resolve(null),
      this.getIssuer(cert.issuer),
    ]);

    return {
      found: true,
      isValid: cert.status === CertificateStatus.Valid,
      effectiveStatus: cert.status,
      certificate: cert,
      revocation,
      issuer,
      computedHash: computedHash ?? cert.certificateHash,
    };
  }

  /**
   * Registra la verificación on-chain emitiendo el evento `CertificateVerified` por ID.
   */
  async verifyCertificateByIdOnChain(
    signer: Signer,
    certificateId: number,
  ): Promise<{ txHash: string; isValid: boolean }> {
    const contract = this.getWriteContract(signer);
    const tx = await contract.verifyCertificateById(BigInt(certificateId));
    const receipt = await tx.wait();

    let isValid = false;
    for (const log of receipt.logs ?? []) {
      try {
        const parsed = contractInterface.parseLog(log);
        if (parsed?.name === "CertificateVerified") {
          isValid = Boolean(parsed.args.isValid);
          break;
        }
      } catch {
        // Ignorar
      }
    }

    return { txHash: receipt.hash as string, isValid };
  }

  /**
   * Registra la verificación on-chain emitiendo el evento `CertificateVerified` por hash.
   */
  async verifyCertificateOnChain(
    signer: Signer,
    certificateHash: string,
  ): Promise<{ txHash: string; isValid: boolean }> {
    const contract = this.getWriteContract(signer);
    const tx = await contract.verifyCertificate(certificateHash.trim());
    const receipt = await tx.wait();

    let isValid = false;
    for (const log of receipt.logs ?? []) {
      try {
        const parsed = contractInterface.parseLog(log);
        if (parsed?.name === "CertificateVerified") {
          isValid = Boolean(parsed.args.isValid);
          break;
        }
      } catch {
        // Ignorar
      }
    }

    return { txHash: receipt.hash as string, isValid };
  }

  async revokeCertificate(
    signer: Signer,
    certificateId: number,
    reason: string,
  ): Promise<{ txHash: string }> {
    const contract = this.getWriteContract(signer);
    const tx = await contract.revokeCertificate(
      BigInt(certificateId),
      reason.trim(),
    );
    const receipt = await tx.wait();
    return { txHash: receipt.hash as string };
  }

  async revokeCertificateByHash(
    signer: Signer,
    certificateHash: string,
    reason: string,
  ): Promise<{ txHash: string }> {
    const contract = this.getWriteContract(signer);
    const tx = await contract.revokeCertificateByHash(
      certificateHash.trim(),
      reason.trim(),
    );
    const receipt = await tx.wait();
    return { txHash: receipt.hash as string };
  }

  async getIssuerCertificates(issuerAddress: string): Promise<CertificateData[]> {
    if (!isValidEvmAddress(issuerAddress)) return [];
    const contract = this.getReadContract();
    const rawIds = (await contract.getIssuerCertificates(
      issuerAddress,
    )) as bigint[];
    const ids = rawIds.map((id) => toSafeNumber(id));
    const certs = await Promise.all(ids.map((id) => this.getCertificate(id)));
    return certs
      .filter((item): item is CertificateData => item !== null)
      .sort((a, b) => b.id - a.id);
  }

  async getRecipientCertificates(
    recipientAddress: string,
  ): Promise<CertificateData[]> {
    if (!isValidEvmAddress(recipientAddress)) return [];
    const contract = this.getReadContract();
    const rawIds = (await contract.getRecipientCertificates(
      recipientAddress,
    )) as bigint[];
    const ids = rawIds.map((id) => toSafeNumber(id));
    const certs = await Promise.all(ids.map((id) => this.getCertificate(id)));
    return certs
      .filter((item): item is CertificateData => item !== null)
      .sort((a, b) => b.id - a.id);
  }

  async getRecentCertificates(limit = 12): Promise<CertificateData[]> {
    const stats = await this.getContractStats();
    const maxId = stats.certificateCounter;
    if (maxId === 0) return [];

    const startId = Math.max(1, maxId - limit + 1);
    const ids: number[] = [];
    for (let id = maxId; id >= startId; id--) {
      ids.push(id);
    }

    const certs = await Promise.all(ids.map((id) => this.getCertificate(id)));
    return certs.filter((item): item is CertificateData => item !== null);
  }
}
