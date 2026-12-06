import type { Metadata } from "next";
import React from "react";
import "./globals.css";
import { Web3Provider } from "@/contexts/Web3Context";
import { Header } from "@/components/Header";

export const metadata: Metadata = {
  title: "CertiChain — Certificación Académica Digital en Blockchain (PFM 4)",
  description:
    "Plataforma Web3 para emisión, verificación SHA-256 y revocación auditable de certificados académicos sobre Ethereum y redes EVM.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
        <Web3Provider>
          <Header />
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
            {children}
          </main>
          <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
            PFM 4 · Certificación Académica Digital en Blockchain (Solidity
            ^0.8.24 · Foundry · Next.js · ethers v6)
          </footer>
        </Web3Provider>
      </body>
    </html>
  );
}
