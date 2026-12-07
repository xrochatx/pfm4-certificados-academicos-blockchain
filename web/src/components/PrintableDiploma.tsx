"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Award,
  CheckCircle2,
  GraduationCap,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  CERTIFICATE_TYPE_LABELS,
  type CertificateData,
  type CertificateJsonDocument,
  CertificateStatus,
  type IssuerData,
  type RevocationData,
  formatUnixTimestamp,
} from "@/lib/web3";
import { buildVerificationUrl } from "@/lib/certificateStorage";

export interface PrintableDiplomaProps {
  certificate: CertificateData;
  issuer: IssuerData | null;
  revocation: RevocationData | null;
  expired: boolean;
  jsonMetadata?: Partial<CertificateJsonDocument> | null;
  qrDataUrl?: string | null;
  verificationUrl?: string;
  networkName?: string;
  chainId?: number;
}

export function PrintableDiploma({
  certificate,
  issuer,
  revocation,
  expired,
  jsonMetadata,
  qrDataUrl: externalQrDataUrl,
  verificationUrl: externalVerificationUrl,
  networkName,
  chainId,
}: PrintableDiplomaProps) {
  const [internalQrUrl, setInternalQrUrl] = useState<string | null>(null);
  const [resolvedVerifyUrl, setResolvedVerifyUrl] = useState<string>(() =>
    externalVerificationUrl ??
    buildVerificationUrl(certificate.id, certificate.certificateHash),
  );

  useEffect(() => {
    if (externalVerificationUrl) {
      setResolvedVerifyUrl(externalVerificationUrl);
    } else {
      const origin =
        typeof window !== "undefined" ? window.location.origin : undefined;
      setResolvedVerifyUrl(
        buildVerificationUrl(
          certificate.id,
          certificate.certificateHash,
          origin,
        ),
      );
    }
  }, [certificate.id, certificate.certificateHash, externalVerificationUrl]);

  useEffect(() => {
    if (externalQrDataUrl) return;
    let cancelled = false;

    const origin =
      typeof window !== "undefined" ? window.location.origin : undefined;
    const url =
      externalVerificationUrl ??
      buildVerificationUrl(certificate.id, certificate.certificateHash, origin);

    QRCode.toDataURL(url || certificate.certificateHash, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    })
      .then((dataUrl) => {
        if (!cancelled) setInternalQrUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setInternalQrUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [
    certificate.id,
    certificate.certificateHash,
    externalQrDataUrl,
    externalVerificationUrl,
  ]);

  const effectiveStatus =
    certificate.status === CertificateStatus.Revoked
      ? CertificateStatus.Revoked
      : expired || certificate.status === CertificateStatus.Expired
        ? CertificateStatus.Expired
        : CertificateStatus.Valid;

  const statusPresentation = {
    [CertificateStatus.Valid]: {
      label: "Válido",
      badgeClass:
        "border-emerald-300 bg-emerald-50 text-emerald-800",
      icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" />,
    },
    [CertificateStatus.Revoked]: {
      label: "Revocado",
      badgeClass: "border-rose-300 bg-rose-50 text-rose-800",
      icon: <XCircle className="h-4 w-4 text-rose-600" />,
    },
    [CertificateStatus.Expired]: {
      label: "Expirado",
      badgeClass: "border-orange-300 bg-orange-50 text-orange-800",
      icon: <ShieldAlert className="h-4 w-4 text-orange-600" />,
    },
  }[effectiveStatus];

  const credentialTypeLabel =
    CERTIFICATE_TYPE_LABELS[certificate.certificateType] ?? "Certificado";

  const recipientName = jsonMetadata?.recipientName?.trim() || null;
  const issuerName =
    issuer?.name?.trim() || jsonMetadata?.issuerName?.trim() || null;
  const institutionId =
    issuer?.institutionId?.trim() ||
    jsonMetadata?.institutionId?.trim() ||
    null;
  const notes = jsonMetadata?.notes?.trim() || null;
  const qrSrc = externalQrDataUrl ?? internalQrUrl;

  return (
    <article
      aria-label={`Diploma académico del certificado #${certificate.id}`}
      className="printable-diploma-sheet relative overflow-hidden rounded-2xl border-2 border-slate-300 bg-white p-6 text-slate-900 shadow-md sm:p-10"
    >
      {/* Marco ornamental interior formal */}
      <div className="rounded-xl border border-indigo-200/80 p-5 sm:p-8">
        {/* Cabecera institucional y estado */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-700 text-white shadow-sm">
              <GraduationCap className="h-7 w-7" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-indigo-700">
                Certificación Académica Digital en Blockchain
              </p>
              <h2 className="mt-0.5 text-lg font-bold text-slate-900 sm:text-xl">
                {issuerName ?? "Institución Académica Emisora"}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                {institutionId && (
                  <span className="font-semibold text-slate-700">
                    ID Institución: {institutionId}
                  </span>
                )}
                {issuer?.isVerified && (
                  <span className="inline-flex items-center gap-1 font-medium text-indigo-700">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Emisor Verificado On-Chain
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide ${statusPresentation.badgeClass}`}
            >
              {statusPresentation.icon}
              Estado: {statusPresentation.label}
            </span>
            <span className="font-mono text-xs text-slate-500">
              Registro On-Chain #{certificate.id}
            </span>
          </div>
        </div>

        {/* Aviso visible si el certificado fue revocado o expiró */}
        {effectiveStatus === CertificateStatus.Revoked && (
          <div className="mt-5 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-900">
            <strong>CREDENCIAL REVOCADA:</strong> Este certificado fue anulado
            on-chain por la institución emisora
            {revocation?.reason ? ` — Motivo: "${revocation.reason}"` : ""}
            {revocation?.revocationDate
              ? ` (${formatUnixTimestamp(revocation.revocationDate)})`
              : ""}
            .
          </div>
        )}

        {effectiveStatus === CertificateStatus.Expired && (
          <div className="mt-5 rounded-lg border border-orange-300 bg-orange-50 px-4 py-2.5 text-xs text-orange-900">
            <strong>CREDENCIAL EXPIRADA:</strong> Este certificado superó su
            fecha de vigencia ({formatUnixTimestamp(certificate.expiryDate)}).
          </div>
        )}

        {/* Cuerpo central del diploma */}
        <div className="py-7 text-center sm:py-9">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50/70 px-4 py-1 text-xs font-bold uppercase tracking-[0.18em] text-indigo-800">
            <Award className="h-3.5 w-3.5" />
            {credentialTypeLabel}
          </div>

          <p className="mt-5 text-xs font-medium uppercase tracking-[0.16em] text-slate-500">
            Se otorga la presente credencial académica verificable a
          </p>

          {recipientName ? (
            <div className="mt-2.5">
              <p className="font-serif text-2xl font-bold tracking-tight text-slate-900 sm:text-4xl">
                {recipientName}
              </p>
              <p className="mt-1.5 break-all font-mono text-xs text-slate-500">
                Titular EVM: {certificate.recipient}
              </p>
            </div>
          ) : (
            <div className="mt-3">
              <p className="mx-auto max-w-2xl break-all rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 font-mono text-sm font-semibold text-slate-900 sm:text-base">
                {certificate.recipient}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Dirección EVM del titular acreditado on-chain
              </p>
            </div>
          )}

          <p className="mt-6 text-xs font-medium uppercase tracking-[0.16em] text-slate-500">
            Por haber completado y acreditado satisfactoriamente el programa
          </p>

          <h3 className="mx-auto mt-2.5 max-w-3xl font-serif text-xl font-bold leading-snug text-indigo-950 sm:text-3xl">
            {certificate.programName}
          </h3>

          {notes && (
            <p className="mx-auto mt-2.5 max-w-2xl text-sm italic text-slate-600">
              {notes}
            </p>
          )}
        </div>

        {/* Metadatos académicos y fechas */}
        <div className="grid gap-3 border-t border-slate-200 pt-5 text-xs sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="font-semibold uppercase tracking-wider text-slate-500">
              Fecha de Emisión
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {formatUnixTimestamp(certificate.issuedDate)}
            </p>
          </div>

          <div className="rounded-lg bg-slate-50 p-3">
            <p className="font-semibold uppercase tracking-wider text-slate-500">
              Vigencia / Expiración
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {certificate.expiryDate > 0
                ? formatUnixTimestamp(certificate.expiryDate)
                : "Permanente (Sin vencimiento)"}
            </p>
          </div>

          <div className="rounded-lg bg-slate-50 p-3">
            <p className="font-semibold uppercase tracking-wider text-slate-500">
              Dirección Emisora
            </p>
            <p className="mt-1 break-all font-mono text-[11px] font-medium text-slate-800">
              {certificate.issuer}
            </p>
          </div>
        </div>

        {/* Pie de anclaje criptográfico + QR */}
        <div className="mt-5 flex flex-col items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-800">
              Anclaje Criptográfico Inmutable · SHA-256 (bytes32)
            </p>
            <p className="break-all font-mono text-xs font-semibold text-slate-900">
              {certificate.certificateHash}
            </p>
            <p className="break-all text-[11px] text-slate-500">
              Verificación pública:{" "}
              <span className="font-mono text-slate-700">{resolvedVerifyUrl}</span>
            </p>
            {(networkName || chainId) && (
              <p className="text-[11px] text-slate-500">
                Red Blockchain: {networkName ?? "EVM"}
                {chainId ? ` (Chain ID: ${chainId})` : ""} · Metadata:{" "}
                <span className="font-mono">{certificate.metadataURI}</span>
              </p>
            )}
          </div>

          {qrSrc && (
            <div className="flex shrink-0 flex-col items-center rounded-lg border border-slate-200 bg-white p-2 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrSrc}
                alt={`QR de verificación del certificado #${certificate.id}`}
                width={96}
                height={96}
                className="h-24 w-24 object-contain"
              />
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Verificar QR
              </span>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
