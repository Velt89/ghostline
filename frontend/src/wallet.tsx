import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
  type ReactNode,
} from "react";
import type { Address, WalletClient } from "viem";
import {
  currentChainId, ensureChain97, hasInjectedWallet, requestAccount,
  walletClientFor,
} from "./chain";
import { CHAIN } from "./config";
import { errMsg } from "./format";

interface WalletState {
  account: Address | null;
  chainId: number | null;
  wallet: WalletClient | null;
  connecting: boolean;
  error: string | null;
  hasWallet: boolean;
  onRightChain: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  switchChain: () => Promise<void>;
}

const Ctx = createContext<WalletState | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!hasInjectedWallet()) return;
    try {
      const [id, accounts] = await Promise.all([
        currentChainId(),
        window.ethereum!.request({ method: "eth_accounts" }) as Promise<string[]>,
      ]);
      setChainId(id);
      setAccount((accounts?.[0] as Address) ?? null);
    } catch { /* wallet locked etc. — stay disconnected */ }
  }, []);

  useEffect(() => {
    void refresh();
    if (!window.ethereum?.on) return;
    const onAccounts = () => void refresh();
    const onChain = () => void refresh();
    window.ethereum.on("accountsChanged", onAccounts as never);
    window.ethereum.on("chainChanged", onChain as never);
    return () => {
      window.ethereum?.removeListener?.("accountsChanged", onAccounts as never);
      window.ethereum?.removeListener?.("chainChanged", onChain as never);
    };
  }, [refresh]);

  const connect = useCallback(async () => {
    setConnecting(true); setError(null);
    try {
      const addr = await requestAccount();
      await ensureChain97();
      setAccount(addr);
      setChainId(await currentChainId());
    } catch (e) { setError(errMsg(e)); }
    finally { setConnecting(false); }
  }, []);

  const switchChain = useCallback(async () => {
    setError(null);
    try { await ensureChain97(); setChainId(await currentChainId()); }
    catch (e) { setError(errMsg(e)); }
  }, []);

  const disconnect = useCallback(() => { setAccount(null); setError(null); }, []);

  const value = useMemo<WalletState>(() => ({
    account, chainId, connecting, error,
    hasWallet: hasInjectedWallet(),
    onRightChain: chainId === CHAIN.id,
    wallet: account ? walletClientFor(account) : null,
    connect, disconnect, switchChain,
  }), [account, chainId, connecting, error, connect, disconnect, switchChain]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet(): WalletState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useWallet outside WalletProvider");
  return v;
}
