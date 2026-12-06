"use client";

import React from "react";
import { Building2, ShieldCheck } from "lucide-react";
import { StatusBadge, type StatusKind } from "@/components/ui";
import {
  ISSUER_STATUS_LABELS,
  type IssuerData,
  shortenAddress,
} from "@/lib/web3";

export function IssuerBadge({
  issuer,
  showDetails = false,
}: {
  issuer: IssuerData;
  showDetails?: boolean;
}) {
  const operationalStatus = ISSUER_STATUS_LABELS[issuer.status] as StatusKind;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <Building2 className="h-4 w-4 text-indigo-600" />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-slate-900">
            {issuer.name}
          </span>
          <span className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-xs text-slate-700">
            {issuer.institutionId}
          </span>
        </div>
        {showDetails && (
          <p className="mt-0.5 font-mono text-xs text-slate-500">
            {shortenAddress(issuer.issuerAddress, 6)} · Emitidos:{" "}
            {issuer.totalIssued} · Revocados: {issuer.totalRevoked}
          </p>
        )}
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        {issuer.isVerified ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Verificado
          </span>
        ) : (
          <StatusBadge status="Pending" compact />
        )}
        <StatusBadge status={operationalStatus} compact />
      </div>
    </div>
  );
}
