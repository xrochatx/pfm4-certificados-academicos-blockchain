"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Award,
  Building2,
  CheckCircle2,
  FileSearch,
  Lock,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useWallet } from "@/hooks/useWallet";
import { SUPPORTED_CHAIN_LIST } from "@/contracts/config";
import {
  type ContractStats,
  decodeContractError,
  isValidEvmAddress,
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

export default function HomePage() {
  const router = useRouter();
  const {
    account,
    activeNetwork,
    isConnected,
    isConnecting,
    isAdmin,
    issuer,
    signer,
    service,
    error: walletError,
    connect,
    switchNetwork,
    refreshUserState,
  } = useWallet();

  const [stats, setStats] = useState<ContractStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [quickQuery, setQuickQuery] = useState("");

  // Estado formulario registerIssuer
  const [issuerAddress, setIssuerAddress] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [institutionId, setInstitutionId] = useState("");
  const [metadataURI, setMetadataURI] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [txSuccess, setTxSuccess] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);

  useEffect(() => {
    if (account && !isAdmin) {
      setIssuerAddress(account);
    } else if (account && !issuerAddress) {
      setIssuerAddress(account);
    }
  }, [account, isAdmin, issuerAddress]);

  const loadStats = useCallback(async () => {
    try {
      setStatsError(null);
      const data = await service.getContractStats();
      setStats(data);
    } catch (err: unknown) {
      setStats(null);
      setStatsError(decodeContractError(err));
    }
  }, [service]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const handleQuickVerify = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickQuery.trim();
    if (!trimmed) {
      router.push("/verify");
      return;
    }
    router.push(`/verify?q=${encodeURIComponent(trimmed)}`);
  };

  const handleRegisterIssuer = async (e: React.FormEvent) => {
    e.preventDefault();
    setTxError(null);
    setTxSuccess(null);

    if (!signer || !account) {
      setTxError("Conecta MetaMask antes de registrar una institución.");
      return;
    }

    const targetAddr = (isAdmin ? issuerAddress : account).trim();
    if (!isValidEvmAddress(targetAddr)) {
      setTxError("Introduce una dirección EVM válida para la institución.");
      return;
    }

    setSubmitting(true);
    try {
      const { txHash } = await service.registerIssuer(signer, {
        issuerAddress: targetAddr,
        name: institutionName,
        institutionId,
        metadataURI,
      });
      setTxSuccess(
        `Institución registrada correctamente. Tx: ${shortenAddress(txHash, 8)}. Pendiente de verificación por el administrador.`,
      );
      setInstitutionName("");
      setInstitutionId("");
      setMetadataURI("");
      await Promise.all([refreshUserState(), loadStats()]);
    } catch (err: unknown) {
      setTxError(decodeContractError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-900 px-6 py-10 text-white shadow-lg sm:px-10 sm:py-12">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-5 lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/20 px-3 py-1 text-xs font-medium text-indigo-100">
              <ShieldCheck className="h-3.5 w-3.5" />
              PFM 4 · Certificación Académica Digital en Blockchain
            </span>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Emisión, verificación SHA-256 y revocación auditable de títulos
              académicos
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-indigo-100/90 sm:text-base">
              Ancla credenciales académicas en Ethereum y redes EVM mediante el
              hash criptográfico SHA-256 del documento JSON, preservando la
              privacidad de los datos personales y ofreciendo verificación
              pública instantánea.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {!isConnected ? (
                <Button
                  size="lg"
                  variant="primary"
                  loading={isConnecting}
                  onClick={() => void connect()}
                >
                  <Wallet className="h-4 w-4" />
                  Conectar MetaMask
                </Button>
              ) : (
                <Link href="/dashboard">
                  <Button size="lg" variant="primary">
                    Ir al Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              )}

              <Link href="/verify">
                <Button
                  size="lg"
                  variant="outline"
                  className="border-white/20 bg-white/10 text-white hover:bg-white/20"
                >
                  <FileSearch className="h-4 w-4" />
                  Verificador Público
                </Button>
              </Link>
            </div>
          </div>

          {/* Verificador rápido */}
          <div className="lg:col-span-5">
            <div className="rounded-xl border border-white/15 bg-white/10 p-5 backdrop-blur-md">
              <h2 className="text-base font-semibold text-white">
                Verificación instantánea
              </h2>
              <p className="mt-1 text-xs text-indigo-100/80">
                Introduce un ID de certificado o un hash SHA-256 (bytes32), o
                sube un archivo JSON en el verificador.
              </p>
              <form onSubmit={handleQuickVerify} className="mt-4 space-y-3">
                <input
                  type="text"
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  placeholder="Ej. 1 o 0x6454c4afb1..."
                  className="block w-full rounded-lg border border-white/20 bg-slate-900/60 px-3.5 py-2.5 font-mono text-sm text-white placeholder:text-indigo-200/50 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-400/30"
                />
                <Button type="submit" className="w-full" variant="primary">
                  Verificar credencial
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs text-indigo-100/80">
                <span>
                  Red activa: <strong>{activeNetwork.name}</strong>
                </span>
                {isConnected && (
                  <div className="flex gap-1.5">
                    {SUPPORTED_CHAIN_LIST.map((net) => (
                      <button
                        key={net.chainId}
                        type="button"
                        onClick={() => void switchNetwork(net.chainId)}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                          activeNetwork.chainId === net.chainId
                            ? "bg-indigo-500 text-white"
                            : "bg-white/10 text-indigo-100 hover:bg-white/20"
                        }`}
                      >
                        {net.shortName}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {walletError && (
        <Alert tone="error" title="Error de conexión Web3">
          {walletError}
        </Alert>
      )}

      {/* Métricas en vivo del contrato */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Certificados Emitidos
            </p>
            <p className="mt-2 text-3xl font-bold text-slate-900">
              {stats ? stats.totalCertificatesIssued : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Anclados en {activeNetwork.shortName}
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Emisores Registrados
            </p>
            <p className="mt-2 text-3xl font-bold text-indigo-600">
              {stats ? stats.totalIssuers : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Gobernados por el administrador
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Certificados Revocados
            </p>
            <p className="mt-2 text-3xl font-bold text-rose-600">
              {stats ? stats.totalCertificatesRevoked : "—"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Con motivo auditable on-chain
            </p>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Contrato Activo
            </p>
            <p className="mt-2 font-mono text-sm font-semibold text-slate-900">
              {activeNetwork.contractAddress
                ? shortenAddress(activeNetwork.contractAddress, 6)
                : "Sin configurar"}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Chain ID: {activeNetwork.chainId}
            </p>
          </CardBody>
        </Card>
      </section>

      {statsError && (
        <Alert tone="warning" title="Nodo RPC o contrato no disponible">
          No se pudieron leer las estadísticas desde{" "}
          <span className="font-mono">{activeNetwork.rpcUrl}</span>. Asegúrate
          de tener Anvil ejecutándose o la dirección configurada en{" "}
          <code className="font-mono">.env.local</code>. Detalle: {statsError}
        </Alert>
      )}

      {/* Registro de Emisor + Pilares del sistema */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Card>
            <CardHeader
              title="Registro de Institución Emisora"
              description="Registra tu institución on-chain mediante registerIssuer. Una vez verificada por el administrador, podrás emitir y revocar certificados."
            />
            <CardBody className="space-y-4">
              {issuer && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-slate-600">
                    Tu cuenta ya figura registrada como emisor:
                  </p>
                  <IssuerBadge issuer={issuer} showDetails />
                </div>
              )}

              {txSuccess && (
                <Alert tone="success" title="Registro completado">
                  {txSuccess}
                </Alert>
              )}
              {txError && (
                <Alert tone="error" title="No se pudo completar el registro">
                  {txError}
                </Alert>
              )}

              <form onSubmit={handleRegisterIssuer} className="space-y-4">
                <FormField
                  label="Dirección EVM de la institución"
                  htmlFor="issuerAddress"
                  required
                  hint={
                    isAdmin
                      ? "Como administrador puedes registrar tu propia dirección o la de una universidad."
                      : "Se utilizará la dirección de tu wallet conectada."
                  }
                >
                  <input
                    id="issuerAddress"
                    type="text"
                    required
                    disabled={!isAdmin}
                    value={issuerAddress}
                    onChange={(e) => setIssuerAddress(e.target.value)}
                    placeholder="0x..."
                    className={`${INPUT_CLASSNAME} font-mono`}
                  />
                </FormField>

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    label="Nombre de la institución"
                    htmlFor="institutionName"
                    required
                  >
                    <input
                      id="institutionName"
                      type="text"
                      required
                      value={institutionName}
                      onChange={(e) => setInstitutionName(e.target.value)}
                      placeholder="Universidad Politécnica Web3"
                      className={INPUT_CLASSNAME}
                    />
                  </FormField>

                  <FormField
                    label="Código / ID institucional"
                    htmlFor="institutionId"
                    required
                  >
                    <input
                      id="institutionId"
                      type="text"
                      required
                      value={institutionId}
                      onChange={(e) => setInstitutionId(e.target.value)}
                      placeholder="ES-UPW3-2026"
                      className={INPUT_CLASSNAME}
                    />
                  </FormField>
                </div>

                <FormField
                  label="Metadata URI institucional (opcional)"
                  htmlFor="metadataURI"
                  hint="URL pública o IPFS con información de acreditación de la institución."
                >
                  <input
                    id="metadataURI"
                    type="text"
                    value={metadataURI}
                    onChange={(e) => setMetadataURI(e.target.value)}
                    placeholder="https://universidad.edu/issuer-profile.json"
                    className={INPUT_CLASSNAME}
                  />
                </FormField>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {isConnected ? (
                    <Button
                      type="submit"
                      variant="primary"
                      loading={submitting}
                      disabled={Boolean(issuer && !isAdmin)}
                    >
                      <Building2 className="h-4 w-4" />
                      Registrar institución on-chain
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="primary"
                      loading={isConnecting}
                      onClick={() => void connect()}
                    >
                      <Wallet className="h-4 w-4" />
                      Conectar wallet para registrar
                    </Button>
                  )}
                </div>
              </form>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardBody className="space-y-4">
              <h3 className="text-base font-semibold text-slate-900">
                Garantías de diseño del PFM 4
              </h3>
              <ul className="space-y-3 text-sm text-slate-600">
                <li className="flex items-start gap-2.5">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                  <span>
                    <strong>Privacidad por diseño:</strong> el nombre del
                    estudiante y los detalles viven en el archivo JSON
                    off-chain; en blockchain solo se ancla el hash SHA-256 (
                    <code className="font-mono text-xs">bytes32</code>).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    <strong>Emisores verificados:</strong> solo instituciones
                    validadas por el administrador y en estado{" "}
                    <code className="font-mono text-xs">Active</code> pueden
                    emitir o revocar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Award className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <span>
                    <strong>Ciclo de vida verificable:</strong> emisión
                    individual o por lotes, control dinámico de expiración y
                    revocación con motivo permanente.
                  </span>
                </li>
              </ul>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <Link href="/certificates">
                  <Button variant="outline" className="w-full" size="sm">
                    Explorar certificados
                  </Button>
                </Link>
                <Link href="/admin">
                  <Button variant="outline" className="w-full" size="sm">
                    Panel Admin
                  </Button>
                </Link>
              </div>
            </CardBody>
          </Card>
        </div>
      </section>
    </div>
  );
}
