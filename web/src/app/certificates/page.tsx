"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FilePlus2, RefreshCw, Search } from "lucide-react";
import { useWallet } from "@/hooks/useWallet";
import {
  type CertificateData,
  CertificateStatus,
  decodeContractError,
  isValidBytes32,
  isValidEvmAddress,
} from "@/lib/web3";
import {
  Alert,
  Button,
  Card,
  CardBody,
  INPUT_CLASSNAME,
} from "@/components/ui";
import { CertificateCard } from "@/components/CertificateCard";

type ActiveTab = "recent" | "issued" | "received" | "search";

export default function CertificatesPage() {
  const { account, isConnected, isAuthorizedIssuer, service } = useWallet();

  const [tab, setTab] = useState<ActiveTab>("recent");
  const [statusFilter, setStatusFilter] = useState<"all" | CertificateStatus>(
    "all",
  );
  const [recentCerts, setRecentCerts] = useState<CertificateData[]>([]);
  const [issuedCerts, setIssuedCerts] = useState<CertificateData[]>([]);
  const [receivedCerts, setReceivedCerts] = useState<CertificateData[]>([]);
  const [searchResults, setSearchResults] = useState<CertificateData[]>([]);
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLists = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const recent = await service.getRecentCertificates(24);
      setRecentCerts(recent);

      if (account) {
        const [issued, received] = await Promise.all([
          service.getIssuerCertificates(account),
          service.getRecipientCertificates(account),
        ]);
        setIssuedCerts(issued);
        setReceivedCerts(received);
      } else {
        setIssuedCerts([]);
        setReceivedCerts([]);
      }
    } catch (err: unknown) {
      setError(decodeContractError(err));
    } finally {
      setLoading(false);
    }
  }, [account, service]);

  useEffect(() => {
    void loadLists();
  }, [loadLists]);

  const handleQuickLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;

    setSearching(true);
    setError(null);
    setTab("search");

    try {
      if (/^\d+$/.test(q)) {
        const cert = await service.getCertificate(Number(q));
        setSearchResults(cert ? [cert] : []);
      } else if (isValidBytes32(q)) {
        const cert = await service.getCertificateByHash(q);
        setSearchResults(cert ? [cert] : []);
      } else if (isValidEvmAddress(q)) {
        const [asIssuer, asRecipient] = await Promise.all([
          service.getIssuerCertificates(q),
          service.getRecipientCertificates(q),
        ]);
        const unique = new Map<number, CertificateData>();
        for (const c of [...asIssuer, ...asRecipient]) {
          unique.set(c.id, c);
        }
        setSearchResults(
          Array.from(unique.values()).sort((a, b) => b.id - a.id),
        );
      } else {
        setError(
          "Introduce un ID numérico, un hash SHA-256 (0x + 64 hex) o una dirección EVM válida.",
        );
        setSearchResults([]);
      }
    } catch (err: unknown) {
      setError(decodeContractError(err));
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const activeItems = useMemo(() => {
    const base =
      tab === "issued"
        ? issuedCerts
        : tab === "received"
          ? receivedCerts
          : tab === "search"
            ? searchResults
            : recentCerts;

    if (statusFilter === "all") return base;
    return base.filter((c) => c.status === statusFilter);
  }, [tab, statusFilter, issuedCerts, receivedCerts, searchResults, recentCerts]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Catálogo de Certificados
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Consulta certificados emitidos, recibidos o busca directamente por
            ID, hash SHA-256 o dirección EVM.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            loading={loading}
            onClick={() => void loadLists()}
          >
            <RefreshCw className="h-4 w-4" />
            Recargar
          </Button>
          {isAuthorizedIssuer && (
            <Link href="/certificates/issue">
              <Button variant="primary" size="sm">
                <FilePlus2 className="h-4 w-4" />
                Emitir nuevo
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Consulta rápida */}
      <Card>
        <CardBody>
          <form
            onSubmit={handleQuickLookup}
            className="flex flex-col gap-3 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Buscar por ID (#1), hash SHA-256 (0x...) o dirección EVM (emisor/destinatario)..."
                className={`${INPUT_CLASSNAME} pl-9 font-mono`}
              />
            </div>
            <Button type="submit" loading={searching}>
              Consultar on-chain
            </Button>
          </form>
        </CardBody>
      </Card>

      {error && <Alert tone="error">{error}</Alert>}

      {/* Pestañas y filtro de estado */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("recent")}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              tab === "recent"
                ? "bg-indigo-600 text-white"
                : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            Recientes ({recentCerts.length})
          </button>
          <button
            type="button"
            disabled={!isConnected}
            onClick={() => setTab("issued")}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-40 ${
              tab === "issued"
                ? "bg-indigo-600 text-white"
                : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            Emitidos por mí ({issuedCerts.length})
          </button>
          <button
            type="button"
            disabled={!isConnected}
            onClick={() => setTab("received")}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium disabled:opacity-40 ${
              tab === "received"
                ? "bg-indigo-600 text-white"
                : "bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            Recibidos por mí ({receivedCerts.length})
          </button>
          {tab === "search" && (
            <button
              type="button"
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
            >
              Resultados búsqueda ({searchResults.length})
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500">Estado:</span>
          <select
            aria-label="Filtrar por estado"
            value={String(statusFilter)}
            onChange={(e) => {
              const val = e.target.value;
              setStatusFilter(
                val === "all" ? "all" : (Number(val) as CertificateStatus),
              );
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="all">Todos</option>
            <option value={CertificateStatus.Valid}>Valid</option>
            <option value={CertificateStatus.Revoked}>Revoked</option>
            <option value={CertificateStatus.Expired}>Expired</option>
          </select>
        </div>
      </div>

      {/* Grid de resultados */}
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">
          Cargando certificados desde blockchain...
        </div>
      ) : activeItems.length === 0 ? (
        <Card>
          <CardBody className="py-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              No se encontraron certificados en esta vista.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Prueba cambiando el filtro, realizando una consulta directa o
              emitiendo un nuevo certificado.
            </p>
          </CardBody>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {activeItems.map((cert) => (
            <CertificateCard key={cert.id} certificate={cert} />
          ))}
        </div>
      )}
    </div>
  );
}
