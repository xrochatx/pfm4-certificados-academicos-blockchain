"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Download,
  FileJson,
  Layers,
  Plus,
  Send,
  Trash2,
  Wallet,
} from "lucide-react";
import { useWallet } from "@/hooks/useWallet";
import {
  CERTIFICATE_TYPE_LABELS,
  type CertificateJsonDocument,
  CertificateType,
  type IssueCertificateParams,
  computeSha256Hex,
  decodeContractError,
  isValidEvmAddress,
  serializeCertificateJson,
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
} from "@/components/ui";
import { IssuerBadge } from "@/components/IssuerBadge";
import { saveCertificateJsonToStorage } from "@/lib/certificateStorage";

interface BatchRow {
  uid: string;
  recipient: string;
  recipientName: string;
  certificateType: CertificateType;
  programName: string;
  expiryDateLocal: string;
  metadataURI: string;
}

interface IssuedArtifact {
  certificateId: number | null;
  hash: string;
  jsonString: string;
  fileName: string;
}

function parseLocalDateToUnix(localValue: string): number {
  if (!localValue.trim()) return 0;
  const ms = new Date(localValue).getTime();
  if (Number.isNaN(ms)) return 0;
  return Math.floor(ms / 1000);
}

function downloadJsonFile(content: string, fileName: string) {
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export default function IssueCertificatePage() {
  const {
    account,
    isConnected,
    isConnecting,
    issuer,
    isAuthorizedIssuer,
    signer,
    service,
    connect,
    refreshUserState,
  } = useWallet();

  const [mode, setMode] = useState<"single" | "batch">("single");

  // --- Estado formulario individual ---
  const [recipient, setRecipient] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [certificateType, setCertificateType] = useState<CertificateType>(
    CertificateType.Diploma,
  );
  const [programName, setProgramName] = useState("");
  const [expiryDateLocal, setExpiryDateLocal] = useState("");
  const [metadataURI, setMetadataURI] = useState("ipfs://QmAcademicCredential");
  const [notes, setNotes] = useState("");
  const [issuedAtISO, setIssuedAtISO] = useState<string>(() =>
    new Date().toISOString(),
  );

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [singleResult, setSingleResult] = useState<{
    txHash: string;
    artifact: IssuedArtifact;
  } | null>(null);

  // --- Estado formulario por lotes ---
  const [batchRows, setBatchRows] = useState<BatchRow[]>([
    {
      uid: "row-1",
      recipient: "",
      recipientName: "",
      certificateType: CertificateType.Diploma,
      programName: "",
      expiryDateLocal: "",
      metadataURI: "ipfs://QmBatchCredential1",
    },
  ]);
  const [batchResult, setBatchResult] = useState<{
    txHash: string;
    artifacts: IssuedArtifact[];
  } | null>(null);

  // Documento JSON + SHA-256 en tiempo real (modo individual)
  const previewPayload = useMemo(() => {
    const expiryUnix = parseLocalDateToUnix(expiryDateLocal);
    const doc: CertificateJsonDocument = {
      schemaVersion: "1.0.0",
      standard: "PFM4-AcademicCertification-SHA256",
      recipient: recipient.trim(),
      recipientName: recipientName.trim(),
      certificateType,
      certificateTypeLabel: CERTIFICATE_TYPE_LABELS[certificateType],
      programName: programName.trim(),
      issuer: account ?? "",
      issuerName: issuer?.name ?? "",
      institutionId: issuer?.institutionId ?? "",
      issuedAtISO,
      expiryDate: expiryUnix,
      metadataURI: metadataURI.trim(),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    const jsonString = serializeCertificateJson(doc);
    const hash = computeSha256Hex(jsonString);
    return { doc, jsonString, hash, expiryUnix };
  }, [
    recipient,
    recipientName,
    certificateType,
    programName,
    expiryDateLocal,
    metadataURI,
    notes,
    issuedAtISO,
    account,
    issuer,
  ]);

  const handleIssueSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSingleResult(null);

    if (!signer || !account || !isAuthorizedIssuer) {
      setError(
        "Solo un emisor verificado y en estado Active puede emitir certificados.",
      );
      return;
    }
    if (!isValidEvmAddress(recipient)) {
      setError("La dirección EVM del destinatario no es válida.");
      return;
    }

    setSubmitting(true);
    try {
      const { txHash, certificateId } = await service.issueCertificate(signer, {
        certificateHash: previewPayload.hash,
        recipient: recipient.trim(),
        certificateType,
        programName: programName.trim(),
        expiryDate: previewPayload.expiryUnix,
        metadataURI: metadataURI.trim(),
      });

      const fileName = `certificado-${certificateId ?? "nuevo"}-${previewPayload.hash.slice(2, 10)}.json`;
      saveCertificateJsonToStorage(
        previewPayload.hash,
        previewPayload.jsonString,
      );
      setSingleResult({
        txHash,
        artifact: {
          certificateId,
          hash: previewPayload.hash,
          jsonString: previewPayload.jsonString,
          fileName,
        },
      });
      // Renovar marca temporal para evitar colisión de hash en la siguiente emisión
      setIssuedAtISO(new Date().toISOString());
      await refreshUserState();
    } catch (err: unknown) {
      setError(decodeContractError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const addBatchRow = () => {
    setBatchRows((prev) => [
      ...prev,
      {
        uid: `row-${Date.now()}-${prev.length + 1}`,
        recipient: "",
        recipientName: "",
        certificateType: CertificateType.Certificate,
        programName: "",
        expiryDateLocal: "",
        metadataURI: `ipfs://QmBatchCredential${prev.length + 1}`,
      },
    ]);
  };

  const updateBatchRow = <K extends keyof BatchRow>(
    uid: string,
    key: K,
    value: BatchRow[K],
  ) => {
    setBatchRows((prev) =>
      prev.map((row) => (row.uid === uid ? { ...row, [key]: value } : row)),
    );
  };

  const removeBatchRow = (uid: string) => {
    setBatchRows((prev) =>
      prev.length > 1 ? prev.filter((row) => row.uid !== uid) : prev,
    );
  };

  const handleIssueBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBatchResult(null);

    if (!signer || !account || !isAuthorizedIssuer) {
      setError(
        "Solo un emisor verificado y en estado Active puede emitir lotes.",
      );
      return;
    }

    const batchTimestamp = new Date().toISOString();
    const paramsList: IssueCertificateParams[] = [];
    const preparedArtifacts: Array<{ hash: string; jsonString: string }> = [];

    for (let i = 0; i < batchRows.length; i++) {
      const row = batchRows[i];
      if (!isValidEvmAddress(row.recipient)) {
        setError(`Fila #${i + 1}: dirección EVM del destinatario inválida.`);
        return;
      }
      if (!row.programName.trim() || !row.metadataURI.trim()) {
        setError(
          `Fila #${i + 1}: programa y metadataURI son campos obligatorios.`,
        );
        return;
      }

      const expiryUnix = parseLocalDateToUnix(row.expiryDateLocal);
      const doc: CertificateJsonDocument = {
        schemaVersion: "1.0.0",
        standard: "PFM4-AcademicCertification-SHA256",
        recipient: row.recipient.trim(),
        recipientName: row.recipientName.trim() || `Estudiante #${i + 1}`,
        certificateType: row.certificateType,
        certificateTypeLabel: CERTIFICATE_TYPE_LABELS[row.certificateType],
        programName: row.programName.trim(),
        issuer: account,
        issuerName: issuer?.name ?? "",
        institutionId: issuer?.institutionId ?? "",
        issuedAtISO: `${batchTimestamp}#${i + 1}`,
        expiryDate: expiryUnix,
        metadataURI: row.metadataURI.trim(),
      };
      const jsonString = serializeCertificateJson(doc);
      const hash = computeSha256Hex(jsonString);

      paramsList.push({
        certificateHash: hash,
        recipient: row.recipient.trim(),
        certificateType: row.certificateType,
        programName: row.programName.trim(),
        expiryDate: expiryUnix,
        metadataURI: row.metadataURI.trim(),
      });
      preparedArtifacts.push({ hash, jsonString });
    }

    setSubmitting(true);
    try {
      const { txHash, certificateIds } = await service.batchIssueCertificates(
        signer,
        paramsList,
      );

      const artifacts: IssuedArtifact[] = preparedArtifacts.map((art, idx) => {
        const id = certificateIds[idx] ?? null;
        saveCertificateJsonToStorage(art.hash, art.jsonString);
        return {
          certificateId: id,
          hash: art.hash,
          jsonString: art.jsonString,
          fileName: `certificado-lote-${id ?? idx + 1}-${art.hash.slice(2, 10)}.json`,
        };
      });

      setBatchResult({ txHash, artifacts });
      await refreshUserState();
    } catch (err: unknown) {
      setError(decodeContractError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Emisión de Certificados Académicos
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Genera credenciales JSON verificables, calcula su hash SHA-256 en
            cliente y ancla la emisión on-chain.
          </p>
        </div>

        <div className="flex rounded-lg border border-slate-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${
              mode === "single"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <FileJson className="h-4 w-4" />
            Individual
          </button>
          <button
            type="button"
            onClick={() => setMode("batch")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${
              mode === "batch"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Layers className="h-4 w-4" />
            Por lotes (Batch)
          </button>
        </div>
      </div>

      {/* Estado de autorización del emisor */}
      {!isConnected ? (
        <Alert tone="warning" title="Wallet no conectada">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Conecta la wallet de una institución emisora verificada para
              expedir credenciales.
            </span>
            <Button
              size="sm"
              loading={isConnecting}
              onClick={() => void connect()}
            >
              <Wallet className="h-4 w-4" />
              Conectar MetaMask
            </Button>
          </div>
        </Alert>
      ) : issuer ? (
        <div className="space-y-3">
          <IssuerBadge issuer={issuer} showDetails />
          {!isAuthorizedIssuer && (
            <Alert tone="warning" title="Emisor sin permisos de emisión">
              Tu institución debe estar <strong>verificada por el admin</strong>{" "}
              y en estado <code className="font-mono">Active</code> para emitir
              certificados.
            </Alert>
          )}
        </div>
      ) : (
        <Alert tone="warning" title="Cuenta no registrada como institución">
          Tu wallet no está registrada como emisor. Regístrate primero desde la{" "}
          <Link href="/" className="font-semibold underline">
            página de inicio
          </Link>{" "}
          y solicita la verificación del administrador.
        </Alert>
      )}

      {error && (
        <Alert tone="error" title="Error en la emisión">
          {error}
        </Alert>
      )}

      {/* MODO INDIVIDUAL */}
      {mode === "single" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Card>
              <CardHeader
                title="Datos del certificado individual"
                description="Al modificar cualquier campo se actualiza automáticamente el JSON y su huella SHA-256."
              />
              <CardBody>
                <form onSubmit={handleIssueSingle} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      label="Dirección EVM del titular"
                      htmlFor="recipient"
                      required
                    >
                      <input
                        id="recipient"
                        type="text"
                        required
                        value={recipient}
                        onChange={(e) => setRecipient(e.target.value)}
                        placeholder="0x..."
                        className={`${INPUT_CLASSNAME} font-mono`}
                      />
                    </FormField>

                    <FormField
                      label="Nombre del estudiante (solo JSON off-chain)"
                      htmlFor="recipientName"
                      required
                    >
                      <input
                        id="recipientName"
                        type="text"
                        required
                        value={recipientName}
                        onChange={(e) => setRecipientName(e.target.value)}
                        placeholder="Ana García López"
                        className={INPUT_CLASSNAME}
                      />
                    </FormField>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField
                      label="Tipo de credencial"
                      htmlFor="certificateType"
                      required
                    >
                      <select
                        id="certificateType"
                        value={certificateType}
                        onChange={(e) =>
                          setCertificateType(
                            Number(e.target.value) as CertificateType,
                          )
                        }
                        className={INPUT_CLASSNAME}
                      >
                        {Object.entries(CERTIFICATE_TYPE_LABELS).map(
                          ([val, label]) => (
                            <option key={val} value={val}>
                              {label}
                            </option>
                          ),
                        )}
                      </select>
                    </FormField>

                    <FormField
                      label="Fecha de expiración (opcional)"
                      htmlFor="expiryDateLocal"
                      hint="Déjalo vacío para certificados permanentes (expiryDate = 0)."
                    >
                      <input
                        id="expiryDateLocal"
                        type="datetime-local"
                        value={expiryDateLocal}
                        onChange={(e) => setExpiryDateLocal(e.target.value)}
                        className={INPUT_CLASSNAME}
                      />
                    </FormField>
                  </div>

                  <FormField
                    label="Nombre del programa o titulación"
                    htmlFor="programName"
                    required
                  >
                    <input
                      id="programName"
                      type="text"
                      required
                      value={programName}
                      onChange={(e) => setProgramName(e.target.value)}
                      placeholder="Máster en Desarrollo Blockchain y Web3"
                      className={INPUT_CLASSNAME}
                    />
                  </FormField>

                  <FormField
                    label="Metadata URI (IPFS / HTTPS)"
                    htmlFor="metadataURI"
                    required
                  >
                    <input
                      id="metadataURI"
                      type="text"
                      required
                      value={metadataURI}
                      onChange={(e) => setMetadataURI(e.target.value)}
                      placeholder="ipfs://Qm..."
                      className={`${INPUT_CLASSNAME} font-mono`}
                    />
                  </FormField>

                  <FormField
                    label="Notas académicas / calificación (solo JSON off-chain)"
                    htmlFor="notes"
                  >
                    <textarea
                      id="notes"
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ej. Mención Cum Laude · Promoción 2026"
                      className={INPUT_CLASSNAME}
                    />
                  </FormField>

                  <Button
                    type="submit"
                    variant="primary"
                    loading={submitting}
                    disabled={!isAuthorizedIssuer}
                    className="w-full"
                  >
                    <Send className="h-4 w-4" />
                    Firmar y emitir certificado on-chain
                  </Button>
                </form>
              </CardBody>
            </Card>
          </div>

          <div className="space-y-4 lg:col-span-5">
            {singleResult && (
              <Alert tone="success" title="Certificado emitido con éxito">
                <div className="space-y-3">
                  <p>
                    ID asignado:{" "}
                    <strong>#{singleResult.artifact.certificateId ?? "—"}</strong>{" "}
                    · Tx:{" "}
                    <span className="font-mono text-xs">
                      {shortenAddress(singleResult.txHash, 8)}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() =>
                        downloadJsonFile(
                          singleResult.artifact.jsonString,
                          singleResult.artifact.fileName,
                        )
                      }
                    >
                      <Download className="h-4 w-4" />
                      Descargar .json verificable
                    </Button>
                    {singleResult.artifact.certificateId && (
                      <Link
                        href={`/certificates/${singleResult.artifact.certificateId}`}
                      >
                        <Button size="sm" variant="outline">
                          Ver detalle
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              </Alert>
            )}

            <Card>
              <CardHeader
                title="Vista previa del JSON y Hash SHA-256"
                description="Este hash bytes32 es el que se anclará en AcademicCertification.sol."
              />
              <CardBody className="space-y-3">
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">
                    SHA-256 (bytes32)
                  </p>
                  <p className="mt-1 break-all font-mono text-xs text-indigo-950">
                    {previewPayload.hash}
                  </p>
                </div>

                <pre className="max-h-80 overflow-auto rounded-lg bg-slate-900 p-3.5 font-mono text-xs text-slate-100">
                  {previewPayload.jsonString}
                </pre>
              </CardBody>
            </Card>
          </div>
        </div>
      ) : (
        /* MODO POR LOTES (BATCH) */
        <div className="space-y-6">
          {batchResult && (
            <Alert
              tone="success"
              title={`Lote emitido atómicamente (${batchResult.artifacts.length} certificados)`}
            >
              <div className="space-y-3">
                <p className="font-mono text-xs">
                  Tx: {batchResult.txHash}
                </p>
                <div className="flex flex-wrap gap-2">
                  {batchResult.artifacts.map((art, index) => (
                    <Button
                      key={art.hash}
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        downloadJsonFile(art.jsonString, art.fileName)
                      }
                    >
                      <Download className="h-3.5 w-3.5" />
                      JSON #{art.certificateId ?? index + 1}
                    </Button>
                  ))}
                </div>
              </div>
            </Alert>
          )}

          <Card>
            <CardHeader
              title="Emisión por lotes (batchIssueCertificates)"
              description="Emite múltiples certificados en una única transacción atómica. Si uno falla, se revierte todo el lote."
              action={
                <Button size="sm" variant="outline" onClick={addBatchRow}>
                  <Plus className="h-4 w-4" />
                  Añadir fila
                </Button>
              }
            />
            <CardBody>
              <form onSubmit={handleIssueBatch} className="space-y-5">
                {batchRows.map((row, idx) => (
                  <div
                    key={row.uid}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wide text-indigo-700">
                        Certificado #{idx + 1}
                      </span>
                      {batchRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeBatchRow(row.uid)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Eliminar
                        </button>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <FormField label="Dirección titular" required>
                        <input
                          type="text"
                          required
                          value={row.recipient}
                          onChange={(e) =>
                            updateBatchRow(row.uid, "recipient", e.target.value)
                          }
                          placeholder="0x..."
                          className={`${INPUT_CLASSNAME} font-mono`}
                        />
                      </FormField>

                      <FormField label="Nombre estudiante (JSON)">
                        <input
                          type="text"
                          value={row.recipientName}
                          onChange={(e) =>
                            updateBatchRow(
                              row.uid,
                              "recipientName",
                              e.target.value,
                            )
                          }
                          placeholder="Estudiante"
                          className={INPUT_CLASSNAME}
                        />
                      </FormField>

                      <FormField label="Tipo" required>
                        <select
                          value={row.certificateType}
                          onChange={(e) =>
                            updateBatchRow(
                              row.uid,
                              "certificateType",
                              Number(e.target.value) as CertificateType,
                            )
                          }
                          className={INPUT_CLASSNAME}
                        >
                          {Object.entries(CERTIFICATE_TYPE_LABELS).map(
                            ([val, label]) => (
                              <option key={val} value={val}>
                                {label}
                              </option>
                            ),
                          )}
                        </select>
                      </FormField>

                      <FormField label="Programa académico" required>
                        <input
                          type="text"
                          required
                          value={row.programName}
                          onChange={(e) =>
                            updateBatchRow(
                              row.uid,
                              "programName",
                              e.target.value,
                            )
                          }
                          placeholder="Especialista Smart Contracts"
                          className={INPUT_CLASSNAME}
                        />
                      </FormField>

                      <FormField label="Expiración (opcional)">
                        <input
                          type="datetime-local"
                          value={row.expiryDateLocal}
                          onChange={(e) =>
                            updateBatchRow(
                              row.uid,
                              "expiryDateLocal",
                              e.target.value,
                            )
                          }
                          className={INPUT_CLASSNAME}
                        />
                      </FormField>

                      <FormField label="Metadata URI" required>
                        <input
                          type="text"
                          required
                          value={row.metadataURI}
                          onChange={(e) =>
                            updateBatchRow(
                              row.uid,
                              "metadataURI",
                              e.target.value,
                            )
                          }
                          placeholder="ipfs://..."
                          className={`${INPUT_CLASSNAME} font-mono`}
                        />
                      </FormField>
                    </div>
                  </div>
                ))}

                <Button
                  type="submit"
                  variant="primary"
                  loading={submitting}
                  disabled={!isAuthorizedIssuer}
                >
                  <Layers className="h-4 w-4" />
                  Emitir lote ({batchRows.length}{" "}
                  {batchRows.length === 1 ? "certificado" : "certificados"})
                </Button>
              </form>
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
