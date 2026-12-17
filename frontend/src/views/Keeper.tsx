import { useCallback, useEffect, useState } from "react";
import { publicClient } from "../chain";
import { TRIGGER_ADDRESS } from "../config";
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
    setTx({ phase: "working", label: `Testing order #${orderId} against $${formatPrice(priceUnits)}…` });
    const hash = await (w.wallet as any).writeContract({
      address: TRIGGER_ADDRESS,
      abi: ghostlineAbi, functionName: "check",
      args: [orderId, priceUnits, ts, sig],
    });
    setTx({ phase: "pending", label: "Price submitted — Ghostline compares it inside the locked box; you learn nothing from the result", hash });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error("The check was refused — the price proof may be old, or the order expired.");
    setTx({ phase: "done", label: "Check confirmed. Whether it fired or not, this looks exactly the same from outside.", hash });
    await refresh();
  }

  async function demoCheck() {
    if (!order) return;
    try {
      const priceUnits = parsePrice(price);
      const ts = BigInt(Math.floor(Date.now() / 1000));
      setTx({ phase: "working", label: "Preparing the demo price…" });
      const sig = await signDemoPrice(priceUnits, ts);
      await submitCheck(order.id, priceUnits, ts, sig);
    } catch (e) { setTx({ phase: "error", label: `Check failed: ${errMsg(e)}` }); }
  }

  async function relayCheck() {
    try {
      const p = JSON.parse(relay) as { orderId: string; price: string; timestamp: string; signature: string };
      if (!p.orderId || !p.price || !p.timestamp || !p.signature)
        throw new Error('That pasted text is not in the expected format. This is an advanced option — most people should use \'Demo price\' instead.');
      await submitCheck(BigInt(p.orderId), BigInt(p.price), BigInt(p.timestamp), p.signature);
    } catch (e) { setTx({ phase: "error", label: `Could not submit that price: ${errMsg(e)}` }); }
  }

  return (
    <div className="view">
      <Card title="Checker (Keeper) — test a price"
        sub="The keeper is the checker: submit the current public price, and Ghostline compares it against the sealed exit level inside the locked box. You never see the level, the amount, or even whether it fired — that silence protects the trader.">
        {loadErr && <p className="err">{loadErr}</p>}
        {orders === null && !loadErr && <Empty>Loading orders…</Empty>}
        {orders?.length === 0 && <Empty>No orders yet. Create one in the Trader tab first.</Empty>}
        {orders && orders.length > 0 && (
          <>
            <label className="field">
              <span>Which order to test?</span>
              <select value={selected} onChange={(e) => setSelected(e.target.value)}>
                {orders.map((o) => (
                  <option key={o.id.toString()} value={o.id.toString()}>
                    #{o.id.toString()} · owner {shortAddr(o.owner)} · {o.checkCount.toString()} price checks
                    {o.checkCount > 0n ? ` · last $${formatPrice(o.lastPublicPrice)}` : ""}
                  </option>
                ))}
              </select>
            </label>
            {order && (
              <dl className="meta">
                <div><dt>Last checked price</dt><dd>{order.checkCount > 0n ? `$${formatPrice(order.lastPublicPrice)}` : "never checked"}</dd></div>
                <div><dt>Price checks so far</dt><dd>{order.checkCount.toString()}</dd></div>
                <div><dt>Exit price / amount / fired?</dt><dd>🔒 sealed — the checker cannot see any of it</dd></div>
              </dl>
            )}
            <div className="seg" role="tablist" aria-label="Price source">
              <button className={mode === "demo" ? "on" : ""} onClick={() => setMode("demo")}>Demo price</button>
              <button className={mode === "relay" ? "on" : ""} onClick={() => setMode("relay")}>Paste a signed price (advanced)</button>
            </div>
            {mode === "demo" ? (
              <>
                <label className="field">
                  <span>Price to test (whole dollars)</span>
                  <input inputMode="decimal" placeholder="e.g. 90" value={price}
                    onChange={(e) => setPrice(e.target.value)} />
                  <small>
                    Prepared in your browser with the demo price key
                    {demoOracleConfigured()
                      ? <> (<span className="mono">{shortAddr(demoOracleAddress())}</span>)</>
                      : <> — <strong>not set up yet</strong>; use the advanced option</>}.
                    Try a price above the exit level, then one at it: both checks look identical from outside.
                  </small>
                </label>
                <ConnectGate action="test a price">
                  <button className="btn primary block" onClick={() => void demoCheck()}
                    disabled={!order || tx.phase === "working" || tx.phase === "pending"}>
                    Test this price
                  </button>
                </ConnectGate>
              </>
            ) : (
              <>
                <label className="field">
                  <span>Pasted signed price (advanced)</span>
                  <textarea rows={4} value={relay} onChange={(e) => setRelay(e.target.value)}
                    placeholder='{"orderId":"1","price":"95","timestamp":"1735689600","signature":"0x…"}' />
                  <small>For developers: paste a price signed elsewhere. It must be fresh (under 5 minutes old) and newer than the order's last check.</small>
                </label>
                <ConnectGate action="submit this price">
                  <button className="btn primary block" onClick={() => void relayCheck()}
                    disabled={tx.phase === "working" || tx.phase === "pending"}>
                    Submit this price
                  </button>
                </ConnectGate>
              </>
            )}
            <TxStatus tx={tx} />
          </>
        )}
        <button className="btn ghost" onClick={() => void refresh()}>Refresh</button>
      </Card>
      <Card title="Why the checker can't cheat you">
        <ul className="bullets">
          <li>The comparison happens inside the locked box — your exit level is never opened, so there is nothing to leak or hunt.</li>
          <li>Every check pays a sealed amount — either 0 or your full amount — so a fired check and a quiet check look identical.</li>
          <li>The money only ever pays back to the order owner, sealed. The worst a bad checker can do is trigger your exit early — they can never take it.</li>
        </ul>
      </Card>
    </div>
  );
}
