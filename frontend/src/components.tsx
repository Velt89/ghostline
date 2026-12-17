import type { ReactNode } from "react";
import { explorerTx } from "./config";
import { shortAddr } from "./format";
import { useWallet } from "./wallet";

export type TxState =
  | { phase: "idle" }
  | { phase: "working"; label: string }
  | { phase: "pending"; label: string; hash: string }
  | { phase: "done"; label: string; hash?: string }
  | { phase: "error"; label: string };

export function TxStatus({ tx }: { tx: TxState }) {
  if (tx.phase === "idle") return null;
  return (
    <div className={`tx tx-${tx.phase}`} role="status">
      {(tx.phase === "working" || tx.phase === "pending") && <span className="spinner" />}
      <span>{tx.label}</span>
      {"hash" in tx && tx.hash && (
        <a href={explorerTx(tx.hash)} target="_blank" rel="noreferrer">
          {shortAddr(tx.hash)} ↗
        </a>
      )}
    </div>
  );
}

export function Card({ title, children, sub }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      {sub && <p className="sub">{sub}</p>}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

/** Gate for views/actions that need a connected wallet on chain 97. */
export function ConnectGate({ children, action }: { children: ReactNode; action: string }) {
  const w = useWallet();
  if (!w.hasWallet)
    return <Empty>No injected wallet detected. Install MetaMask (or open in a wallet browser) to {action}. Observer and Guide work without a wallet.</Empty>;
  if (!w.account)
    return (
      <div className="gate">
        <p>Connect your wallet to {action}.</p>
        <button className="btn primary" onClick={() => void w.connect()} disabled={w.connecting}>
          {w.connecting ? "Connecting…" : "Connect wallet"}
        </button>
        {w.error && <p className="err">{w.error}</p>}
      </div>
    );
  if (!w.onRightChain)
    return (
      <div className="gate">
        <p>Wrong network (chain {w.chainId ?? "?"}). Ghostline runs on BSC testnet (97).</p>
        <button className="btn primary" onClick={() => void w.switchChain()}>Switch to BSC testnet</button>
        {w.error && <p className="err">{w.error}</p>}
      </div>
    );
  return <>{children}</>;
}
