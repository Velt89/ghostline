import { explorerAddress, ORACLE_SIGNER_ADDRESS, TOKEN_ADDRESS, TOKEN_SYMBOL, TRIGGER_ADDRESS } from "../config";
import { Card, FaucetLinks } from "../components";
import { shortAddr } from "../format";

export default function Guide() {
  return (
    <div className="view">
      <Card title="New here? Start with this"
        sub="Ghostline lets you set an exit price that nobody else can see. This whole demo runs on fake money — you cannot lose anything real.">
        <ul className="bullets">
          <li><strong>Stop-loss</strong> means: "if the price falls to my level, get me out automatically."</li>
          <li><strong>Take-profit</strong> means: "if the price rises to my level, lock in my gain automatically."</li>
          <li><strong>The problem Ghostline fixes:</strong> on normal apps, everyone can see your exit level, so big players can push the price to it on purpose and profit from you. Here, your level is sealed — a locked box nobody can read, not even the person who checks the price.</li>
          <li><strong>Wallet</strong> = your account app (like MetaMask). It holds your fake demo money and approves each step. You will tap "confirm" in it a few times — that is normal.</li>
          <li><strong>Testnet</strong> = a practice copy of the network where all money is fake. Ours is called BSC testnet.</li>
        </ul>
      </Card>

      <Card title="Try it yourself — 5 steps"
        sub="Follow these in order. Each step says what you should see, so you know it worked.">
        <ol className="steps">
          <li><strong>Get free gas money (tBNB).</strong> "Gas" is the small fee every action costs; on this practice network you pay it in tBNB, which is fake. A <strong>faucet</strong> is a free tap that gives it away — use the buttons in the next card. <em>You should see:</em> a tBNB balance above zero in your wallet on BSC testnet.</li>
          <li><strong>Connect your wallet</strong> (button at the top) and switch to BSC testnet if it asks. <em>You should see:</em> your wallet address at the top and a green network label.</li>
          <li><strong>Get test trading money.</strong> In the Trader tab, tap "Get pretend dollars". This gives you fake US dollars (mock USDC) and <strong>wraps</strong> them — turns them into private cUSDC whose balance nobody can read. <em>You should see:</em> three confirmations in your wallet, one after another. Approve all three.</li>
          <li><strong>Create your hidden order.</strong> Still in Trader: pick stop-loss or take-profit, type your exit price and amount, tap "1 · Allow Ghostline to hold it" (this lets Ghostline hold your amount until it fires — it expires on its own, it is not forever), then "2 · Seal &amp; create order". <em>You should see:</em> your order listed under "My orders" — with the price and amount hidden, even from the public page.</li>
          <li><strong>Let the checker test the price.</strong> A <strong>keeper</strong> is just a checker: someone who submits the current public price so Ghostline can compare it against your sealed level. Open the Keeper tab, enter a price, tap "Test this price". <em>You should see:</em> "Check confirmed" — but notice it does not tell you whether your order fired. That silence is the protection working. To see your own result, go back to Trader and tap "Open my locked box" — only your wallet can open your box.</li>
        </ol>
      </Card>

      <Card title="Step 1 help — free gas money (tBNB faucet)"
        sub="Two different free taps, don't mix them up: tBNB pays the small action fees, test USDC (inside the Trader tab) is your pretend trading money.">
        <FaucetLinks />
      </Card>

      <Card title="A story with real numbers"
        sub="This exact example already ran on the live demo. Meet Maya.">
        <ol className="steps">
          <li>Maya gets <strong>1,000 fake US dollars</strong> from the test-USDC tap and wraps them into private cUSDC. Anyone watching sees only a locked box — not "1,000".</li>
          <li>She sets a <strong>stop-loss at $100</strong> for <strong>500</strong> of it: "if price falls to $100, get me out." Her price, amount, and even the direction (down-exit vs up-exit) are sealed. 500 is held safely aside.</li>
          <li>A checker submits the public price <strong>$150</strong>. Ghostline compares inside the locked box: $150 is still above her $100 line, so it pays her a sealed <strong>0</strong>. The checker learns nothing — not her line, not that it didn't fire.</li>
          <li>Price drops. A checker submits <strong>$100</strong>. That hits her line, so Ghostline pays her sealed <strong>500</strong> back — exactly once. From outside, this check looks identical to the $150 one.</li>
          <li>Another checker submits <strong>$80</strong>. Already paid, so she gets a sealed 0. <strong>No double-pay, ever.</strong> Maya opens her box and sees her 500 back.</li>
          <li>Her second order is a <strong>take-profit at $200</strong> for <strong>300</strong>: "if price rises to $200, lock in my gain." Check at $150 pays sealed 0; check at <strong>$250</strong> fires and pays sealed 300.</li>
        </ol>
        <div className="sees">
          <div className="sees-col yes">
            <h3>Maya sees (only her wallet can open it)</h3>
            <ul>
              <li>Her lines: $100 and $200</li>
              <li>Her amounts: 500 and 300</li>
              <li>Whether each order fired, and her balance</li>
            </ul>
          </div>
          <div className="sees-col no">
            <h3>Checker + everyone watching sees</h3>
            <ul>
              <li>That Maya's wallet did something, and when</li>
              <li>The public prices checked: $150, $100, $80…</li>
              <li>Locked boxes only — no line, no amount, no direction, no "it fired"</li>
            </ul>
          </div>
        </div>
        <p className="hint">
          Someone hunting Maya's exit sees checks at $150, $100 and $80 — but
          cannot tell which one fired, where her line was, or how much moved.
          The exit exists; the map to it doesn't.
        </p>
      </Card>

      <Card title="Stuck? Common problems"
        sub="Almost every first try hits one of these. All are fixable in under a minute.">
        <ul className="bullets">
          <li><strong>"Wrong network"</strong> — your wallet is on a different network. Tap the switch button Ghostline shows you, or pick BSC testnet inside your wallet. <em>Fixed when:</em> the network label at the top turns green.</li>
          <li><strong>Action fails or wallet says insufficient funds</strong> — you probably have no tBNB for gas yet. Use the faucet buttons above, wait a moment for it to arrive, then retry. A tiny amount (0.01) is plenty.</li>
          <li><strong>Faucet refuses you</strong> — the official tap only gives to wallets that hold at least 0.002 real BNB. Try the QuickNode or Chainstack taps instead; their rules differ.</li>
          <li><strong>"Allow Ghostline to hold it" seems to expire / order creation fails after waiting</strong> — that permission is deliberately short-lived, like a hall pass. Just tap button 1 again, then create the order right away.</li>
          <li><strong>Check confirmed but nothing seems to happen</strong> — that is expected. Checks never announce fire/no-fire. Go to Trader → "Open my locked box" to see your own result.</li>
          <li><strong>Wallet asks to confirm several times</strong> — normal. Getting test money is three small steps (mint, approve, wrap), each needs your tap.</li>
        </ul>
      </Card>

      <Card title="What is public, what is private — honestly">
        <ul className="bullets">
          <li><strong>Private:</strong> your exit price, amount, direction (stop-loss or take-profit), payout, and whether it fired.</li>
          <li><strong>Public:</strong> your wallet address, when you acted, when your order expires, and the public price in each check. Timing alone can hint at things — that is a known limit.</li>
          <li><strong>Practice network only.</strong> All money here is fake. There is no real-money version yet; the privacy technology (Zama) plans its real launch on this chain in early 2027.</li>
          <li><strong>Demo price checker.</strong> In this demo, prices are signed with a throwaway practice key so anyone can try checking. A fake price could only trigger your exit early — your money still only ever pays back to you. The real version needs a trusted price feed.</li>
          <li><strong>Optional receipt.</strong> After your order fires, only you may choose to publicly reveal "yes, it fired" as proof. Nobody can reveal it for you.</li>
        </ul>
        <dl className="meta">
          <div><dt>Ghostline contract</dt><dd><a className="mono" href={explorerAddress(TRIGGER_ADDRESS)} target="_blank" rel="noreferrer">{shortAddr(TRIGGER_ADDRESS)} ↗</a></dd></div>
          <div><dt>Private money ({TOKEN_SYMBOL})</dt><dd><a className="mono" href={explorerAddress(TOKEN_ADDRESS)} target="_blank" rel="noreferrer">{shortAddr(TOKEN_ADDRESS)} ↗</a></dd></div>
          <div><dt>Demo price signer</dt><dd className="mono">{shortAddr(ORACLE_SIGNER_ADDRESS)}</dd></div>
          <div><dt>Network</dt><dd>BSC testnet (practice) · chain 97</dd></div>
        </dl>
        <p className="hint">
          For developers: sealing is Zama Protocol FHE on BSC testnet —
          euint64 trigger/size, ebool direction, FHE.select payout (size or 0)
          so checks are uniform, ACL owner-only user decryption, optional
          public decryption of the everFired bit with checkSignatures,
          EIP-191 signed oracle prices with staleness/replay guards, ERC-7984
          cUSDCMock escrow via time-boxed operator. Details in the repo README.
        </p>
      </Card>
    </div>
  );
}
