import academicCertificationAbi from "./AcademicCertification.abi.json";

export interface NetworkConfig {
  chainId: number;
  chainIdHex: string;
  name: string;
  shortName: string;
  rpcUrl: string;
  contractAddress: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  blockExplorerUrl?: string;
}

export const ANVIL_CHAIN_ID = 31337;
export const SEPOLIA_CHAIN_ID = 11155111;
export const POLYGON_AMOY_CHAIN_ID = 80002;

const globalContractOverride = (
  process.env.NEXT_PUBLIC_CONTRACT_ADDRESS ?? ""
).trim();

export const SUPPORTED_NETWORKS: Record<number, NetworkConfig> = {
  [ANVIL_CHAIN_ID]: {
    chainId: ANVIL_CHAIN_ID,
    chainIdHex: "0x7a69",
    name: "Anvil Local (Foundry)",
    shortName: "Anvil",
    rpcUrl:
      process.env.NEXT_PUBLIC_ANVIL_RPC_URL?.trim() || "http://127.0.0.1:8545",
    contractAddress:
      process.env.NEXT_PUBLIC_ANVIL_CONTRACT_ADDRESS?.trim() ||
      globalContractOverride ||
      "0x5FbDB2315678afecb367f032d93F642f64180aa3",
    nativeCurrency: {
      name: "Ether",
      symbol: "ETH",
      decimals: 18,
    },
  },
  [SEPOLIA_CHAIN_ID]: {
    chainId: SEPOLIA_CHAIN_ID,
    chainIdHex: "0xaa36a7",
    name: "Ethereum Sepolia",
    shortName: "Sepolia",
    rpcUrl:
      process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL?.trim() ||
      "https://rpc.sepolia.org",
    contractAddress:
      process.env.NEXT_PUBLIC_SEPOLIA_CONTRACT_ADDRESS?.trim() ||
      globalContractOverride,
    nativeCurrency: {
      name: "Sepolia Ether",
      symbol: "ETH",
      decimals: 18,
    },
    blockExplorerUrl: "https://sepolia.etherscan.io",
  },
  [POLYGON_AMOY_CHAIN_ID]: {
    chainId: POLYGON_AMOY_CHAIN_ID,
    chainIdHex: "0x13882",
    name: "Polygon Amoy",
    shortName: "Amoy",
    rpcUrl:
      process.env.NEXT_PUBLIC_POLYGON_AMOY_RPC_URL?.trim() ||
      "https://rpc-amoy.polygon.technology",
    contractAddress:
      process.env.NEXT_PUBLIC_POLYGON_AMOY_CONTRACT_ADDRESS?.trim() ||
      globalContractOverride,
    nativeCurrency: {
      name: "POL",
      symbol: "POL",
      decimals: 18,
    },
    blockExplorerUrl: "https://amoy.polygonscan.com",
  },
};

export const DEFAULT_CHAIN_ID: number = (() => {
  const parsed = Number(process.env.NEXT_PUBLIC_DEFAULT_CHAIN_ID);
  if (Number.isInteger(parsed) && parsed in SUPPORTED_NETWORKS) {
    return parsed;
  }
  return ANVIL_CHAIN_ID;
})();

export const SUPPORTED_CHAIN_LIST: NetworkConfig[] = Object.values(
  SUPPORTED_NETWORKS,
);

export const ACADEMIC_CERTIFICATION_ABI = academicCertificationAbi;

export function isSupportedChain(chainId: number | null | undefined): boolean {
  return typeof chainId === "number" && chainId in SUPPORTED_NETWORKS;
}

export function getNetworkConfig(
  chainId?: number | null,
): NetworkConfig {
  if (typeof chainId === "number" && chainId in SUPPORTED_NETWORKS) {
    return SUPPORTED_NETWORKS[chainId];
  }
  return SUPPORTED_NETWORKS[DEFAULT_CHAIN_ID];
}

export function getContractAddress(chainId?: number | null): string {
  return getNetworkConfig(chainId).contractAddress;
}
