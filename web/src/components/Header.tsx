"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  GraduationCap,
  LogOut,
  Shield,
  Wallet,
} from "lucide-react";
import { useWallet } from "@/hooks/useWallet";
import { ANVIL_CHAIN_ID, SUPPORTED_CHAIN_LIST } from "@/contracts/config";
import { shortenAddress } from "@/lib/web3";
import { Button } from "@/components/ui";

const NAV_ITEMS = [
  { href: "/", label: "Inicio" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/certificates", label: "Certificados" },
  { href: "/certificates/issue", label: "Emitir" },
  { href: "/verify", label: "Verificar" },
  { href: "/admin", label: "Admin" },
];

const ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  issuer_verified: "Emisor Verificado",
  issuer_pending: "Emisor Pendiente",
  issuer_restricted: "Emisor Restringido",
  student: "Estudiante / Usuario",
};

export function Header() {
  const pathname = usePathname();
  const {
    account,
    chainId,
    activeNetwork,
    isSupportedNetwork,
    isConnected,
    isConnecting,
    userRole,
    connect,
    disconnect,
    switchNetwork,
  } = useWallet();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <GraduationCap className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="block text-sm font-bold text-slate-900">
                CertiChain
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                PFM 4 · Web3 Académico
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href ||
                    (item.href !== "/certificates" &&
                      pathname.startsWith(`${item.href}/`));

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-indigo-50 text-indigo-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          {isConnected && !isSupportedNetwork ? (
            <Button
              size="sm"
              variant="danger"
              onClick={() => void switchNetwork(ANVIL_CHAIN_ID)}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Red no soportada ({chainId}) · Cambiar a Anvil
            </Button>
          ) : (
            <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 sm:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>{activeNetwork.shortName}</span>
              <span className="text-slate-400">({activeNetwork.chainId})</span>
            </div>
          )}

          {isConnected && account ? (
            <div className="flex items-center gap-2">
              <div className="hidden flex-col items-end leading-tight lg:flex">
                <span className="font-mono text-xs font-semibold text-slate-900">
                  {shortenAddress(account, 4)}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-indigo-600">
                  <Shield className="h-3 w-3" />
                  {ROLE_LABELS[userRole] ?? "Conectado"}
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={disconnect}
                title="Desconectar wallet"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="primary"
              loading={isConnecting}
              onClick={() => void connect()}
            >
              <Wallet className="h-4 w-4" />
              Conectar MetaMask
            </Button>
          )}
        </div>
      </div>

      {/* Navegación móvil compacta */}
      <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 px-4 py-2 md:hidden">
        {NAV_ITEMS.map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium ${
                active
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
        {isConnected && (
          <select
            aria-label="Cambiar red EVM"
            value={activeNetwork.chainId}
            onChange={(e) => void switchNetwork(Number(e.target.value))}
            className="ml-auto rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
          >
            {SUPPORTED_CHAIN_LIST.map((net) => (
              <option key={net.chainId} value={net.chainId}>
                {net.shortName}
              </option>
            ))}
          </select>
        )}
      </div>
    </header>
  );
}
