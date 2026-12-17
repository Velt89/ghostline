import { useCallback, useEffect, useState } from "react";
import { explorerAddress, explorerTx, TOKEN_ADDRESS, TRIGGER_ADDRESS } from "../config";
import { Card, Empty } from "../components";
import { errMsg, formatPrice, shortAddr, shortHandle } from "../format";
import {
  fetchAllOrders, fetchHandles, fetchRecentEvents,
  type ChainEvent, type OrderHandles, type OrderMeta,
} from "../orders";

const KIND_LABEL: Record<ChainEvent["kind"], string> = {
  created: "Order created",
  checked: "Keeper check",
  cancelled: "Order cancelled",
  revealed: "Fired bit revealed",
};

export default function Observer() {
  const [orders, setOrders] = useState<OrderMeta[] | null>(null);
  const [events, setEvents] = useState<ChainEvent[] | null>(null);
  const [handles, setHandles] = useState<Record<string, OrderHandles>>({});
  const [err, setErr] = useState<string | null>(null);
  const [updated, setUpdated] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    setErr(null);
    try {
      const [all, ev] = await Promise.all([fetchAllOrders(), fetchRecentEvents()]);
      setOrders(all); setEvents(ev); setUpdated(new Date());
      const hs = await Promise.all(
        all.slice(0, 6).map(async (o) => [o.id.toString(), await fetchHandles(o.id).catch(() => null)] as const),
      );
      setHandles(Object.fromEntries(hs.filter(([, h]) => h)) as Record<string, OrderHandles>);
    } catch (e) { setErr(errMsg(e)); }
  }, []);

  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(t);
  }, [refresh]);

  return (
    <div className="view">
      <Card title="Observer view — live public data"
        sub="Everything below is read straight from BSC testnet RPC logs and public views. No wallet needed. This is all anyone watching the chain can see.">
        <div className="sees">
          <div className="sees-col yes">
            <h3>Observer sees</h3>
            <ul>
              <li>Owner &amp; keeper addresses</li>
              <li>Order timing, expiry, check count</li>
              <li>Public oracle price per check</li>
              <li>Ciphertext handles (opaque refs)</li>
            </ul>
          </div>
          <div className="sees-col no">
            <h3>Observer cannot see</h3>
            <ul>
              <li>Trigger price 🔒</li>
              <li>Order size 🔒</li>
              <li>Stop-loss vs take-profit 🔒</li>
              <li>Whether it fired, or payout 🔒</li>
            </ul>
          </div>
        </div>
        <p className="hint">
          Contract <a href={explorerAddress(TRIGGER_ADDRESS)} target="_blank" rel="noreferrer" className="mono">{shortAddr(TRIGGER_ADDRESS)} ↗</a>
          {" · "}Token <a href={explorerAddress(TOKEN_ADDRESS)} target="_blank" rel="noreferrer" className="mono">{shortAddr(TOKEN_ADDRESS)} ↗</a>
          {updated && <> · updated {updated.toLocaleTimeString()}</>}
        </p>
        <button className="btn ghost" onClick={() => void refresh()}>Refresh now</button>
        {err && <p className="err">{err}</p>}
      </Card>

      <Card title="Orders (public metadata)">
        {orders === null && !err && <Empty>Reading chain…</Empty>}
        {orders?.length === 0 && <Empty>No orders yet on this contract.</Empty>}
        {orders?.map((o) => {
          const h = handles[o.id.toString()];
          return (
            <article className="order" key={o.id.toString()}>
              <header>
                <strong>Order #{o.id.toString()}</strong>
                <span className="badge">{o.firedRevealed ? "fired · revealed by owner" : "fired? 🔒"}</span>
              </header>
              <dl>
                <div><dt>Owner</dt><dd className="mono">{shortAddr(o.owner)}</dd></div>
                <div><dt>Checks</dt><dd>{o.checkCount.toString()}</dd></div>
                <div><dt>Last public price</dt><dd>{o.checkCount > 0n ? `$${formatPrice(o.lastPublicPrice)}` : "—"}</dd></div>
                <div><dt>Expiry</dt><dd>{o.expiry ? new Date(Number(o.expiry) * 1000).toLocaleString() : "—"}</dd></div>
                {h && <>
                  <div><dt>Trigger handle</dt><dd className="mono">{shortHandle(h.trigger)}</dd></div>
                  <div><dt>Size handle</dt><dd className="mono">{shortHandle(h.size)}</dd></div>
                  <div><dt>Active handle</dt><dd className="mono">{shortHandle(h.active)}</dd></div>
                  <div><dt>Ever-fired handle</dt><dd className="mono">{shortHandle(h.everFired)}</dd></div>
                </>}
              </dl>
            </article>
          );
        })}
      </Card>

      <Card title="Recent events">
        {events === null && !err && <Empty>Scanning logs…</Empty>}
        {events?.length === 0 && <Empty>No events in the scanned window.</Empty>}
        <ul className="events">
          {events?.map((e, i) => (
            <li key={`${e.txHash}-${i}`}>
              <div>
                <strong>{KIND_LABEL[e.kind]}</strong> · order #{e.orderId.toString()}
                {e.kind === "checked" && e.publicPrice != null &&
                  <> · public price ${formatPrice(e.publicPrice)} · check #{e.checkCount?.toString()}</>}
                {e.kind === "revealed" && <> · fired = {String(e.fired)}</>}
                {e.actor && <> · <span className="mono">{shortAddr(e.actor)}</span></>}
              </div>
              <a href={explorerTx(e.txHash)} target="_blank" rel="noreferrer" className="mono">
                block {e.blockNumber.toString()} ↗
              </a>
            </li>
          ))}
        </ul>
        <p className="hint">Fire and no-fire checks emit the same event shape and run the same confidential transfer — the log gives nothing away.</p>
      </Card>
    </div>
  );
}
