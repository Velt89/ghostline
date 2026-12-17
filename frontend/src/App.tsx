import { useEffect, useState } from "react";
import { CHAIN } from "./config";
import { shortAddr } from "./format";
import { useWallet, WalletProvider } from "./wallet";
import Trader from "./views/Trader";
import Keeper from "./views/Keeper";
import Observer from "./views/Observer";
import Guide from "./views/Guide";

type View = "trader" | "keeper" | "observer" | "guide";
const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: "trader", label: "Trader", icon: "◈" },
  { id: "keeper", label: "Keeper", icon: "◎" },
  { id: "observer", label: "Observer", icon: "◉" },
  { id: "guide", label: "Guide", icon: "☰" },
];

function Shell() {
  const w = useWallet();
  const [view, setView] = useState<View>(() => {
    const h = window.location.hash.replace("#", "") as View;
    return VIEWS.some((v) => v.id === h) ? h : "trader";
  });

  useEffect(() => {
    window.location.hash = view;
    window.scrollTo({ top: 0 });
  }, [view]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden>⌖</span>
          <div>
            <strong>Ghostline</strong>
            <small>The stop-loss no one can hunt · Zama FHE</small>
          </div>
        </div>
        <div className="walletbox">
          <span className={`net ${w.onRightChain ? "ok" : ""}`}>
            {w.account && !w.onRightChain ? `chain ${w.chainId ?? "?"}` : "BSC testnet"}
          </span>
          {w.account ? (
            <>
              <span className="mono addr">{shortAddr(w.account)}</span>
              <button className="btn small ghost" onClick={w.disconnect}>Disconnect</button>
            </>
          ) : (
            <button className="btn small primary" onClick={() => void w.connect()} disabled={w.connecting}>
              {w.connecting ? "Connecting…" : "Connect"}
            </button>
          )}
        </div>
      </header>

      <nav className="topnav" aria-label="Views">
        {VIEWS.map((v) => (
          <button key={v.id} className={view === v.id ? "on" : ""}
            onClick={() => setView(v.id)} aria-current={view === v.id}>
            {v.label}
          </button>
        ))}
      </nav>

      <main>
        {view === "trader" && <Trader />}
        {view === "keeper" && <Keeper />}
        {view === "observer" && <Observer />}
        {view === "guide" && <Guide />}
      </main>

      <footer>
        Testnet demo · {CHAIN.name} (chain {CHAIN.id}) · encrypted levels, public metadata · no real funds
      </footer>

      <nav className="bottomnav" aria-label="Views">
        {VIEWS.map((v) => (
          <button key={v.id} className={view === v.id ? "on" : ""}
            onClick={() => setView(v.id)} aria-current={view === v.id}>
            <span aria-hidden>{v.icon}</span>{v.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <WalletProvider>
      <Shell />
    </WalletProvider>
  );
}
