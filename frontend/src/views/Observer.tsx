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
  checked: "Price checked",
  cancelled: "Order cancelled",
  revealed: "Owner proved it fired",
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
      <Card title="Watcher (Observer) — what everyone can see"
        sub="No wallet needed. This page shows exactly what a stranger watching the practice network can see about every order — and what stays sealed.">
        <div className="sees">
          <div className="sees-col yes">
            <h3>A watcher sees</h3>
            <ul>
              <li>Wallet addresses (owner + checker)</li>
              <li>When orders were made, when they expire, how many price checks</li>
              <li>The public price used in each check</li>
              <li>Locked boxes — labels only, never the contents</li>
            </ul>
          </div>
          <div className="sees-col no">
            <h3>A watcher cannot see</h3>
            <ul>
              <li>Exit price 🔒</li>
              <li>Amount 🔒</li>
              <li>Stop-loss vs take-profit 🔒</li>
              <li>Whether it fired, or payout 🔒</li>
            </ul>
          </div>
        </div>
        <p className="hint">
          Ghostline contract <a href={explorerAddress(TRIGGER_ADDRESS)} target="_blank" rel="noreferrer" className="mono">{shortAddr(TRIGGER_ADDRESS)} ↗</a>
          {" · "}Private money <a href={explorerAddress(TOKEN_ADDRESS)} target="_blank" rel="noreferrer" className="mono">{shortAddr(TOKEN_ADDRESS)} ↗</a>
          {updated && <> · updated {updated.toLocaleTimeString()}</>}
        </p>
        <button className="btn ghost" onClick={() => void refresh()}>Refresh now</button>
        {err && <p className="err">{err}</p>}
      </Card>

      <Card title="Orders — public view">
        {orders === null && !err && <Empty>Loading orders…</Empty>}
        {orders?.length === 0 && <Empty>No orders yet.</Empty>}
        {orders?.map((o) => {
          const h = handles[o.id.toString()];
          return (
            <article className="order" key={o.id.toString()}>
              <header>
                <strong>Order #{o.id.toString()}</strong>
                <span className="badge">{o.firedRevealed ? "fired · proven by owner" : "fired? 🔒 nobody can tell"}</span>
              </header>
              <dl>
                <div><dt>Owner</dt><dd className="mono">{shortAddr(o.owner)}</dd></div>
                <div><dt>Price checks</dt><dd>{o.checkCount.toString()}</dd></div>
                <div><dt>Last checked price</dt><dd>{o.checkCount > 0n ? `$${formatPrice(o.lastPublicPrice)}` : "—"}</dd></div>
                <div><dt>Expires</dt><dd>{o.expiry ? new Date(Number(o.expiry) * 1000).toLocaleString() : "—"}</dd></div>
                {h && <>
                  <div><dt>Exit price box</dt><dd className="mono">{shortHandle(h.trigger)}</dd></div>
                  <div><dt>Amount box</dt><dd className="mono">{shortHandle(h.size)}</dd></div>
                  <div><dt>Still-active box</dt><dd className="mono">{shortHandle(h.active)}</dd></div>
                  <div><dt>Fired-or-not box</dt><dd className="mono">{shortHandle(h.everFired)}</dd></div>
                </>}
              </dl>
            </article>
          );
        })}
      </Card>

      <Card title="Recent activity">
        {events === null && !err && <Empty>Loading activity…</Empty>}
        {events?.length === 0 && <Empty>No recent activity.</Empty>}
        <ul className="events">
          {events?.map((e, i) => (
            <li key={`${e.txHash}-${i}`}>
              <div>
                <strong>{KIND_LABEL[e.kind]}</strong> · order #{e.orderId.toString()}
                {e.kind === "checked" && e.publicPrice != null &&
                  <> · checked at ${formatPrice(e.publicPrice)} · check #{e.checkCount?.toString()}</>}
                {e.kind === "revealed" && <> · fired = {String(e.fired)}</>}
                {e.actor && <> · <span className="mono">{shortAddr(e.actor)}</span></>}
              </div>
              <a href={explorerTx(e.txHash)} target="_blank" rel="noreferrer" className="mono">
                block {e.blockNumber.toString()} ↗
              </a>
            </li>
          ))}
        </ul>
        <p className="hint">A check that fires and a check that does nothing leave the exact same trace here — the activity log gives nothing away.</p>
      </Card>
    </div>
  );
}
