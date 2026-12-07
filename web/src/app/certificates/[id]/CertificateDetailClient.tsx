"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileJson,
  Printer,
  RefreshCw,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { useWallet } from "@/hooks/useWallet";
import {
  CERTIFICATE_STATUS_LABELS,
  CERTIFICATE_TYPE_LABELS,
  type CertificateData,
  type CertificateJsonDocument,
  CertificateStatus,
  type IssuerData,
  type RevocationData,
  computeSha256Hex,
  decodeContractError,
  formatUnixTimestamp,
  shortenAddress,
} from "@/lib/web3";
import {
  buildOnChainCertificateExportJson,
  buildVerificationUrl,
  getCertificateJsonFromStorage,
  saveCertificateJsonToStorage,
  type StoredCertificateJson,
  triggerTextFileDownload,
} from "@/lib/certificateStorage";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  FormField,
  INPUT_CLASSNAME,
  StatusBadge,
  type StatusKind,
} from "@/components/ui";
import { IssuerBadge } from "@/components/IssuerBadge";
import { CertificateQrCard } from "@/components/CertificateQrCard";
import { PrintableDiploma } from "@/components/PrintableDiploma";

export function CertificateDetailClient({ rawId }: { rawId: string }) {
  const {
    account,
    activeNetwork,
    isConnected,
    isAuthorizedIssuer,
    signer,
    service,
    refreshUserState,
  } = useWallet();

  const certificateId = /^\d+$/.test(rawId) ? Number(rawId) : NaN;

  const [certificate, setCertificate] = useState<CertificateData | null>(null);
  const [issuer, setIssuer] = useState<IssuerData | null>(null);
  const [revocation, setRevocation] = useState<RevocationData | null>(null);
  const [expired, setExpired] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Estado compartido de QR y metadatos JSON locales
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [verificationUrl, setVerificationUrl] = useState<string>("");
  const [storedJson, setStoredJson] = useState<StoredCertificateJson | null>(
    null,
  );
  const [jsonUploadFeedback, setJsonUploadFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  // Verificación on-chain (emite evento CertificateVerified)
  const [verifyingOnChain, setVerifyingOnChain] = useState(false);
  const [verifyTxInfo, setVerifyTxInfo] = useState<{
    txHash: string;
    isValid: boolean;
  } | null>(null);

  // Revocación
  const [revokeReason, setRevokeReason] = useState("");
  const [revoking, setRevoking] = useState(false);
  const [revokeSuccess, setRevokeSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (!Number.isInteger(certificateId) || certificateId <= 0) {
      setError("Identificador de certificado inválido.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const cert = await service.getCertificate(certificateId);
      if (!cert) {
        setCertificate(null);
        setError(`No se encontró ningún certificado con ID #${certificateId}.`);
        return;
      }

      const [issuerData, isExp, revData] = await Promise.all([
        service.getIssuer(cert.issuer),
        service.isCertificateExpired(cert.id),
        cert.status === CertificateStatus.Revoked
          ? service.getRevocation(cert.id)
          : Promise.resolve(null),
      ]);

      setCertificate(cert);
      setIssuer(issuerData);
      setExpired(isExp);
      setRevocation(revData);

      const origin =
        typeof window !== "undefined" ? window.location.origin : undefined;
      setVerificationUrl(
        buildVerificationUrl(cert.id, cert.certificateHash, origin),
      );
      setStoredJson(getCertificateJsonFromStorage(cert.certificateHash));
    } catch (err: unknown) {
      setError(decodeContractError(err));
    } finally {
      setLoading(false);
    }
  }, [certificateId, service]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleQrGenerated = useCallback((dataUrl: string, resolvedUrl: string) => {
    setQrDataUrl(dataUrl);
    setVerificationUrl(resolvedUrl);
  }, []);

  const canRevoke = Boolean(
    certificate &&
      account &&
      isAuthorizedIssuer &&
      certificate.status !== CertificateStatus.Revoked &&
      certificate.issuer.toLowerCase() === account.toLowerCase(),
  );

  const handleVerifyOnChain = async () => {
    if (!signer || !certificate) return;
    setVerifyingOnChain(true);
    setActionError(null);
    setVerifyTxInfo(null);
    try {
      const res = await service.verifyCertificateByIdOnChain(
        signer,
        certificate.id,
      );
      setVerifyTxInfo(res);
      await loadDetail();
    } catch (err: unknown) {
      setActionError(decodeContractError(err));
    } finally {
      setVerifyingOnChain(false);
    }
  };

  const handleRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signer || !certificate) return;
    if (!revokeReason.trim()) {
      setActionError("Debes indicar un motivo auditable para la revocación.");
      return;
    }

    setRevoking(true);
    setActionError(null);
    setRevokeSuccess(null);
    try {
      const { txHash } = await service.revokeCertificate(
        signer,
        certificate.id,
        revokeReason,
      );
      setRevokeSuccess(
        `Certificado #${certificate.id} revocado permanentemente. Tx: ${shortenAddress(txHash, 8)}`,
      );
      setRevokeReason("");
      await Promise.all([loadDetail(), refreshUserState()]);
    } catch (err: unknown) {
      setActionError(decodeContractError(err));
    } finally {
      setRevoking(false);
    }
  };

  const handlePrintDiploma = () => {
    if (typeof window !== "undefined") {
      window.print();
    }
  };

  const handleDownloadJson = () => {
    if (!certificate) return;
    const shortHash = certificate.certificateHash.slice(2, 10);

    if (storedJson && storedJson.matchesOnChainHash) {
      triggerTextFileDownload(
        storedJson.rawJson,
        `certificado-${certificate.id}-${shortHash}.json`,
      );
      return;
    }

    const origin =
      typeof window !== "undefined" ? window.location.origin : undefined;
    const resolvedVerifyUrl =
      verificationUrl ||
      buildVerificationUrl(certificate.id, certificate.certificateHash, origin);

    const exportedJson = buildOnChainCertificateExportJson({
      certificate,
      issuer,
      revocation,
      expired,
      chainId: activeNetwork.chainId,
      networkName: activeNetwork.name,
      contractAddress: activeNetwork.contractAddress,
      verificationUrl: resolvedVerifyUrl,
    });

    triggerTextFileDownload(
      exportedJson,
      `certificado-${certificate.id}-${shortHash}-onchain.json`,
    );
  };

  const handleAttachOriginalJson = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !certificate) return;

    setJsonUploadFeedback(null);
    try {
      const content = await file.text();
      const parsed = JSON.parse(content) as Partial<CertificateJsonDocument>;
      const computedHash = computeSha256Hex(content);

      if (
        computedHash.toLowerCase() !==
        certificate.certificateHash.toLowerCase()
      ) {
        setJsonUploadFeedback({
          tone: "error",
          message:
            "El hash SHA-256 del archivo JSON seleccionado no coincide con el hash on-chain de este certificado.",
        });
        return;
      }

      saveCertificateJsonToStorage(certificate.certificateHash, content);
      setStoredJson({
        rawJson: content,
        parsed,
        matchesOnChainHash: true,
      });
      setJsonUploadFeedback({
        tone: "success",
        message:
          "JSON original vinculado y verificado por SHA-256. El diploma incluye ahora los metadatos completos del titular.",
      });
    } catch {
      setJsonUploadFeedback({
        tone: "error",
        message: "El archivo seleccionado no tiene un formato JSON válido.",
      });
    }
  };

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Consultando certificado #{rawId} en blockchain...
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Barra superior de navegación y acciones rápidas (oculta al imprimir) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/certificates"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al catálogo
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {certificate && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={handleDownloadJson}
              >
                <FileJson className="h-4 w-4" />
                Descargar JSON
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={handlePrintDiploma}
              >
                <Printer className="h-4 w-4" />
                Imprimir / Guardar PDF
              </Button>
            </>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => void loadDetail()}
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </Button>
        </div>
      </div>

      {error && (
        <div className="no-print">
          <Alert tone="error" title="No se pudo cargar el certificado">
            {error}
          </Alert>
        </div>
      )}

      {actionError && (
        <div className="no-print">
          <Alert tone="error" title="Operación rechazada">
            {actionError}
          </Alert>
        </div>
      )}

      {verifyTxInfo && (
        <div className="no-print">
          <Alert
            tone={verifyTxInfo.isValid ? "success" : "warning"}
            title={`Verificación on-chain registrada (${verifyTxInfo.isValid ? "Válido" : "No válido"})`}
          >
            Evento <code className="font-mono">CertificateVerified</code>{" "}
            emitido en la transacción{" "}
            <span className="font-mono text-xs">{verifyTxInfo.txHash}</span>.
          </Alert>
        </div>
      )}

      {revokeSuccess && (
        <div className="no-print">
          <Alert tone="success" title="Revocación completada">
            {revokeSuccess}
          </Alert>
        </div>
      )}

      {certificate && (
        <>
          {/* Panel técnico y columna lateral (oculto al imprimir) */}
          <div className="no-print grid gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-8">
              <Card>
                <CardHeader
                  title={certificate.programName}
                  description={`${CERTIFICATE_TYPE_LABELS[certificate.certificateType]} · Certificado ID #${certificate.id}`}
                  action={
                    <StatusBadge
                      status={
                        CERTIFICATE_STATUS_LABELS[
                          certificate.status
                        ] as StatusKind
                      }
                    />
                  }
                />
                <CardBody className="space-y-5">
                  {certificate.status === CertificateStatus.Revoked &&
                    revocation && (
                      <Alert tone="error" title="Certificado Revocado">
                        <p>
                          <strong>Motivo:</strong> {revocation.reason}
                        </p>
                        <p className="mt-1 text-xs">
                          Revocado por{" "}
                          <span className="font-mono">
                            {revocation.revokedBy}
                          </span>{" "}
                          el {formatUnixTimestamp(revocation.revocationDate)}.
                        </p>
                      </Alert>
                    )}

                  {certificate.status === CertificateStatus.Expired && (
                    <Alert tone="warning" title="Certificado Expirado">
                      Este certificado superó su fecha de vencimiento (
                      {formatUnixTimestamp(certificate.expiryDate)}).
                    </Alert>
                  )}

                  {certificate.status === CertificateStatus.Valid && (
                    <Alert
                      tone="success"
                      title="Certificado Vigente y Auténtico"
                    >
                      El registro on-chain está activo, no ha sido revocado y{" "}
                      {expired
                        ? "ha vencido"
                        : "se encuentra dentro de su vigencia"}
                      .
                    </Alert>
                  )}

                  <dl className="grid gap-4 text-sm sm:grid-cols-2">
                    <div className="rounded-lg bg-slate-50 p-3.5 sm:col-span-2">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Hash SHA-256 (bytes32)
                      </dt>
                      <dd className="mt-1 break-all font-mono text-xs text-slate-900">
                        {certificate.certificateHash}
                      </dd>
                    </div>

                    <div className="rounded-lg bg-slate-50 p-3.5">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Titular (Recipient)
                      </dt>
                      <dd className="mt-1 break-all text-xs text-slate-900">
                        {storedJson?.parsed.recipientName && (
                          <span className="mb-0.5 block text-sm font-semibold text-slate-900">
                            {storedJson.parsed.recipientName}
                          </span>
                        )}
                        <span className="font-mono">
                          {certificate.recipient}
                        </span>
                      </dd>
                    </div>

                    <div className="rounded-lg bg-slate-50 p-3.5">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Emisor (Issuer)
                      </dt>
                      <dd className="mt-1 break-all font-mono text-xs text-slate-900">
                        {certificate.issuer}
                      </dd>
                    </div>

                    <div className="rounded-lg bg-slate-50 p-3.5">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Fecha de Emisión
                      </dt>
                      <dd className="mt-1 font-medium text-slate-900">
                        {formatUnixTimestamp(certificate.issuedDate)}
                      </dd>
                    </div>

                    <div className="rounded-lg bg-slate-50 p-3.5">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Fecha de Expiración
                      </dt>
                      <dd className="mt-1 flex items-center gap-1.5 font-medium text-slate-900">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {formatUnixTimestamp(certificate.expiryDate)}
                        {expired && (
                          <span className="text-xs font-semibold text-orange-700">
                            (Vencido)
                          </span>
                        )}
                      </dd>
                    </div>

                    <div className="rounded-lg bg-slate-50 p-3.5 sm:col-span-2">
                      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Metadata URI
                      </dt>
                      <dd className="mt-1 flex items-center gap-2 break-all font-mono text-xs text-indigo-700">
                        <span>{certificate.metadataURI}</span>
                        {certificate.metadataURI.startsWith("http") && (
                          <a
                            href={certificate.metadataURI}
                            target="_blank"
                            rel="noreferrer"
                            className="shrink-0"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </dd>
                    </div>
                  </dl>

                  {issuer && (
                    <div className="space-y-2 pt-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Institución Emisora
                      </p>
                      <IssuerBadge issuer={issuer} showDetails />
                    </div>
                  )}
                </CardBody>
              </Card>
            </div>

            {/* Columna de QR, verificación y acciones */}
            <div className="space-y-6 lg:col-span-4">
              <CertificateQrCard
                certificateId={certificate.id}
                certificateHash={certificate.certificateHash}
                onQrGenerated={handleQrGenerated}
              />

              <Card>
                <CardHeader
                  title="Verificación On-Chain"
                  description="Ejecuta verifyCertificateById para dejar trazabilidad en el evento CertificateVerified."
                />
                <CardBody className="space-y-3">
                  <Button
                    variant="primary"
                    className="w-full"
                    loading={verifyingOnChain}
                    disabled={!isConnected}
                    onClick={() => void handleVerifyOnChain()}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Registrar verificación on-chain
                  </Button>
                  {!isConnected && (
                    <p className="text-xs text-slate-500">
                      Conecta MetaMask si deseas emitir una transacción de
                      auditoría on-chain. La consulta de lectura ya es pública.
                    </p>
                  )}
                  <Link
                    href={`/verify?id=${certificate.id}&hash=${encodeURIComponent(certificate.certificateHash)}`}
                    className="block"
                  >
                    <Button variant="outline" size="sm" className="w-full">
                      <CheckCircle2 className="h-4 w-4" />
                      Abrir en Verificador Público
                    </Button>
                  </Link>
                </CardBody>
              </Card>

              {canRevoke && (
                <Card className="border-rose-200">
                  <CardHeader
                    title="Revocar Certificado"
                    description="Acción irreversible disponible únicamente para la institución emisora original."
                  />
                  <CardBody>
                    <form onSubmit={handleRevoke} className="space-y-4">
                      <FormField
                        label="Motivo de revocación"
                        htmlFor="revokeReason"
                        required
                        hint="Quedará registrado públicamente en la estructura Revocation."
                      >
                        <textarea
                          id="revokeReason"
                          rows={3}
                          required
                          value={revokeReason}
                          onChange={(e) => setRevokeReason(e.target.value)}
                          placeholder="Ej. Corrección de datos académicos o anulación por auditoría"
                          className={INPUT_CLASSNAME}
                        />
                      </FormField>
                      <Button
                        type="submit"
                        variant="danger"
                        loading={revoking}
                        className="w-full"
                      >
                        <Ban className="h-4 w-4" />
                        Revocar definitivamente
                      </Button>
                    </form>
                  </CardBody>
                </Card>
              )}
            </div>
          </div>

          {/* Sección del Diploma Visual Imprimible + Exportación JSON */}
          <section className="printable-diploma-wrapper space-y-4">
            <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Diploma Académico Digital y Respaldo JSON
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {storedJson?.matchesOnChainHash
                    ? "JSON original verificado en sesión local: incluye nombre del titular y coincide con el hash SHA-256 on-chain."
                    : "Vista generada desde los datos públicos on-chain. Puedes exportar el JSON verificable o vincular tu archivo .json original."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!storedJson?.matchesOnChainHash && (
                  <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    Vincular .json original
                    <input
                      type="file"
                      accept="application/json,.json"
                      onChange={(e) => void handleAttachOriginalJson(e)}
                      className="hidden"
                    />
                  </label>
                )}

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleDownloadJson}
                >
                  <Download className="h-3.5 w-3.5" />
                  {storedJson?.matchesOnChainHash
                    ? "Descargar .json original"
                    : "Exportar .json on-chain"}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={handlePrintDiploma}
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimir / Guardar PDF
                </Button>
              </div>
            </div>

            {jsonUploadFeedback && (
              <div className="no-print">
                <Alert tone={jsonUploadFeedback.tone}>
                  {jsonUploadFeedback.message}
                </Alert>
              </div>
            )}

            <PrintableDiploma
              certificate={certificate}
              issuer={issuer}
              revocation={revocation}
              expired={expired}
              jsonMetadata={storedJson?.parsed ?? null}
              qrDataUrl={qrDataUrl}
              verificationUrl={verificationUrl}
              networkName={activeNetwork.name}
              chainId={activeNetwork.chainId}
            />
          </section>
        </>
      )}
    </div>
  );
}
