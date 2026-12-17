import { useCallback, useEffect, useState } from "react";
import { publicClient } from "../chain";
import { TOKEN_ADDRESS, TOKEN_SYMBOL, TRIGGER_ADDRESS, UNDERLYING_ADDRESS } from "../config";
import { confidentialTokenAbi, ghostlineAbi, underlyingAbi, type Direction } from "../abi";
import { Card, ConnectGate, Empty, FaucetLinks, TxStatus, type TxState } from "../components";
import { decryptOrderForOwner, decryptTokenBalance, encryptOrderInputs, publicDecryptFired, warmFhevm, type DecryptedOrder } from "../fhe";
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
  // Pre-load encryption keys/WASM in the background so the encrypt tap
  // doesn't pay the full cold-start (measured ~12s client + CRS fetch).
  useEffect(() => { warmFhevm(); }, []);
  const [createFailed, setCreateFailed] = useState(false);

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
      await send("Getting pretend dollars (step 1 of 3)", () =>
        (w.wallet as any).writeContract({
          address: UNDERLYING_ADDRESS, abi: underlyingAbi,
          functionName: "mint", args: [w.account, amount],
        }));
      await send("Approving the exact amount (step 2 of 3)", () =>
        (w.wallet as any).writeContract({
          address: UNDERLYING_ADDRESS, abi: underlyingAbi,
          functionName: "approve", args: [TOKEN_ADDRESS, amount],
        }));
      await send("Turning them private (step 3 of 3)", () =>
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
      setTx({ phase: "error", label: `Could not show your private balance: ${errMsg(e)}` });
    } finally { setBusyId(null); }
  }

  const setOperator = () =>
    send("Allowing Ghostline to hold your amount", () =>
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
      if (triggerUnits === 0n || sizeUnits === 0n) throw new Error("Exit price and amount must both be above zero.");
    } catch (e) { setTx({ phase: "error", label: errMsg(e) }); return; }
    setCreateFailed(false);
    const started = Date.now();
    let stage = "keys";
    const stageLabel = () => {
      const secs = Math.round((Date.now() - started) / 1000);
      const slow = secs >= 30
        ? " Still working — the sealing service is slow right now, please keep this page open."
        : "";
      return stage === "keys"
        ? `Step 1 of 2: loading encryption keys… (${secs}s)${slow}`
        : `Step 2 of 2: sealing your price, amount and direction in your browser — usually 20–60 seconds the first time. Nothing is sent yet. (${secs}s)${slow}`;
    };
    setTx({ phase: "working", label: stageLabel() });
    const ticker = setInterval(() => {
      setTx((t) => (t.phase === "working" ? { phase: "working", label: stageLabel() } : t));
    }, 1000);
    try {
      const enc = await encryptOrderInputs(triggerUnits, sizeUnits, direction, w.account,
        (s) => { stage = s; setTx({ phase: "working", label: stageLabel() }); });
      clearInterval(ticker);
      const expiryTs = BigInt(Math.floor(Date.now() / 1000) + expiry);
      await send("Creating your sealed order", () =>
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
      clearInterval(ticker);
      setCreateFailed(true);
      setTx((t) => (t.phase === "error" ? t : {
        phase: "error",
        label: `Sealing/creating failed — nothing was sent, no money moved. ${errMsg(e)}`,
      }));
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
      setTx({ phase: "error", label: `Could not open order #${order.id}: ${errMsg(e)}` });
    } finally { setBusyId(null); }
  }

  async function cancel(order: OrderMeta) {
    setBusyId(`can-${order.id}`);
    try {
      await send(`Cancelling order #${order.id} (amount returns to you)`, () =>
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
      await send(`Proving it fired, part 1 of 2 (order #${order.id})`, () =>
        (w.wallet as any).writeContract({
          address: TRIGGER_ADDRESS, abi: ghostlineAbi,
          functionName: "revealFired", args: [order.id],
        }),
      );
      setTx({ phase: "working", label: "Getting the public proof…" });
      const handles = await fetchHandles(order.id);
      const { fired, decryptionProof } = await publicDecryptFired(handles.everFired);
      await send(`Finishing the proof (part 2 of 2) — fired = ${fired}`, () =>
        (w.wallet as any).writeContract({
          address: TRIGGER_ADDRESS, abi: ghostlineAbi,
          functionName: "finalizeReveal", args: [order.id, fired, decryptionProof],
        }),
      );
      await refreshOrders();
    } catch (e) {
      setTx((t) => t.phase === "error" ? t : {
        phase: "error",
        label: `Proof failed (part 1 may have landed; tap again to finish): ${errMsg(e)}`,
      });
    } finally { setBusyId(null); }
  }

  return (
    <div className="view">
      <Card title="New here? Your exit price, kept secret"
        sub="Set a stop-loss or take-profit that nobody else can see — not even the person who checks the price. This is a practice demo with fake money, so you cannot lose anything real.">
        <div className="row">
          <a className="btn primary" href="#guide">See the 1-minute example first</a>
        </div>
        <p className="hint">Already know how it works? Just follow Steps 0–2 below.</p>
      </Card>

      <Card title="Step 0 · Need gas? Get tBNB"
        sub="New here? Every action on this practice network costs a tiny fee paid in tBNB — fake money from a free tap (a faucet). Grab some first; 0.01 is plenty and it costs nothing real.">
        <FaucetLinks />
      </Card>

      <Card title="Step 1 · Get pretend trading money"
        sub={`Get pretend trading money: mint fake US dollars from the in-app test-USDC tap, approve the exact amount, then wrap them — turn them into private cUSDC nobody can read. You should see three wallet confirmations. Do this before creating an order.`}>
        <ConnectGate action="get pretend trading money">
          <label className="field">
            <span>How many pretend dollars?</span>
            <input inputMode="decimal" value={fundAmount}
              onChange={(e) => setFundAmount(e.target.value)} />
          </label>
          <div className="row">
            <button className="btn" onClick={() => void fund()}
              disabled={tx.phase === "working" || tx.phase === "pending"}>
              Get pretend dollars (3 wallet confirmations)
            </button>
            <button className="btn" onClick={() => void showBalance()} disabled={busyId === "bal"}>
              {busyId === "bal" ? "Opening…" : "Show my private balance"}
            </button>
          </div>
          {balance !== null && (
            <p className="hint">Your private balance (only you can see this): <strong>{formatToken(balance)} {TOKEN_SYMBOL}</strong></p>
          )}
        </ConnectGate>
      </Card>

      <Card title="Step 2 · Create your secret exit"
        sub="Set your exit price and amount. They are sealed (locked) in your browser before anything is sent — checkers and watchers never see your levels, or even whether it is a stop-loss or take-profit.">
        <ConnectGate action="create an order">
          <div className="seg" role="tablist" aria-label="Direction">
            <button className={direction === "stop-loss" ? "on" : ""}
              onClick={() => setDirection("stop-loss")}>Stop-loss ↓</button>
            <button className={direction === "take-profit" ? "on" : ""}
              onClick={() => setDirection("take-profit")}>Take-profit ↑</button>
          </div>
          <label className="field">
            <span>Your secret exit price (whole dollars)</span>
            <input inputMode="decimal" placeholder="e.g. 100" value={trigger}
              onChange={(e) => setTrigger(e.target.value)} />
            <small>{direction === "stop-loss"
              ? "Pays you back when the checked price falls to this level or lower."
              : "Pays you back when the checked price rises to this level or higher."}</small>
          </label>
          <label className="field">
            <span>Amount to protect (pretend dollars)</span>
            <input inputMode="decimal" placeholder="e.g. 500" value={size}
              onChange={(e) => setSize(e.target.value)} />
            <small>Held safely aside from your private balance. When your price is hit, it pays back to you — and only you. Nobody sees the amount.</small>
          </label>
          <label className="field">
            <span>Keep this order alive for</span>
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
              1 · Allow Ghostline to hold it{operatorOk ? " ✓" : ""}
            </button>
            <button className="btn primary" onClick={() => void createOrder()}
              disabled={tx.phase === "working" || tx.phase === "pending"}>
              2 · Seal &amp; create order
            </button>
          </div>
          <p className="hint">
            Button 1 gives Ghostline permission to hold your amount — only
            for this order's lifetime, never forever. If you wait too long
            and it expires, just tap it again.
            {operatorOk === false && " Not allowed yet — tap button 1 first."}
            {operatorOk === true && " Permission is active ✓ — now tap button 2."}
          </p>
          <TxStatus tx={tx} />
          {createFailed && tx.phase === "error" && (
            <div className="row">
              <button className="btn primary" onClick={() => void createOrder()}>
                Retry sealing &amp; create order
              </button>
            </div>
          )}
        </ConnectGate>
      </Card>

      <Card title="My orders" sub="Your orders, with price and amount hidden. Tap Open my locked box to see your own — only your wallet can; everyone else is refused.">
        <ConnectGate action="see your orders">
          {ordersErr && <p className="err">{ordersErr}</p>}
          {orders === null && !ordersErr && <Empty>Loading your orders…</Empty>}
          {orders?.length === 0 && <Empty>No orders yet for this wallet. Create your first secret exit above.</Empty>}
          {orders?.map((o) => {
            const clear = decrypted[o.id.toString()];
            return (
              <article className="order" key={o.id.toString()}>
                <header>
                  <strong>Order #{o.id.toString()}</strong>
                  <span className="badge">{o.firedRevealed ? "fired · proven publicly" : `${o.checkCount} price checks`}</span>
                </header>
                <dl>
                  <div><dt>Last checked price</dt><dd>{o.checkCount > 0n ? `$${formatPrice(o.lastPublicPrice)}` : "—"}</dd></div>
                  <div><dt>Expires</dt><dd>{o.expiry ? new Date(Number(o.expiry) * 1000).toLocaleString() : "—"}</dd></div>
                  {clear ? (
                    <>
                      <div><dt>Your exit price</dt><dd>${formatPrice(clear.triggerPrice)}</dd></div>
                      <div><dt>Your amount</dt><dd>{formatToken(clear.size)} {TOKEN_SYMBOL}</dd></div>
                      <div><dt>Type</dt><dd>{clear.isTakeProfit ? "Take-profit ↑" : "Stop-loss ↓"}</dd></div>
                      <div><dt>Status</dt><dd>{clear.everFired ? "Fired" : clear.active ? "Active" : "Inactive"}</dd></div>
                    </>
                  ) : (
                    <div><dt>Exit price / amount</dt><dd>🔒 sealed — only you can open</dd></div>
                  )}
                </dl>
                <div className="row wrap">
                  {!clear && (
                    <button className="btn small" disabled={busyId === `dec-${o.id}`}
                      onClick={() => void decrypt(o)}>
                      {busyId === `dec-${o.id}` ? "Opening…" : "Open my locked box"}
                    </button>
                  )}
                  <button className="btn small" disabled={busyId === `can-${o.id}`}
                    onClick={() => void cancel(o)}>Cancel</button>
                  {!o.firedRevealed && (
                    <button className="btn small" disabled={busyId === `rev-${o.id}`}
                      onClick={() => void reveal(o)}>
                      {busyId === `rev-${o.id}` ? "Proving…" : "Prove publicly it fired (optional)"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          <button className="btn ghost" onClick={() => void refreshOrders()}>Refresh</button>
        </ConnectGate>
      </Card>
      <p className="hint center">To everyone else, your order is just a locked box. Practice network only — no real money.</p>
    </div>
  );
}
