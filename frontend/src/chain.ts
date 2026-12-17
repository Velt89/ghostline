import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  type Address,
  type PublicClient,
  type WalletClient,
} from "viem";
import { CHAIN } from "./config";

export const bscTestnet = {
  id: CHAIN.id,
  name: CHAIN.name,
  nativeCurrency: CHAIN.nativeCurrency,
  rpcUrls: { default: { http: [CHAIN.rpcUrl] } },
  blockExplorers: { default: { name: "BscScan", url: CHAIN.explorerUrl } },
  testnet: true,
} as const;

export const publicClient: PublicClient = createPublicClient({
  chain: bscTestnet,
  transport: http(CHAIN.rpcUrl),
});

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown }) => Promise<unknown>;
      on?: (event: string, handler: (...args: never[]) => void) => void;
      removeListener?: (event: string, handler: (...args: never[]) => void) => void;
    };
  }
}

export const hasInjectedWallet = () =>
  typeof window !== "undefined" && !!window.ethereum;

export function walletClientFor(account: Address): WalletClient {
  if (!window.ethereum) throw new Error("No injected wallet found. Install MetaMask or open in a wallet browser.");
  return createWalletClient({
    account,
    chain: bscTestnet,
    transport: custom(window.ethereum),
  });
}

/** Switch to BSC testnet, adding the chain first if the wallet lacks it. */
export async function ensureChain97(): Promise<void> {
  if (!window.ethereum) throw new Error("No injected wallet found.");
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0x61" }], // 97
    });
  } catch (e: unknown) {
    const code = (e as { code?: number })?.code;
    if (code !== 4902) throw e;
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: "0x61",
          chainName: CHAIN.name,
          nativeCurrency: CHAIN.nativeCurrency,
          rpcUrls: [CHAIN.rpcUrl],
          blockExplorerUrls: [CHAIN.explorerUrl],
        },
      ],
    });
  }
}

export async function requestAccount(): Promise<Address> {
  if (!window.ethereum) throw new Error("No injected wallet found. Install MetaMask or open in a wallet browser.");
  const accounts = (await window.ethereum.request({
    method: "eth_requestAccounts",
  })) as string[];
  if (!accounts?.length) throw new Error("Wallet returned no account.");
  return accounts[0] as Address;
}

export async function currentChainId(): Promise<number | null> {
  if (!window.ethereum) return null;
  const id = (await window.ethereum.request({ method: "eth_chainId" })) as string;
  return parseInt(id, 16);
}
