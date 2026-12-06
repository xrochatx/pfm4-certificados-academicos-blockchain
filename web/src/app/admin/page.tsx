"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Ban,
  Building2,
  CheckCircle2,
  PauseCircle,
  RefreshCw,
  Shield,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useWallet } from "@/hooks/useWallet";
import {
  type IssuerData,
  IssuerStatus,
  decodeContractError,
  formatUnixTimestamp,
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

export default function AdminPage() {
  const {
    account,
    adminAddress,
    isConnected,
    isConnecting,
    isAdmin,
    signer,
    service,
    connect,
    refreshUserState,
  } = useWallet();

  const [issuers, setIssuers] = useState<IssuerData[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Operación directa por dirección
  const [manualAddress, setManualAddress] = useState("");
  const [manualStatus, setManualStatus] = useState<IssuerStatus>(
    IssuerStatus.Active,
  );

  const loadIssuers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await service.getRegisteredIssuers();
      setIssuers(list);
    } catch (err: unknown) {
      setError(decodeContractError(err));
    } finally {
      setLoading(false);
    }
  }, [service]);

  useEffect(() => {
    void loadIssuers();
  }, [loadIssuers]);

  const handleVerifyIssuer = async (issuerAddr: string) => {
    if (!signer || !isAdmin) return;
    setBusyKey(`verify-${issuerAddr}`);
    setError(null);
    setSuccessMsg(null);
    try {
      const { txHash } = await service.verifyIssuer(signer, issuerAddr);
      setSuccessMsg(
        `Emisor ${shortenAddress(issuerAddr, 6)} verificado correctamente. Tx: ${shortenAddress(txHash, 8)}`,
      );
      await Promise.all([loadIssuers(), refreshUserState()]);
    } catch (err: unknown) {
      setError(decodeContractError(err));
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateStatus = async (
    issuerAddr: string,
    newStatus: IssuerStatus,
  ) => {
    if (!signer || !isAdmin) return;
    setBusyKey(`status-${issuerAddr}-${newStatus}`);
    setError(null);
    setSuccessMsg(null);
    try {
      const { txHash } = await service.updateIssuerStatus(
        signer,
        issuerAddr,
        newStatus,
      );
      setSuccessMsg(
        `Estado de ${shortenAddress(issuerAddr, 6)} actualizado correctamente. Tx: ${shortenAddress(txHash, 8)}`,
      );
      await Promise.all([loadIssuers(), refreshUserState()]);
    } catch (err: unknown) {
      setError(decodeContractError(err));
    } finally {
      setBusyKey(null);
    }
  };

  const handleManualAction = async (action: "verify" | "status") => {
    const addr = manualAddress.trim();
    if (!isValidEvmAddress(addr)) {
      setError("Introduce una dirección EVM válida para gestionar el emisor.");
      return;
    }
    if (action === "verify") {
      await handleVerifyIssuer(addr);
    } else {
      await handleUpdateStatus(addr, manualStatus);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Shield className="h-6 w-6 text-indigo-600" />
            Panel de Administración (onlyAdmin)
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Gobernanza de instituciones emisoras: verificación oficial (
            <code className="font-mono">verifyIssuer</code>) y control de estado
            operativo (<code className="font-mono">updateIssuerStatus</code>).
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          loading={loading}
          onClick={() => void loadIssuers()}
        >
          <RefreshCw className="h-4 w-4" />
          Recargar emisores
        </Button>
      </div>

      {/* Verificación de rol admin */}
      {!isConnected ? (
        <Alert tone="warning" title="Conecta la wallet del administrador">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Solo la cuenta desplegadora o administrador actual puede verificar
              emisores o modificar sus estados.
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
      ) : !isAdmin ? (
        <Alert tone="error" title="Acceso restringido (OnlyAdmin)">
          Tu cuenta actual (
          <span className="font-mono text-xs">{account}</span>) no es el
          administrador del contrato. Administrador configurado on-chain:{" "}
          <span className="font-mono text-xs">
            {adminAddress ?? "No disponible"}
          </span>
          . Puedes consultar la lista en modo lectura, pero las transacciones
          revierten con <code className="font-mono">OnlyAdmin()</code>.
        </Alert>
      ) : (
        <Alert tone="success" title="Sesión de Administrador Activa">
          Conectado como administrador oficial (
          <span className="font-mono text-xs">{account}</span>).
        </Alert>
      )}

      {error && (
        <Alert tone="error" title="Error en operación administrativa">
          {error}
        </Alert>
      )}
      {successMsg && (
        <Alert tone="success" title="Transacción confirmada">
          {successMsg}
        </Alert>
      )}

      {/* Acción rápida por dirección */}
      <Card>
        <CardHeader
          title="Gestión directa por dirección EVM"
          description="Verifica o cambia el estado de cualquier institución registrada indicando su dirección."
        />
        <CardBody>
          <div className="grid gap-4 md:grid-cols-12 md:items-end">
            <div className="md:col-span-5">
              <FormField label="Dirección de la institución" htmlFor="manualAddr">
                <input
                  id="manualAddr"
                  type="text"
                  value={manualAddress}
                  onChange={(e) => setManualAddress(e.target.value)}
                  placeholder="0x..."
                  className={`${INPUT_CLASSNAME} font-mono`}
                />
              </FormField>
            </div>
            <div className="md:col-span-3">
              <FormField label="Nuevo estado" htmlFor="manualStatus">
                <select
                  id="manualStatus"
                  value={manualStatus}
                  onChange={(e) =>
                    setManualStatus(Number(e.target.value) as IssuerStatus)
                  }
                  className={INPUT_CLASSNAME}
                >
                  <option value={IssuerStatus.Active}>Active</option>
                  <option value={IssuerStatus.Suspended}>Suspended</option>
                  <option value={IssuerStatus.Revoked}>Revoked</option>
                </select>
              </FormField>
            </div>
            <div className="flex flex-wrap gap-2 md:col-span-4">
              <Button
                variant="primary"
                size="sm"
                disabled={!isAdmin || !manualAddress.trim()}
                loading={busyKey === `verify-${manualAddress.trim()}`}
                onClick={() => void handleManualAction("verify")}
              >
                <ShieldCheck className="h-4 w-4" />
                Verificar
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!isAdmin || !manualAddress.trim()}
                loading={
                  busyKey === `status-${manualAddress.trim()}-${manualStatus}`
                }
                onClick={() => void handleManualAction("status")}
              >
                Aplicar estado
              </Button>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Lista de emisores registrados */}
      <Card>
        <CardHeader
          title={`Instituciones Emisoras Registradas (${issuers.length})`}
          description="Sincronizadas en vivo a partir de eventos IssuerRegistered y estado actual on-chain."
        />
        <CardBody>
          {loading ? (
            <p className="py-8 text-center text-sm text-slate-500">
              Cargando emisores registrados...
            </p>
          ) : issuers.length === 0 ? (
            <div className="py-10 text-center">
              <Building2 className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                No hay instituciones registradas todavía.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Las instituciones pueden registrarse desde la página de inicio
                mediante <code className="font-mono">registerIssuer</code>.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {issuers.map((item) => (
                <div
                  key={item.issuerAddress}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <IssuerBadge issuer={item} showDetails />

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                    <div>
                      <span>
                        Registrado:{" "}
                        {formatUnixTimestamp(item.registeredDate)}
                      </span>
                      {item.metadataURI && (
                        <span className="ml-3 font-mono text-indigo-600">
                          {item.metadataURI}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!item.isVerified && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={!isAdmin}
                          loading={busyKey === `verify-${item.issuerAddress}`}
                          onClick={() =>
                            void handleVerifyIssuer(item.issuerAddress)
                          }
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Verificar Emisor
                        </Button>
                      )}

                      {item.status !== IssuerStatus.Active && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!isAdmin}
                          loading={
                            busyKey ===
                            `status-${item.issuerAddress}-${IssuerStatus.Active}`
                          }
                          onClick={() =>
                            void handleUpdateStatus(
                              item.issuerAddress,
                              IssuerStatus.Active,
                            )
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          Activar
                        </Button>
                      )}

                      {item.status !== IssuerStatus.Suspended && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!isAdmin}
                          loading={
                            busyKey ===
                            `status-${item.issuerAddress}-${IssuerStatus.Suspended}`
                          }
                          onClick={() =>
                            void handleUpdateStatus(
                              item.issuerAddress,
                              IssuerStatus.Suspended,
                            )
                          }
                        >
                          <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                          Suspender
                        </Button>
                      )}

                      {item.status !== IssuerStatus.Revoked && (
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={!isAdmin}
                          loading={
                            busyKey ===
                            `status-${item.issuerAddress}-${IssuerStatus.Revoked}`
                          }
                          onClick={() =>
                            void handleUpdateStatus(
                              item.issuerAddress,
                              IssuerStatus.Revoked,
                            )
                          }
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Revocar
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
