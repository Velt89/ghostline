import type { ReactNode } from "react";
import { explorerTx, TBNB_FAUCETS } from "./config";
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

/** tBNB = gas. Distinct from the in-app USDCMock mint (test trading funds). */
export function FaucetLinks() {
  const [primary, ...alts] = TBNB_FAUCETS;
  return (
    <>
      <div className="row">
        <a className="btn primary" href={primary.url} target="_blank" rel="noopener noreferrer">
          Get tBNB — {primary.label}
        </a>
      </div>
      <p className="hint">
        Alternatives:{" "}
        {alts.map((f, i) => (
          <span key={f.url}>
            {i > 0 && " · "}
            <a href={f.url} target="_blank" rel="noopener noreferrer">{f.label}</a>
          </span>
        ))}
      </p>
      <p className="hint">
        A faucet is a free tap for fake money. The official one gives
        0.3 tBNB per day, but only to wallets holding at least 0.002 real
        BNB — if it refuses you, try the alternatives above. tBNB only pays
        the small action fees ("gas"); your pretend trading money comes
        from the test-USDC tap in the next step. You should see the tBNB
        arrive in your wallet within a minute.
      </p>
    </>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

/** Gate for views/actions that need a connected wallet on chain 97. */
export function ConnectGate({ children, action }: { children: ReactNode; action: string }) {
  const w = useWallet();
  if (!w.hasWallet)
    return <Empty>No wallet app found. Install MetaMask (or open this page inside a wallet app) to {action}. The Observer and Guide tabs work without a wallet.</Empty>;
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
        <p>Your wallet is on the wrong network. Ghostline uses the BSC practice network (testnet).</p>
        <button className="btn primary" onClick={() => void w.switchChain()}>Switch to the practice network</button>
        {w.error && <p className="err">{w.error}</p>}
      </div>
    );
  return <>{children}</>;
}
