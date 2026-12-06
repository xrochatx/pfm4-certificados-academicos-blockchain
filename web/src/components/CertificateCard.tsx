"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Award,
  Calendar,
  Hash,
  UserCheck,
  Building,
} from "lucide-react";
import { StatusBadge, type StatusKind } from "@/components/ui";
import {
  CERTIFICATE_STATUS_LABELS,
  CERTIFICATE_TYPE_LABELS,
  type CertificateData,
  formatUnixTimestamp,
  shortenAddress,
} from "@/lib/web3";

export function CertificateCard({
  certificate,
}: {
  certificate: CertificateData;
}) {
  const statusLabel = CERTIFICATE_STATUS_LABELS[
    certificate.status
  ] as StatusKind;
  const typeLabel =
    CERTIFICATE_TYPE_LABELS[certificate.certificateType] ?? "Certificado";

  return (
    <div className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-all hover:border-indigo-300 hover:shadow-md">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Award className="h-4 w-4" />
            </span>
            <div>
              <span className="text-xs font-medium uppercase tracking-wide text-indigo-600">
                {typeLabel}
              </span>
              <p className="font-mono text-xs text-slate-400">
                ID #{certificate.id}
              </p>
            </div>
          </div>
          <StatusBadge status={statusLabel} compact />
        </div>

        <h3 className="mt-3 line-clamp-2 text-base font-semibold text-slate-900 group-hover:text-indigo-700">
          {certificate.programName}
        </h3>

        <dl className="mt-4 space-y-2 text-xs text-slate-600">
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-slate-500">
              <Building className="h-3.5 w-3.5" />
              Emisor
            </dt>
            <dd className="font-mono font-medium text-slate-800">
              {shortenAddress(certificate.issuer, 5)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-slate-500">
              <UserCheck className="h-3.5 w-3.5" />
              Titular
            </dt>
            <dd className="font-mono font-medium text-slate-800">
              {shortenAddress(certificate.recipient, 5)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-slate-500">
              <Calendar className="h-3.5 w-3.5" />
              Emisión
            </dt>
            <dd className="text-slate-700">
              {formatUnixTimestamp(certificate.issuedDate)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-1.5 text-slate-500">
              <Hash className="h-3.5 w-3.5" />
              SHA-256
            </dt>
            <dd className="font-mono text-slate-700">
              {shortenAddress(certificate.certificateHash, 6)}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-3">
        <Link
          href={`/certificates/${certificate.id}`}
          className="inline-flex w-full items-center justify-between text-sm font-medium text-indigo-600 hover:text-indigo-800"
        >
          <span>Ver detalle y verificar</span>
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </div>
  );
}
