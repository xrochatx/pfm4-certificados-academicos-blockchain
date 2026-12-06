"use client";

import { useWeb3Context, type Web3ContextValue } from "@/contexts/Web3Context";

/**
 * Hook principal para acceder al estado de la wallet MetaMask, red activa,
 * rol on-chain del usuario y servicio tipado de `AcademicCertification`.
 */
export function useWallet(): Web3ContextValue {
  return useWeb3Context();
}
