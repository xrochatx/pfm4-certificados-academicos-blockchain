"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Download, Hash, Link2, QrCode } from "lucide-react";
import { Button, Card, CardBody, CardHeader } from "@/components/ui";
import {
  buildVerificationUrl,
  triggerDataUrlDownload,
} from "@/lib/certificateStorage";

export interface CertificateQrCardProps {
  certificateId: number;
  certificateHash: string;
  onQrGenerated?: (dataUrl: string, verificationUrl: string) => void;
}

export function CertificateQrCard({
  certificateId,
  certificateHash,
  onQrGenerated,
}: CertificateQrCardProps) {
  const [verificationUrl, setVerificationUrl] = useState<string>(() =>
    buildVerificationUrl(certificateId, certificateHash),
  );
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<"url" | "hash" | null>(null);

  useEffect(() => {
    let cancelled = false;
    const origin =
      typeof window !== "undefined" ? window.location.origin : undefined;
    const resolvedUrl = buildVerificationUrl(
      certificateId,
      certificateHash,
      origin,
    );
    setVerificationUrl(resolvedUrl);

    const payload = resolvedUrl || certificateHash;

    QRCode.toDataURL(payload, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0f172a",
        light: "#ffffff",
      },
    })
      .then((dataUrl) => {
        if (cancelled) return;
        setQrDataUrl(dataUrl);
        setQrError(null);
        onQrGenerated?.(dataUrl, resolvedUrl);
      })
      .catch(() => {
        if (cancelled) return;
        setQrError("No se pudo generar la imagen del código QR.");
      });

    return () => {
      cancelled = true;
    };
  }, [certificateId, certificateHash, onQrGenerated]);

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const shortHash = certificateHash.slice(2, 10);
    triggerDataUrlDownload(
      qrDataUrl,
      `certificado-${certificateId}-${shortHash}-qr.png`,
    );
  };

  const handleCopy = async (text: string, target: "url" | "hash") => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      window.setTimeout(() => {
        setCopiedTarget((prev) => (prev === target ? null : prev));
      }, 2200);
    } catch {
      // Ignorar si el navegador bloquea acceso al portapapeles
    }
  };

  return (
    <Card>
      <CardHeader
        title="Código QR de Verificación"
        description="Escanea para validar autenticidad y estado on-chain en tiempo real."
        action={
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <QrCode className="h-4 w-4" />
          </span>
        }
      />
      <CardBody className="space-y-4">
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-4">
          {qrError ? (
            <p className="py-8 text-center text-xs text-rose-600">{qrError}</p>
          ) : qrDataUrl ? (
            <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt={`Código QR de verificación del certificado #${certificateId}`}
                width={192}
                height={192}
                className="h-48 w-48 object-contain"
              />
            </div>
          ) : (
            <div className="flex h-48 w-48 items-center justify-center rounded-xl border border-slate-200 bg-white text-xs text-slate-400">
              Generando QR...
            </div>
          )}

          <p className="mt-2.5 max-w-full truncate font-mono text-[11px] text-slate-500" title={verificationUrl}>
            {verificationUrl}
          </p>
        </div>

        <div className="space-y-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="w-full"
            disabled={!qrDataUrl}
            onClick={handleDownloadPng}
          >
            <Download className="h-4 w-4" />
            Descargar QR (PNG)
          </Button>

          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => void handleCopy(verificationUrl, "url")}
            >
              {copiedTarget === "url" ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Enlace copiado</span>
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  <span>Copiar enlace</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => void handleCopy(certificateHash, "hash")}
            >
              {copiedTarget === "hash" ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Hash copiado</span>
                </>
              ) : (
                <>
                  <Hash className="h-3.5 w-3.5" />
                  <span>Copiar hash</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
