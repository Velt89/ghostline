import { useCallback, useEffect, useState } from "react";
import { publicClient } from "../chain";
import { TOKEN_ADDRESS, TOKEN_SYMBOL, TRIGGER_ADDRESS, UNDERLYING_ADDRESS, UNDERLYING_SYMBOL } from "../config";
import { confidentialTokenAbi, ghostlineAbi, underlyingAbi, type Direction } from "../abi";
import { Card, ConnectGate, Empty, FaucetLinks, TxStatus, type TxState } from "../components";
import { decryptOrderForOwner, decryptTokenBalance, encryptOrderInputs, publicDecryptFired, type DecryptedOrder } from "../fhe";
import { errMsg, formatPrice, formatToken, parsePrice, parseToken, shortHandle } from "../format";
import { fetchAllOrders, fetchHandles, type OrderMeta } from "../orders";
import { useWallet } from "../wallet";

/* eslint-disable @typescript-eslint/no-explicit-any */

const EXPIRY_PRESETS = [
  { label: "1 hour", seconds: 3600 },
  { label: "1 day", seconds: 86400 },
  { label: "7 days", seconds: 604800 },
  { label: "30 days", seconds: 2592000 },
];

export default function Trader() {
  const w = useWallet();
  const [direction, setDirection] = useState<Direction>("stop-loss");
  const [trigger, setTrigger] = useState("");
  const [size, setSize] = useState("");
  const [expiry, setExpiry] = useState(EXPIRY_PRESETS[1].seconds);
  const [operatorOk, setOperatorOk] = useState<boolean | null>(null);
  const [tx, setTx] = useState<TxState>({ phase: "idle" });
  const [orders, setOrders] = useState<OrderMeta[] | null>(null);
  const [ordersErr, setOrdersErr] = useState<string | null>(null);
  const [decrypted, setDecrypted] = useState<Record<string, DecryptedOrder>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [fundAmount, setFundAmount] = useState("1000");
  const [balance, setBalance] = useState<bigint | null>(null);

  const refreshOperator = useCallback(async () => {
    if (!w.account) return;
    try {
      const ok = await (publicClient as any).readContract({
        address: TOKEN_ADDRESS, abi: confidentialTokenAbi,
        functionName: "isOperator", args: [w.account, TRIGGER_ADDRESS],
      });
      setOperatorOk(Boolean(ok));
    } catch { setOperatorOk(null); }
  }, [w.account]);

  const refreshOrders = useCallback(async () => {
    if (!w.account) return;
    setOrdersErr(null);
    try {
      const all = await fetchAllOrders();
      setOrders(all.filter((o) => o.owner.toLowerCase() === w.account!.toLowerCase()));
    } catch (e) { setOrdersErr(errMsg(e)); }
  }, [w.account]);

  useEffect(() => { void refreshOperator(); void refreshOrders(); }, [refreshOperator, refreshOrders]);

  async function send(label: string, fn: () => Promise<`0x${string}`>) {
    setTx({ phase: "working", label: `${label}…` });
    try {
      const hash = await fn();
      setTx({ phase: "pending", label: `${label} submitted — waiting for confirmation`, hash });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transaction reverted on-chain.");
      setTx({ phase: "done", label: `${label} confirmed`, hash });
      return hash;
    } catch (e) {
      setTx({ phase: "error", label: `${label} failed: ${errMsg(e)}` });
      throw e;
    }
  }

  async function fund() {
    if (!w.account || !w.wallet) return;
    let amount: bigint;
    try { amount = parseToken(fundAmount); if (amount === 0n) throw new Error("Amount must be above zero."); }
    catch (e) { setTx({ phase: "error", label: errMsg(e) }); return; }
    try {
      await send(`Mint ${UNDERLYING_SYMBOL} (mock faucet)`, () =>
        (w.wallet as any).writeContract({
          address: UNDERLYING_ADDRESS, abi: underlyingAbi,
          functionName: "mint", args: [w.account, amount],
        }));
      await send(`Approve ${UNDERLYING_SYMBOL} (exact amount)`, () =>
        (w.wallet as any).writeContract({
          address: UNDERLYING_ADDRESS, abi: underlyingAbi,
          functionName: "approve", args: [TOKEN_ADDRESS, amount],
        }));
      await send(`Wrap into ${TOKEN_SYMBOL}`, () =>
        (w.wallet as any).writeContract({
          address: TOKEN_ADDRESS, abi: confidentialTokenAbi,
          functionName: "wrap", args: [w.account, amount],
        }));
    } catch { /* TxStatus already shows it */ }
  }

  async function showBalance() {
    if (!w.account || !w.wallet) return;
    setBusyId("bal");
    try {
      const handle = await (publicClient as any).readContract({
        address: TOKEN_ADDRESS, abi: confidentialTokenAbi,
        functionName: "confidentialBalanceOf", args: [w.account],
      });
      setBalance(await decryptTokenBalance(handle, TOKEN_ADDRESS, w.account, w.wallet));
    } catch (e) {
      setTx({ phase: "error", label: `Balance decrypt failed: ${errMsg(e)}` });
    } finally { setBusyId(null); }
  }

  const setOperator = () =>
    send("Set operator", () =>
      (w.wallet as any).writeContract({
        address: TOKEN_ADDRESS, abi: confidentialTokenAbi,
        functionName: "setOperator",
        // Exact + time-boxed: operator rights expire with the order window.
        args: [TRIGGER_ADDRESS, Math.floor(Date.now() / 1000) + expiry + 3600],
      }),
    ).then(refreshOperator).catch(() => {});

  async function createOrder() {
    if (!w.account || !w.wallet) return;
    let triggerUnits: bigint, sizeUnits: bigint;
    try {
      triggerUnits = parsePrice(trigger);
      sizeUnits = parseToken(size);
      if (triggerUnits === 0n || sizeUnits === 0n) throw new Error("Trigger and size must be above zero.");
    } catch (e) { setTx({ phase: "error", label: errMsg(e) }); return; }
    setTx({ phase: "working", label: "Encrypting trigger, size and direction in your browser (Zama relayer)…" });
    try {
      const enc = await encryptOrderInputs(triggerUnits, sizeUnits, direction, w.account);
      const expiryTs = BigInt(Math.floor(Date.now() / 1000) + expiry);
      await send("Create order", () =>
        (w.wallet as any).writeContract({
          address: TRIGGER_ADDRESS, abi: ghostlineAbi,
          functionName: "createOrder",
          args: [
            enc.trigger.encryptedValue, enc.trigger.inputProof,
            enc.size.encryptedValue, enc.size.inputProof,
            enc.direction.encryptedValue, enc.direction.inputProof,
            expiryTs,
          ],
        }),
      );
      setTrigger(""); setSize("");
      await refreshOrders();
    } catch (e) {
      if ((tx as TxState).phase !== "error")
        setTx({ phase: "error", label: `Create order failed: ${errMsg(e)}` });
    }
  }

  async function decrypt(order: OrderMeta) {
    if (!w.account || !w.wallet) return;
    setBusyId(`dec-${order.id}`);
    try {
      const handles = await fetchHandles(order.id);
      const clear = await decryptOrderForOwner(handles, w.account, w.wallet);
      setDecrypted((d) => ({ ...d, [order.id.toString()]: clear }));
    } catch (e) {
      setTx({ phase: "error", label: `Decrypt order #${order.id} failed: ${errMsg(e)}` });
    } finally { setBusyId(null); }
  }

  async function cancel(order: OrderMeta) {
    setBusyId(`can-${order.id}`);
    try {
      await send(`Cancel order #${order.id}`, () =>
        (w.wallet as any).writeContract({
          address: TRIGGER_ADDRESS, abi: ghostlineAbi,
          functionName: "cancel", args: [order.id],
        }),
      );
      await refreshOrders();
    } catch { /* TxStatus already shows it */ }
    finally { setBusyId(null); }
  }

  async function reveal(order: OrderMeta) {
    if (!w.wallet) return;
    setBusyId(`rev-${order.id}`);
    try {
      await send(`Reveal fired bit #${order.id} (step 1/2)`, () =>
        (w.wallet as any).writeContract({
          address: TRIGGER_ADDRESS, abi: ghostlineAbi,
          functionName: "revealFired", args: [order.id],
        }),
      );
      setTx({ phase: "working", label: "Publicly decrypting the fired bit via KMS…" });
      const handles = await fetchHandles(order.id);
      const { fired, decryptionProof } = await publicDecryptFired(handles.everFired);
      await send(`Finalize reveal #${order.id} — fired = ${fired} (step 2/2)`, () =>
        (w.wallet as any).writeContract({
          address: TRIGGER_ADDRESS, abi: ghostlineAbi,
          functionName: "finalizeReveal", args: [order.id, fired, decryptionProof],
        }),
      );
      await refreshOrders();
    } catch (e) {
      setTx((t) => t.phase === "error" ? t : {
        phase: "error",
        label: `Reveal failed (step 1 may have landed; retry finalizes): ${errMsg(e)}`,
      });
    } finally { setBusyId(null); }
  }

  return (
    <div className="view">
      <Card title="Step 0 · Need gas? Get tBNB"
        sub="New here? Every action on this practice network costs a tiny fee paid in tBNB — fake money from a free tap (a faucet). Grab some first; 0.01 is plenty and it costs nothing real.">
        <FaucetLinks />
      </Card>

      <Card title={`Step 1 · Fund escrow (${TOKEN_SYMBOL})`}
        sub={`Get pretend trading money: mint fake US dollars from the in-app test-USDC tap, approve the exact amount, then wrap them — turn them into private cUSDC nobody can read. You should see three wallet confirmations. Do this before creating an order.`}>
        <ConnectGate action="fund your escrow">
          <label className="field">
            <span>Amount ({UNDERLYING_SYMBOL} → {TOKEN_SYMBOL})</span>
            <input inputMode="decimal" value={fundAmount}
              onChange={(e) => setFundAmount(e.target.value)} />
          </label>
          <div className="row">
            <button className="btn" onClick={() => void fund()}
              disabled={tx.phase === "working" || tx.phase === "pending"}>
              Mint → approve → wrap
            </button>
            <button className="btn" onClick={() => void showBalance()} disabled={busyId === "bal"}>
              {busyId === "bal" ? "Decrypting…" : "Decrypt my balance"}
            </button>
          </div>
          {balance !== null && (
            <p className="hint">Confidential balance (only you can see this): <strong>{formatToken(balance)} {TOKEN_SYMBOL}</strong></p>
          )}
        </ConnectGate>
      </Card>

      <Card title="Step 2 · New hidden order"
        sub="Set your exit price and amount. They are sealed (locked) in your browser before anything is sent — checkers and watchers never see your levels, or even whether it is a stop-loss or take-profit.">
        <ConnectGate action="create an order">
          <div className="seg" role="tablist" aria-label="Direction">
            <button className={direction === "stop-loss" ? "on" : ""}
              onClick={() => setDirection("stop-loss")}>Stop-loss ↓</button>
            <button className={direction === "take-profit" ? "on" : ""}
              onClick={() => setDirection("take-profit")}>Take-profit ↑</button>
          </div>
          <label className="field">
            <span>Trigger price (USD, whole dollars)</span>
            <input inputMode="decimal" placeholder="e.g. 100" value={trigger}
              onChange={(e) => setTrigger(e.target.value)} />
            <small>{direction === "stop-loss"
              ? "Fires when the oracle price falls to or below this level."
              : "Fires when the oracle price rises to or above this level."}</small>
          </label>
          <label className="field">
            <span>Size ({TOKEN_SYMBOL} escrow)</span>
            <input inputMode="decimal" placeholder="e.g. 500" value={size}
              onChange={(e) => setSize(e.target.value)} />
            <small>Pulled from your confidential balance via operator rights; paid back to you, encrypted, when the trigger fires.</small>
          </label>
          <label className="field">
            <span>Expiry</span>
            <div className="chips">
              {EXPIRY_PRESETS.map((p) => (
                <button key={p.seconds} className={`chip ${expiry === p.seconds ? "on" : ""}`}
                  onClick={() => setExpiry(p.seconds)}>{p.label}</button>
              ))}
            </div>
          </label>
          <div className="row">
            <button className="btn" onClick={() => void setOperator()}
              disabled={tx.phase === "working" || tx.phase === "pending"}>
              1 · Authorize escrow{operatorOk ? " ✓" : ""}
            </button>
            <button className="btn primary" onClick={() => void createOrder()}
              disabled={tx.phase === "working" || tx.phase === "pending"}>
              2 · Encrypt &amp; create order
            </button>
          </div>
          <p className="hint">
            Button 1 calls <code>setOperator</code> on {TOKEN_SYMBOL} — exact contract,
            expiring with your order window, never unlimited. If it expires before you create the order, just tap it again.
            {operatorOk === false && " Not authorized yet."}
            {operatorOk === true && " Operator rights are active."}
          </p>
          <TxStatus tx={tx} />
        </ConnectGate>
      </Card>

      <Card title="My orders" sub="Your orders, with price and amount hidden. Tap Decrypt to open your own locked box — only your wallet can; everyone else is refused.">
        <ConnectGate action="see your orders">
          {ordersErr && <p className="err">{ordersErr}</p>}
          {orders === null && !ordersErr && <Empty>Loading orders from chain…</Empty>}
          {orders?.length === 0 && <Empty>No orders for this wallet yet. Create your first hidden order above.</Empty>}
          {orders?.map((o) => {
            const clear = decrypted[o.id.toString()];
            return (
              <article className="order" key={o.id.toString()}>
                <header>
                  <strong>Order #{o.id.toString()}</strong>
                  <span className="badge">{o.firedRevealed ? "fired · revealed" : `${o.checkCount} checks`}</span>
                </header>
                <dl>
                  <div><dt>Last public price</dt><dd>{o.checkCount > 0n ? `$${formatPrice(o.lastPublicPrice)}` : "—"}</dd></div>
                  <div><dt>Expiry</dt><dd>{o.expiry ? new Date(Number(o.expiry) * 1000).toLocaleString() : "—"}</dd></div>
                  {clear ? (
                    <>
                      <div><dt>Trigger (decrypted)</dt><dd>${formatPrice(clear.triggerPrice)}</dd></div>
                      <div><dt>Size (decrypted)</dt><dd>{formatToken(clear.size)} {TOKEN_SYMBOL}</dd></div>
                      <div><dt>Direction (decrypted)</dt><dd>{clear.isTakeProfit ? "Take-profit ↑" : "Stop-loss ↓"}</dd></div>
                      <div><dt>Status (decrypted)</dt><dd>{clear.everFired ? "Fired" : clear.active ? "Active" : "Inactive"}</dd></div>
                    </>
                  ) : (
                    <div><dt>Trigger / size</dt><dd className="mono">🔒 encrypted handles</dd></div>
                  )}
                </dl>
                <div className="row wrap">
                  {!clear && (
                    <button className="btn small" disabled={busyId === `dec-${o.id}`}
                      onClick={() => void decrypt(o)}>
                      {busyId === `dec-${o.id}` ? "Decrypting…" : "Decrypt (owner only)"}
                    </button>
                  )}
                  <button className="btn small" disabled={busyId === `can-${o.id}`}
                    onClick={() => void cancel(o)}>Cancel</button>
                  {!o.firedRevealed && (
                    <button className="btn small" disabled={busyId === `rev-${o.id}`}
                      onClick={() => void reveal(o)}>
                      {busyId === `rev-${o.id}` ? "Revealing…" : "Reveal fired bit"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          <button className="btn ghost" onClick={() => void refreshOrders()}>Refresh</button>
        </ConnectGate>
      </Card>
      <p className="hint center">Handles look like <span className="mono">{shortHandle("0x1234567890abcdef1234567890abcdef")}</span> to everyone else. Testnet only — no real funds.</p>
    </div>
  );
}
