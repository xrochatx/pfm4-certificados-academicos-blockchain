import {
  CERTIFICATE_STATUS_LABELS,
  CERTIFICATE_TYPE_LABELS,
  type CertificateData,
  type CertificateJsonDocument,
  CertificateStatus,
  type IssuerData,
  type RevocationData,
  computeSha256Hex,
} from "@/lib/web3";

const CERT_JSON_STORAGE_PREFIX = "pfm4_cert_json_";

export interface StoredCertificateJson {
  rawJson: string;
  parsed: Partial<CertificateJsonDocument>;
  matchesOnChainHash: boolean;
}

/**
 * Construye la URL pública de verificación para un certificado.
 * Si existe `origin` (ej. `window.location.origin`), genera URL absoluta `/verify?id=<id>&hash=<hash>`.
 * En SSR o sin `origin`, retorna la ruta relativa o payload de verificación.
 */
export function buildVerificationUrl(
  certificateId: number,
  certificateHash: string,
  origin?: string,
): string {
  const path = `/verify?id=${encodeURIComponent(String(certificateId))}&hash=${encodeURIComponent(certificateHash)}`;
  if (origin && origin.trim().length > 0) {
    return `${origin.replace(/\/$/, "")}${path}`;
  }
  return path;
}

/**
 * Guarda en `localStorage` el JSON original de un certificado indexado por su hash SHA-256 (`bytes32`).
 */
export function saveCertificateJsonToStorage(
  certificateHash: string,
  jsonString: string,
): void {
  if (typeof window === "undefined" || !certificateHash || !jsonString) return;
  try {
    const key = `${CERT_JSON_STORAGE_PREFIX}${certificateHash.trim().toLowerCase()}`;
    window.localStorage.setItem(key, jsonString);
  } catch {
    // Ignorar errores de cuota o modo privado en localStorage
  }
}

/**
 * Recupera desde `localStorage` el JSON asociado a un `certificateHash` si fue emitido o cargado en el navegador.
 */
export function getCertificateJsonFromStorage(
  certificateHash: string,
): StoredCertificateJson | null {
  if (typeof window === "undefined" || !certificateHash) return null;
  try {
    const normalizedHash = certificateHash.trim().toLowerCase();
    const key = `${CERT_JSON_STORAGE_PREFIX}${normalizedHash}`;
    const rawJson = window.localStorage.getItem(key);
    if (!rawJson) return null;

    const parsed = JSON.parse(rawJson) as Partial<CertificateJsonDocument>;
    const computed = computeSha256Hex(rawJson).toLowerCase();

    return {
      rawJson,
      parsed,
      matchesOnChainHash: computed === normalizedHash,
    };
  } catch {
    return null;
  }
}

/**
 * Genera un JSON estructurado y verificable a partir de los datos públicos registrados on-chain
 * cuando el usuario no dispone del archivo JSON off-chain original en su sesión local.
 */
export function buildOnChainCertificateExportJson(params: {
  certificate: CertificateData;
  issuer: IssuerData | null;
  revocation: RevocationData | null;
  expired: boolean;
  chainId: number;
  networkName: string;
  contractAddress: string;
  verificationUrl: string;
}): string {
  const {
    certificate,
    issuer,
    revocation,
    expired,
    chainId,
    networkName,
    contractAddress,
    verificationUrl,
  } = params;

  const effectiveStatus =
    certificate.status === CertificateStatus.Revoked
      ? CertificateStatus.Revoked
      : expired || certificate.status === CertificateStatus.Expired
        ? CertificateStatus.Expired
        : CertificateStatus.Valid;

  const payload = {
    schemaVersion: "1.0.0",
    standard: "PFM4-AcademicCertification-OnChainRecord",
    exportedAtISO: new Date().toISOString(),
    network: {
      chainId,
      name: networkName,
      contractAddress,
    },
    verification: {
      certificateId: certificate.id,
      certificateHash: certificate.certificateHash,
      effectiveStatus: CERTIFICATE_STATUS_LABELS[effectiveStatus],
      isValid: effectiveStatus === CertificateStatus.Valid,
      verificationUrl,
    },
    credential: {
      id: certificate.id,
      programName: certificate.programName,
      certificateType: certificate.certificateType,
      certificateTypeLabel:
        CERTIFICATE_TYPE_LABELS[certificate.certificateType] ?? "Certificado",
      recipient: certificate.recipient,
      issuer: certificate.issuer,
      issuerName: issuer?.name ?? null,
      institutionId: issuer?.institutionId ?? null,
      issuerVerified: issuer?.isVerified ?? null,
      issuedDate: certificate.issuedDate,
      issuedAtISO:
        certificate.issuedDate > 0
          ? new Date(certificate.issuedDate * 1000).toISOString()
          : null,
      expiryDate: certificate.expiryDate,
      expiresAtISO:
        certificate.expiryDate > 0
          ? new Date(certificate.expiryDate * 1000).toISOString()
          : null,
      metadataURI: certificate.metadataURI,
    },
    ...(revocation
      ? {
          revocation: {
            revokedBy: revocation.revokedBy,
            reason: revocation.reason,
            revocationDate: revocation.revocationDate,
            revokedAtISO:
              revocation.revocationDate > 0
                ? new Date(revocation.revocationDate * 1000).toISOString()
                : null,
          },
        }
      : {}),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Dispara la descarga en el navegador de un contenido de texto/JSON o Data URL.
 */
export function triggerTextFileDownload(
  content: string,
  fileName: string,
  mimeType = "application/json;charset=utf-8",
): void {
  if (typeof window === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function triggerDataUrlDownload(
  dataUrl: string,
  fileName: string,
): void {
  if (typeof window === "undefined" || !dataUrl) return;
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}
