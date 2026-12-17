import { useCallback, useEffect, useState } from "react";
import { publicClient } from "../chain";
import { ORACLE_SIGNER_ADDRESS, TRIGGER_ADDRESS } from "../config";
import { ghostlineAbi } from "../abi";
import { Card, ConnectGate, Empty, TxStatus, type TxState } from "../components";
import { errMsg, formatPrice, parsePrice, shortAddr } from "../format";
import { demoOracleAddress, demoOracleConfigured, signDemoPrice } from "../oracle";
import { fetchAllOrders, type OrderMeta } from "../orders";
import { useWallet } from "../wallet";

/* eslint-disable @typescript-eslint/no-explicit-any */

export default function Keeper() {
  const w = useWallet();
  const [orders, setOrders] = useState<OrderMeta[] | null>(null);
  const [selected, setSelected] = useState<string>("");
  const [price, setPrice] = useState("");
  const [mode, setMode] = useState<"demo" | "relay">("demo");
  const [relay, setRelay] = useState("");
  const [tx, setTx] = useState<TxState>({ phase: "idle" });
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoadErr(null);
    try {
      const all = await fetchAllOrders();
      setOrders(all);
      setSelected((s) => s || (all[0] ? all[0].id.toString() : ""));
    } catch (e) { setLoadErr(errMsg(e)); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  const order = orders?.find((o) => o.id.toString() === selected);

  async function submitCheck(orderId: bigint, priceUnits: bigint, ts: bigint, sig: string) {
    setTx({ phase: "working", label: `Submitting check for order #${orderId} at $${formatPrice(priceUnits)}…` });
    const hash = await (w.wallet as any).writeContract({
      address: TRIGGER_ADDRESS,
      abi: ghostlineAbi, functionName: "check",
      args: [orderId, priceUnits, ts, sig],
    });
    setTx({ phase: "pending", label: "Check submitted — the contract compares in FHE; you learn nothing from the result", hash });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("Check reverted (bad signature, stale price, or expired order?).");
    setTx({ phase: "done", label: "Check confirmed. Fire or no-fire, the transaction looks identical.", hash });
    await refresh();
  }

  async function demoCheck() {
    if (!order) return;
    try {
      const priceUnits = parsePrice(price);
      const ts = BigInt(Math.floor(Date.now() / 1000));
      setTx({ phase: "working", label: "Signing price with the testnet demo oracle…" });
      const sig = await signDemoPrice(priceUnits, ts);
      await submitCheck(order.id, priceUnits, ts, sig);
    } catch (e) { setTx({ phase: "error", label: `Check failed: ${errMsg(e)}` }); }
  }

  async function relayCheck() {
    try {
      const p = JSON.parse(relay) as { orderId: string; price: string; timestamp: string; signature: string };
      if (!p.orderId || !p.price || !p.timestamp || !p.signature)
        throw new Error('Expected JSON: {"orderId":"1","price":"95","timestamp":"…","signature":"0x…"} (price in whole dollars).');
      await submitCheck(BigInt(p.orderId), BigInt(p.price), BigInt(p.timestamp), p.signature);
    } catch (e) { setTx({ phase: "error", label: `Relay failed: ${errMsg(e)}` }); }
  }

  return (
    <div className="view">
      <Card title="Keeper check"
        sub="The keeper is the checker: submit the current public price, and Ghostline compares it against the sealed exit level inside the locked box. You never see the level, the amount, or even whether it fired — that silence protects the trader.">
        {loadErr && <p className="err">{loadErr}</p>}
        {orders === null && !loadErr && <Empty>Loading orders from chain…</Empty>}
        {orders?.length === 0 && <Empty>No orders on-chain yet. Create one in the Trader view first.</Empty>}
        {orders && orders.length > 0 && (
          <>
            <label className="field">
              <span>Order</span>
              <select value={selected} onChange={(e) => setSelected(e.target.value)}>
                {orders.map((o) => (
                  <option key={o.id.toString()} value={o.id.toString()}>
                    #{o.id.toString()} · owner {shortAddr(o.owner)} · {o.checkCount.toString()} checks
                    {o.checkCount > 0n ? ` · last $${formatPrice(o.lastPublicPrice)}` : ""}
                  </option>
                ))}
              </select>
            </label>
            {order && (
              <dl className="meta">
                <div><dt>Last public price</dt><dd>{order.checkCount > 0n ? `$${formatPrice(order.lastPublicPrice)}` : "never checked"}</dd></div>
                <div><dt>Checks</dt><dd>{order.checkCount.toString()}</dd></div>
                <div><dt>Trigger / size / fired?</dt><dd>🔒 encrypted — not visible to keepers</dd></div>
              </dl>
            )}
            <div className="seg" role="tablist" aria-label="Price source">
              <button className={mode === "demo" ? "on" : ""} onClick={() => setMode("demo")}>Demo oracle</button>
              <button className={mode === "relay" ? "on" : ""} onClick={() => setMode("relay")}>Relay signed payload</button>
            </div>
            {mode === "demo" ? (
              <>
                <label className="field">
                  <span>Oracle price (USD, whole dollars)</span>
                  <input inputMode="decimal" placeholder="e.g. 90" value={price}
                    onChange={(e) => setPrice(e.target.value)} />
                  <small>
                    Signed in-browser by the testnet mock oracle
                    {demoOracleConfigured()
                      ? <> (<span className="mono">{shortAddr(demoOracleAddress())}</span>)</>
                      : <> — <strong>not configured yet</strong> in config.ts; use relay mode</>}.
                    Contract trusts <span className="mono">{shortAddr(ORACLE_SIGNER_ADDRESS)}</span>.
                    Try prices above and below a trigger: the check tx is identical either way.
                  </small>
                </label>
                <ConnectGate action="submit a keeper check">
                  <button className="btn primary block" onClick={() => void demoCheck()}
                    disabled={!order || tx.phase === "working" || tx.phase === "pending"}>
                    Sign &amp; submit check
                  </button>
                </ConnectGate>
              </>
            ) : (
              <>
                <label className="field">
                  <span>Signed payload (JSON)</span>
                  <textarea rows={4} value={relay} onChange={(e) => setRelay(e.target.value)}
                    placeholder='{"orderId":"1","price":"95","timestamp":"1735689600","signature":"0x…"}' />
                  <small>Relay a price signed elsewhere by the oracle key. Price is a plain uint64 in whole dollars; timestamp must be fresh (≤300s old) and after the order's last check.</small>
                </label>
                <ConnectGate action="relay a keeper check">
                  <button className="btn primary block" onClick={() => void relayCheck()}
                    disabled={tx.phase === "working" || tx.phase === "pending"}>
                    Relay check
                  </button>
                </ConnectGate>
              </>
            )}
            <TxStatus tx={tx} />
          </>
        )}
        <button className="btn ghost" onClick={() => void refresh()}>Refresh orders</button>
      </Card>
      <Card title="Why keepers can't front-run this">
        <ul className="bullets">
          <li>The trigger comparison is an FHE operation on ciphertext — there is no plaintext to leak or snipe.</li>
          <li>Every check runs the same confidential transfer (encrypted 0 or encrypted size), so fire and no-fire checks are indistinguishable.</li>
          <li>Payout goes only to the order owner, in encrypted form. A malicious keeper can at most submit a price the oracle actually signed.</li>
        </ul>
      </Card>
    </div>
  );
}
