"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  FilePlus2,
  FileSearch,
  RefreshCw,
  Shield,
  Users,
  Wallet,
} from "lucide-react";
import { useWallet } from "@/hooks/useWallet";
import {
  type CertificateData,
  type ContractStats,
  decodeContractError,
  shortenAddress,
} from "@/lib/web3";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  StatusBadge,
} from "@/components/ui";
import { IssuerBadge } from "@/components/IssuerBadge";
import { CertificateCard } from "@/components/CertificateCard";

export default function DashboardPage() {
  const {
    account,
    activeNetwork,
    isConnected,
    isConnecting,
    isAdmin,
    issuer,
    isAuthorizedIssuer,
    userRole,
    service,
    connect,
    refreshUserState,
  } = useWallet();

  const [stats, setStats] = useState<ContractStats | null>(null);
  const [issuedCerts, setIssuedCerts] = useState<CertificateData[]>([]);
  const [receivedCerts, setReceivedCerts] = useState<CertificateData[]>([]);
  const [recentCerts, setRecentCerts] = useState<CertificateData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [contractStats, recent] = await Promise.all([
        service.getContractStats(),
        service.getRecentCertificates(6),
      ]);
      setStats(contractStats);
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
    void loadDashboard();
  }, [loadDashboard]);

  const handleRefresh = async () => {
    await Promise.all([refreshUserState(), loadDashboard()]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Dashboard Académico Web3
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Resumen operativo en <strong>{activeNetwork.name}</strong> (Chain ID{" "}
            {activeNetwork.chainId})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            loading={loading}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </Button>
          {isAuthorizedIssuer && (
            <Link href="/certificates/issue">
              <Button variant="primary" size="sm">
                <FilePlus2 className="h-4 w-4" />
                Emitir certificado
              </Button>
            </Link>
          )}
          {isAdmin && (
            <Link href="/admin">
              <Button variant="secondary" size="sm">
                <Shield className="h-4 w-4" />
                Gobernanza Admin
              </Button>
            </Link>
          )}
        </div>
      </div>

      {!isConnected ? (
        <Alert tone="info" title="Conecta tu wallet para ver tu panel por rol">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Puedes consultar estadísticas y certificados recientes en modo
              lectura, o conectar MetaMask para gestionar emisiones y
              administración.
            </span>
            <Button
              size="sm"
              variant="primary"
              loading={isConnecting}
              onClick={() => void connect()}
            >
              <Wallet className="h-4 w-4" />
              Conectar MetaMask
            </Button>
          </div>
        </Alert>
      ) : (
        <Card>
          <CardBody className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                Cuenta conectada
              </p>
              <p className="font-mono text-sm font-semibold text-slate-900">
                {account}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {isAdmin && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
                    <Shield className="h-3.5 w-3.5" />
                    Administrador del Contrato
                  </span>
                )}
                {userRole === "issuer_pending" && (
                  <StatusBadge status="Pending" />
                )}
                {userRole === "issuer_verified" && (
                  <StatusBadge status="Active" />
                )}
                {userRole === "student" && (
                  <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700">
                    Titular / Verificador
                  </span>
                )}
              </div>
            </div>

            {issuer && <IssuerBadge issuer={issuer} showDetails />}
          </CardBody>
        </Card>
      )}

      {userRole === "issuer_pending" && (
        <Alert tone="warning" title="Institución pendiente de verificación">
          Tu institución está registrada en blockchain, pero aún requiere la
          aprobación del administrador (
          <span className="font-mono">
            {stats ? shortenAddress(stats.admin, 6) : "admin"}
          </span>
          ) mediante <code className="font-mono">verifyIssuer</code> para poder
          emitir certificados.
        </Alert>
      )}

      {userRole === "issuer_restricted" && (
        <Alert tone="error" title="Emisor suspendido o revocado">
          Tu institución no se encuentra en estado <code className="font-mono">Active</code>.
          Las emisiones y revocaciones están bloqueadas hasta que el administrador
          actualice tu estado.
        </Alert>
      )}

      {error && (
        <Alert tone="error" title="Error leyendo estado on-chain">
          {error}
        </Alert>
      )}

      {/* Tarjetas de métricas */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase text-slate-500">
                Total Emitidos (Red)
              </span>
              <Award className="h-4 w-4 text-indigo-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {stats ? stats.totalCertificatesIssued : "—"}
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase text-slate-500">
                Total Revocados (Red)
              </span>
              <Shield className="h-4 w-4 text-rose-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-rose-600">
              {stats ? stats.totalCertificatesRevoked : "—"}
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase text-slate-500">
                Emisores Registrados
              </span>
              <Users className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {stats ? stats.totalIssuers : "—"}
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase text-slate-500">
                Mis Certificados
              </span>
              <FileSearch className="h-4 w-4 text-sky-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {isConnected ? issuedCerts.length + receivedCerts.length : "—"}
            </p>
            {isConnected && (
              <p className="mt-1 text-xs text-slate-500">
                {issuedCerts.length} emitidos · {receivedCerts.length} recibidos
              </p>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Accesos rápidos */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardBody className="flex flex-col justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">
                Emitir Certificados
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Genera el JSON estructurado, calcula SHA-256 y emite individual
                o por lotes.
              </p>
            </div>
            <Link href="/certificates/issue">
              <Button
                variant={isAuthorizedIssuer ? "primary" : "outline"}
                size="sm"
                className="w-full"
              >
                Ir a emisión
              </Button>
            </Link>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex flex-col justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">
                Verificador Público
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Arrastra un JSON o consulta por ID/hash para validar vigencia y
                revocación.
              </p>
            </div>
            <Link href="/verify">
              <Button variant="outline" size="sm" className="w-full">
                Abrir verificador
              </Button>
            </Link>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex flex-col justify-between gap-3">
            <div>
              <h3 className="font-semibold text-slate-900">
                Administración de Emisores
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Verifica nuevas instituciones y gestiona estados Active,
                Suspended o Revoked.
              </p>
            </div>
            <Link href="/admin">
              <Button
                variant={isAdmin ? "secondary" : "outline"}
                size="sm"
                className="w-full"
              >
                Abrir panel admin
              </Button>
            </Link>
          </CardBody>
        </Card>
      </div>

      {/* Certificados del usuario o recientes */}
      {isConnected && issuedCerts.length > 0 && (
        <Card>
          <CardHeader
            title="Últimos certificados emitidos por tu institución"
            action={
              <Link
                href="/certificates"
                className="text-sm font-medium text-indigo-600 hover:text-indigo-800"
              >
                Ver todos
              </Link>
            }
          />
          <CardBody>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {issuedCerts.slice(0, 6).map((cert) => (
                <CertificateCard key={cert.id} certificate={cert} />
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {isConnected && receivedCerts.length > 0 && (
        <Card>
          <CardHeader
            title="Certificados recibidos por tu cuenta"
            action={
              <Link
                href="/certificates"
                className="text-sm font-medium text-indigo-600 hover:text-indigo-800"
              >
                Ver todos
              </Link>
            }
          />
          <CardBody>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {receivedCerts.slice(0, 6).map((cert) => (
                <CertificateCard key={cert.id} certificate={cert} />
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Actividad reciente en el contrato"
          description="Últimos certificados registrados en la red activa."
          action={
            <Link
              href="/certificates"
              className="text-sm font-medium text-indigo-600 hover:text-indigo-800"
            >
              Explorar catálogo
            </Link>
          }
        />
        <CardBody>
          {recentCerts.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              Aún no hay certificados emitidos en esta red.
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recentCerts.map((cert) => (
                <CertificateCard key={cert.id} certificate={cert} />
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
