"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  FileJson,
  FileSearch,
  Hash,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { useWallet } from "@/hooks/useWallet";
import {
  CERTIFICATE_STATUS_LABELS,
  CERTIFICATE_TYPE_LABELS,
  CertificateStatus,
  type VerificationResult,
  computeSha256Hex,
  decodeContractError,
  formatUnixTimestamp,
  isValidBytes32,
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
import { saveCertificateJsonToStorage } from "@/lib/certificateStorage";

function VerifyContent() {
  const searchParams = useSearchParams();
  const hashParam = searchParams.get("hash")?.trim() ?? "";
  const idParam = searchParams.get("id")?.trim() ?? "";
  const qParam = searchParams.get("q")?.trim() ?? "";
  const initialQuery = hashParam || qParam || idParam;

  const { activeNetwork, isConnected, signer, service } = useWallet();

  const [mode, setMode] = useState<"file" | "hash" | "id">(
    initialQuery
      ? /^\d+$/.test(initialQuery)
        ? "id"
        : "hash"
      : "file",
  );
  const [hashOrJsonInput, setHashOrJsonInput] = useState(
    initialQuery && !/^\d+$/.test(initialQuery) ? initialQuery : "",
  );
  const [idInput, setIdInput] = useState(
    initialQuery && /^\d+$/.test(initialQuery) ? initialQuery : "",
  );

  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedJsonPreview, setUploadedJsonPreview] = useState<string | null>(
    null,
  );
  const [isDragging, setIsDragging] = useState(false);

  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [recordingTx, setRecordingTx] = useState(false);
  const [onChainTxHash, setOnChainTxHash] = useState<string | null>(null);

  const runVerification = useCallback(
    async (query: {
      certificateId?: number;
      certificateHash?: string;
    }): Promise<VerificationResult | null> => {
      setVerifying(true);
      setError(null);
      setOnChainTxHash(null);
      try {
        const res = await service.verifyCertificatePublic(query);
        setResult(res);
        return res;
      } catch (err: unknown) {
        setResult(null);
        setError(decodeContractError(err));
        return null;
      } finally {
        setVerifying(false);
      }
    },
    [service],
  );

  // Auto-verificar si viene parámetro `?q=` desde la home o detalle
  useEffect(() => {
    const q = initialQuery.trim();
    if (!q) return;
    if (/^\d+$/.test(q)) {
      void runVerification({ certificateId: Number(q) });
    } else if (isValidBytes32(q)) {
      void runVerification({ certificateHash: q });
    }
  }, [initialQuery, runVerification]);

  const processJsonFile = async (file: File) => {
    setError(null);
    setUploadedFileName(file.name);
    try {
      const content = await file.text();
      // Validar que sea JSON bien formado (sin alterar los bytes originales al hashear)
      JSON.parse(content);
      const computedHash = computeSha256Hex(content);
      setUploadedJsonPreview(content);
      const verification = await runVerification({
        certificateHash: computedHash,
      });
      if (verification?.found) {
        saveCertificateJsonToStorage(computedHash, content);
      }
    } catch {
      setUploadedJsonPreview(null);
      setResult(null);
      setError(
        "El archivo seleccionado no es un JSON válido. Sube el archivo .json descargado al emitir el certificado.",
      );
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processJsonFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processJsonFile(file);
    }
  };

  const handleVerifyHashOrText = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = hashOrJsonInput.trim();
    if (!raw) return;

    const hashToCheck = isValidBytes32(raw) ? raw : computeSha256Hex(raw);
    await runVerification({ certificateHash: hashToCheck });
  };

  const handleVerifyById = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = idInput.trim();
    if (!/^\d+$/.test(trimmed) || Number(trimmed) <= 0) {
      setError("Introduce un ID numérico entero positivo (ej. 1).");
      return;
    }
    await runVerification({ certificateId: Number(trimmed) });
  };

  const handleRecordOnChainVerification = async () => {
    if (!signer || !result?.certificate) return;
    setRecordingTx(true);
    setError(null);
    try {
      const { txHash } = await service.verifyCertificateOnChain(
        signer,
        result.certificate.certificateHash,
      );
      setOnChainTxHash(txHash);
    } catch (err: unknown) {
      setError(decodeContractError(err));
    } finally {
      setRecordingTx(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Verificador Público de Certificados
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Contrasta la autenticidad, vigencia y posible revocación de cualquier
          credencial en <strong>{activeNetwork.name}</strong> sin necesidad de
          conectar wallet.
        </p>
      </div>

      {/* Selector de método de verificación */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setMode("file")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            mode === "file"
              ? "bg-indigo-600 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <FileJson className="h-4 w-4" />
          Subir archivo .json
        </button>
        <button
          type="button"
          onClick={() => setMode("hash")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            mode === "hash"
              ? "bg-indigo-600 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Hash className="h-4 w-4" />
          Por Hash SHA-256 / JSON
        </button>
        <button
          type="button"
          onClick={() => setMode("id")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            mode === "id"
              ? "bg-indigo-600 text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <FileSearch className="h-4 w-4" />
          Por ID de Certificado
        </button>
      </div>

      <Card>
        <CardBody>
          {mode === "file" && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
                  isDragging
                    ? "border-indigo-500 bg-indigo-50"
                    : "border-slate-300 bg-slate-50 hover:border-indigo-400"
                }`}
              >
                <UploadCloud className="h-10 w-10 text-indigo-500" />
                <p className="mt-3 text-sm font-semibold text-slate-800">
                  Arrastra aquí el archivo <code className="font-mono">.json</code>{" "}
                  del certificado
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  El cálculo SHA-256 se realiza 100% en tu navegador sin enviar
                  datos personales a ningún servidor.
                </p>
                <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
                  Seleccionar archivo JSON
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
                {uploadedFileName && (
                  <p className="mt-3 text-xs font-medium text-indigo-700">
                    Archivo cargado: {uploadedFileName}
                  </p>
                )}
              </div>

              {uploadedJsonPreview && (
                <details className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                    Ver contenido JSON del archivo cargado
                  </summary>
                  <pre className="mt-2 max-h-56 overflow-auto rounded bg-slate-900 p-3 font-mono text-xs text-slate-100">
                    {uploadedJsonPreview}
                  </pre>
                </details>
              )}
            </div>
          )}

          {mode === "hash" && (
            <form onSubmit={handleVerifyHashOrText} className="space-y-4">
              <FormField
                label="Hash SHA-256 (0x...) o texto JSON completo"
                htmlFor="hashInput"
                required
                hint="Si pegas un hash bytes32 (0x + 64 hex) se consultará directamente; si pegas texto/JSON se calculará su SHA-256 automáticamente."
              >
                <textarea
                  id="hashInput"
                  rows={4}
                  required
                  value={hashOrJsonInput}
                  onChange={(e) => setHashOrJsonInput(e.target.value)}
                  placeholder="0x6454c4afb1bbb8f6... o pega aquí el contenido exacto del JSON"
                  className={`${INPUT_CLASSNAME} font-mono`}
                />
              </FormField>
              <Button type="submit" loading={verifying}>
                <ShieldCheck className="h-4 w-4" />
                Verificar hash on-chain
              </Button>
            </form>
          )}

          {mode === "id" && (
            <form
              onSubmit={handleVerifyById}
              className="flex flex-col gap-3 sm:flex-row sm:items-end"
            >
              <div className="flex-1">
                <FormField
                  label="ID numérico del certificado"
                  htmlFor="idInput"
                  required
                >
                  <input
                    id="idInput"
                    type="number"
                    min={1}
                    required
                    value={idInput}
                    onChange={(e) => setIdInput(e.target.value)}
                    placeholder="Ej. 1"
                    className={INPUT_CLASSNAME}
                  />
                </FormField>
              </div>
              <Button type="submit" loading={verifying}>
                <FileSearch className="h-4 w-4" />
                Consultar por ID
              </Button>
            </form>
          )}
        </CardBody>
      </Card>

      {error && (
        <Alert tone="error" title="Error durante la verificación">
          {error}
        </Alert>
      )}

      {onChainTxHash && (
        <Alert tone="success" title="Auditoría on-chain registrada">
          Se emitió el evento <code className="font-mono">CertificateVerified</code>{" "}
          en la transacción{" "}
          <span className="font-mono text-xs">{onChainTxHash}</span>.
        </Alert>
      )}

      {/* Resultado de la verificación */}
      {result && (
        <Card>
          <CardHeader
            title="Resultado de la Verificación Criptográfica"
            description={
              result.computedHash
                ? `Hash verificado: ${result.computedHash}`
                : undefined
            }
            action={
              result.found && result.effectiveStatus !== null ? (
                <StatusBadge
                  status={
                    CERTIFICATE_STATUS_LABELS[
                      result.effectiveStatus
                    ] as StatusKind
                  }
                />
              ) : (
                <StatusBadge status="Revoked" compact />
              )
            }
          />
          <CardBody className="space-y-5">
            {!result.found && (
              <Alert tone="error" title="Credencial NO encontrada en blockchain">
                El hash SHA-256 o identificador consultado no coincide con
                ningún certificado registrado en el contrato inteligente. Si el
                archivo JSON fue alterado en un solo carácter, su hash ya no
                coincidirá.
              </Alert>
            )}

            {result.found && result.certificate && (
              <>
                {result.effectiveStatus === CertificateStatus.Valid && (
                  <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
                    <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
                    <div>
                      <p className="font-bold">CERTIFICADO VÁLIDO Y AUTÉNTICO</p>
                      <p className="mt-1 text-sm">
                        La huella SHA-256 coincide exactamente con el registro
                        inmutable #{result.certificate.id}, no ha sido revocado
                        y se encuentra vigente.
                      </p>
                    </div>
                  </div>
                )}

                {result.effectiveStatus === CertificateStatus.Revoked && (
                  <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-900">
                    <XCircle className="h-6 w-6 shrink-0 text-rose-600" />
                    <div className="space-y-1">
                      <p className="font-bold">CERTIFICADO REVOCADO</p>
                      {result.revocation ? (
                        <>
                          <p className="text-sm">
                            <strong>Motivo:</strong> {result.revocation.reason}
                          </p>
                          <p className="text-xs">
                            Revocado el{" "}
                            <strong>
                              {formatUnixTimestamp(
                                result.revocation.revocationDate,
                              )}
                            </strong>{" "}
                            por{" "}
                            <span className="font-mono">
                              {result.revocation.revokedBy}
                            </span>
                            .
                          </p>
                        </>
                      ) : (
                        <p className="text-sm">
                          Este certificado fue revocado por su emisor.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {result.effectiveStatus === CertificateStatus.Expired && (
                  <div className="flex items-start gap-3 rounded-xl border border-orange-200 bg-orange-50 p-4 text-orange-900">
                    <ShieldAlert className="h-6 w-6 shrink-0 text-orange-600" />
                    <div>
                      <p className="font-bold">CERTIFICADO EXPIRADO</p>
                      <p className="mt-1 text-sm">
                        El certificado fue emitido legítimamente, pero superó su
                        fecha de vencimiento (
                        {formatUnixTimestamp(result.certificate.expiryDate)}).
                      </p>
                    </div>
                  </div>
                )}

                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  <div className="rounded-lg bg-slate-50 p-3.5">
                    <dt className="text-xs font-semibold uppercase text-slate-500">
                      Programa / Titulación
                    </dt>
                    <dd className="mt-1 font-semibold text-slate-900">
                      {result.certificate.programName}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3.5">
                    <dt className="text-xs font-semibold uppercase text-slate-500">
                      Tipo / ID
                    </dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {CERTIFICATE_TYPE_LABELS[result.certificate.certificateType]}{" "}
                      · #{result.certificate.id}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3.5">
                    <dt className="text-xs font-semibold uppercase text-slate-500">
                      Titular (Recipient)
                    </dt>
                    <dd className="mt-1 break-all font-mono text-xs text-slate-900">
                      {result.certificate.recipient}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3.5">
                    <dt className="text-xs font-semibold uppercase text-slate-500">
                      Emisión / Expiración
                    </dt>
                    <dd className="mt-1 text-xs text-slate-800">
                      {formatUnixTimestamp(result.certificate.issuedDate)} →{" "}
                      {formatUnixTimestamp(result.certificate.expiryDate)}
                    </dd>
                  </div>
                </dl>

                {result.issuer && (
                  <IssuerBadge issuer={result.issuer} showDetails />
                )}

                <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                  <Link href={`/certificates/${result.certificate.id}`}>
                    <Button variant="outline" size="sm">
                      Ver ficha completa #{result.certificate.id}
                    </Button>
                  </Link>
                  {isConnected && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={recordingTx}
                      onClick={() => void handleRecordOnChainVerification()}
                    >
                      <ShieldCheck className="h-4 w-4" />
                      Registrar verificación auditable on-chain
                    </Button>
                  )}
                </div>
              </>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}

export default function VerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-slate-500">
          Cargando verificador público...
        </div>
      }
    >
      <VerifyContent />
    </Suspense>
  );
}
