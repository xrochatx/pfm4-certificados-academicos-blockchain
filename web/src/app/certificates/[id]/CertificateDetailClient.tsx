"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { useWallet } from "@/hooks/useWallet";
import {
  CERTIFICATE_STATUS_LABELS,
  CERTIFICATE_TYPE_LABELS,
  type CertificateData,
  CertificateStatus,
  type IssuerData,
  type RevocationData,
  decodeContractError,
  formatUnixTimestamp,
  shortenAddress,
} from "@/lib/web3";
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

export function CertificateDetailClient({ rawId }: { rawId: string }) {
  const {
    account,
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
    } catch (err: unknown) {
      setError(decodeContractError(err));
    } finally {
      setLoading(false);
    }
  }, [certificateId, service]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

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

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Consultando certificado #{rawId} en blockchain...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/certificates"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver al catálogo
        </Link>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void loadDetail()}
        >
          <RefreshCw className="h-4 w-4" />
          Actualizar
        </Button>
      </div>

      {error && (
        <Alert tone="error" title="No se pudo cargar el certificado">
          {error}
        </Alert>
      )}

      {actionError && (
        <Alert tone="error" title="Operación rechazada">
          {actionError}
        </Alert>
      )}

      {verifyTxInfo && (
        <Alert
          tone={verifyTxInfo.isValid ? "success" : "warning"}
          title={`Verificación on-chain registrada (${verifyTxInfo.isValid ? "Válido" : "No válido"})`}
        >
          Evento <code className="font-mono">CertificateVerified</code> emitido
          en la transacción{" "}
          <span className="font-mono text-xs">{verifyTxInfo.txHash}</span>.
        </Alert>
      )}

      {revokeSuccess && (
        <Alert tone="success" title="Revocación completada">
          {revokeSuccess}
        </Alert>
      )}

      {certificate && (
        <div className="grid gap-6 lg:grid-cols-12">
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
                        <span className="font-mono">{revocation.revokedBy}</span>{" "}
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
                  <Alert tone="success" title="Certificado Vigente y Auténtico">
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
                    <dd className="mt-1 break-all font-mono text-xs text-slate-900">
                      {certificate.recipient}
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

          {/* Columna de acciones */}
          <div className="space-y-6 lg:col-span-4">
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
                  href={`/verify?q=${encodeURIComponent(certificate.certificateHash)}`}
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
      )}
    </div>
  );
}
