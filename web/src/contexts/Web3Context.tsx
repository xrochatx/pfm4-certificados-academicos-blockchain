"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { BrowserProvider, type Signer } from "ethers";
import {
  DEFAULT_CHAIN_ID,
  getNetworkConfig,
  isSupportedChain,
  type NetworkConfig,
} from "@/contracts/config";
import {
  AcademicCertificationService,
  type IssuerData,
  IssuerStatus,
  decodeContractError,
} from "@/lib/web3";

interface EthereumProvider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (
    event: string,
    handler: (...args: unknown[]) => void,
  ) => void;
}

declare global {
  interface Window {
    ethereum?: EthereumProvider;
  }
}

export type UserRole =
  | "guest"
  | "admin"
  | "issuer_verified"
  | "issuer_pending"
  | "issuer_restricted"
  | "student";

export interface Web3ContextValue {
  account: string | null;
  chainId: number | null;
  activeNetwork: NetworkConfig;
  isSupportedNetwork: boolean;
  isConnected: boolean;
  isConnecting: boolean;
  hasMetaMask: boolean;
  provider: BrowserProvider | null;
  signer: Signer | null;
  service: AcademicCertificationService;
  adminAddress: string | null;
  isAdmin: boolean;
  issuer: IssuerData | null;
  isAuthorizedIssuer: boolean;
  userRole: UserRole;
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  switchNetwork: (targetChainId: number) => Promise<void>;
  refreshUserState: () => Promise<void>;
}

const STORAGE_KEY = "pfm4_wallet_connected";

const Web3Context = createContext<Web3ContextValue | undefined>(undefined);

function getWindowEthereum(): EthereumProvider | undefined {
  if (typeof window === "undefined") return undefined;
  return window.ethereum;
}

export function Web3Provider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [provider, setProvider] = useState<BrowserProvider | null>(null);
  const [signer, setSigner] = useState<Signer | null>(null);
  const [hasMetaMask, setHasMetaMask] = useState<boolean>(false);
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [adminAddress, setAdminAddress] = useState<string | null>(null);
  const [issuer, setIssuer] = useState<IssuerData | null>(null);
  const [isAuthorizedIssuer, setIsAuthorizedIssuer] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveChainId = isSupportedChain(chainId)
    ? (chainId as number)
    : DEFAULT_CHAIN_ID;

  const activeNetwork = useMemo(
    () => getNetworkConfig(effectiveChainId),
    [effectiveChainId],
  );

  const isSupportedNetwork =
    chainId === null ? true : isSupportedChain(chainId);

  const service = useMemo(() => {
    if (provider && isSupportedChain(chainId)) {
      return new AcademicCertificationService(provider, chainId);
    }
    return new AcademicCertificationService(null, DEFAULT_CHAIN_ID);
  }, [provider, chainId]);

  const loadRoleAndContractMeta = useCallback(
    async (
      currentAccount: string | null,
      currentProvider: BrowserProvider | null,
      currentChainId: number | null,
    ) => {
      if (!currentAccount || !currentProvider || !isSupportedChain(currentChainId)) {
        setIssuer(null);
        setIsAuthorizedIssuer(false);
        setAdminAddress(null);
        return;
      }

      try {
        const svc = new AcademicCertificationService(
          currentProvider,
          currentChainId,
        );
        const [admin, issuerInfo, authorized] = await Promise.all([
          svc.getAdmin().catch(() => null),
          svc.getIssuer(currentAccount),
          svc.isAuthorizedIssuer(currentAccount).catch(() => false),
        ]);
        setAdminAddress(admin);
        setIssuer(issuerInfo);
        setIsAuthorizedIssuer(authorized);
      } catch {
        // Contrato no desplegado o nodo detenido en la red actual
        setAdminAddress(null);
        setIssuer(null);
        setIsAuthorizedIssuer(false);
      }
    },
    [],
  );

  const hydrateWalletSession = useCallback(
    async (ethereum: EthereumProvider, accounts: string[]) => {
      if (!accounts || accounts.length === 0) {
        setAccount(null);
        setProvider(null);
        setSigner(null);
        setIssuer(null);
        setIsAuthorizedIssuer(false);
        setAdminAddress(null);
        return;
      }

      const browserProvider = new BrowserProvider(ethereum);
      const network = await browserProvider.getNetwork();
      const numericChainId = Number(network.chainId);
      const activeSigner = await browserProvider.getSigner();
      const checksumAccount = await activeSigner.getAddress();

      setProvider(browserProvider);
      setSigner(activeSigner);
      setAccount(checksumAccount);
      setChainId(numericChainId);
      setError(null);

      await loadRoleAndContractMeta(
        checksumAccount,
        browserProvider,
        numericChainId,
      );
    },
    [loadRoleAndContractMeta],
  );

  const connect = useCallback(async () => {
    const ethereum = getWindowEthereum();
    if (!ethereum) {
      setError(
        "No se detectó MetaMask. Instala la extensión para interactuar con la blockchain.",
      );
      return;
    }

    setIsConnecting(true);
    setError(null);
    try {
      const accounts = (await ethereum.request({
        method: "eth_requestAccounts",
      })) as string[];

      await hydrateWalletSession(ethereum, accounts);

      if (typeof window !== "undefined") {
        window.localStorage.setItem(STORAGE_KEY, "true");
      }
    } catch (err: unknown) {
      setError(decodeContractError(err));
    } finally {
      setIsConnecting(false);
    }
  }, [hydrateWalletSession]);

  const disconnect = useCallback(() => {
    setAccount(null);
    setChainId(null);
    setProvider(null);
    setSigner(null);
    setIssuer(null);
    setIsAuthorizedIssuer(false);
    setAdminAddress(null);
    setError(null);

    if (typeof window !== "undefined") {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  const switchNetwork = useCallback(async (targetChainId: number) => {
    const ethereum = getWindowEthereum();
    if (!ethereum) {
      setError("MetaMask no está disponible para cambiar de red.");
      return;
    }

    const target = getNetworkConfig(targetChainId);
    setError(null);
    try {
      await ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: target.chainIdHex }],
      });
    } catch (switchError: unknown) {
      const err = switchError as { code?: number };
      if (err?.code === 4902) {
        try {
          await ethereum.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: target.chainIdHex,
                chainName: target.name,
                rpcUrls: [target.rpcUrl],
                nativeCurrency: target.nativeCurrency,
                blockExplorerUrls: target.blockExplorerUrl
                  ? [target.blockExplorerUrl]
                  : undefined,
              },
            ],
          });
        } catch (addErr: unknown) {
          setError(decodeContractError(addErr));
        }
      } else {
        setError(decodeContractError(switchError));
      }
    }
  }, []);

  const refreshUserState = useCallback(async () => {
    await loadRoleAndContractMeta(account, provider, chainId);
  }, [account, provider, chainId, loadRoleAndContractMeta]);

  // Rehidratación inicial desde localStorage y suscripción a eventos de MetaMask
  useEffect(() => {
    const ethereum = getWindowEthereum();
    setHasMetaMask(Boolean(ethereum));
    if (!ethereum) return;

    let cancelled = false;

    const tryAutoReconnect = async () => {
      if (typeof window === "undefined") return;
      const shouldReconnect = window.localStorage.getItem(STORAGE_KEY) === "true";
      if (!shouldReconnect) return;

      try {
        const accounts = (await ethereum.request({
          method: "eth_accounts",
        })) as string[];
        if (!cancelled && accounts.length > 0) {
          await hydrateWalletSession(ethereum, accounts);
        } else if (!cancelled) {
          window.localStorage.removeItem(STORAGE_KEY);
        }
      } catch {
        // Silencioso en auto-reconexión
      }
    };

    void tryAutoReconnect();

    const handleAccountsChanged = (accountsRaw: unknown) => {
      const accounts = Array.isArray(accountsRaw)
        ? (accountsRaw as string[])
        : [];
      if (accounts.length === 0) {
        disconnect();
      } else {
        void hydrateWalletSession(ethereum, accounts);
      }
    };

    const handleChainChanged = () => {
      void (async () => {
        try {
          const accounts = (await ethereum.request({
            method: "eth_accounts",
          })) as string[];
          if (accounts.length > 0) {
            await hydrateWalletSession(ethereum, accounts);
          }
        } catch {
          // Ignorar error transitorio
        }
      })();
    };

    ethereum.on?.("accountsChanged", handleAccountsChanged);
    ethereum.on?.("chainChanged", handleChainChanged);

    return () => {
      cancelled = true;
      ethereum.removeListener?.("accountsChanged", handleAccountsChanged);
      ethereum.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [disconnect, hydrateWalletSession]);

  const isAdmin = useMemo(() => {
    if (!account || !adminAddress) return false;
    return account.toLowerCase() === adminAddress.toLowerCase();
  }, [account, adminAddress]);

  const userRole: UserRole = useMemo(() => {
    if (!account) return "guest";
    if (isAdmin) return "admin";
    if (issuer) {
      if (issuer.isVerified && issuer.status === IssuerStatus.Active) {
        return "issuer_verified";
      }
      if (!issuer.isVerified) {
        return "issuer_pending";
      }
      return "issuer_restricted";
    }
    return "student";
  }, [account, isAdmin, issuer]);

  const value = useMemo<Web3ContextValue>(
    () => ({
      account,
      chainId,
      activeNetwork,
      isSupportedNetwork,
      isConnected: Boolean(account),
      isConnecting,
      hasMetaMask,
      provider,
      signer,
      service,
      adminAddress,
      isAdmin,
      issuer,
      isAuthorizedIssuer,
      userRole,
      error,
      connect,
      disconnect,
      switchNetwork,
      refreshUserState,
    }),
    [
      account,
      chainId,
      activeNetwork,
      isSupportedNetwork,
      isConnecting,
      hasMetaMask,
      provider,
      signer,
      service,
      adminAddress,
      isAdmin,
      issuer,
      isAuthorizedIssuer,
      userRole,
      error,
      connect,
      disconnect,
      switchNetwork,
      refreshUserState,
    ],
  );

  return <Web3Context.Provider value={value}>{children}</Web3Context.Provider>;
}

export function useWeb3Context(): Web3ContextValue {
  const ctx = useContext(Web3Context);
  if (!ctx) {
    throw new Error("useWeb3Context debe utilizarse dentro de <Web3Provider>.");
  }
  return ctx;
}
