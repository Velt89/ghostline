import { explorerAddress, ORACLE_SIGNER_ADDRESS, TOKEN_ADDRESS, TOKEN_SYMBOL, TRIGGER_ADDRESS } from "../config";
import { Card } from "../components";
import { shortAddr } from "../format";

export default function Guide() {
  return (
    <div className="view">
      <Card title="How Ghostline works"
        sub="A stop-loss / take-profit order whose levels nobody can see — not keepers, not observers, not front-runners.">
        <ol className="steps">
          <li><strong>Encrypt.</strong> Your trigger price, size and direction (stop-loss or take-profit) are encrypted in your browser with Zama FHE. Only ciphertext handles go on-chain.</li>
          <li><strong>Escrow.</strong> You authorize the contract as a time-boxed operator on your {TOKEN_SYMBOL} confidential balance; the encrypted size is escrowed.</li>
          <li><strong>Check.</strong> Any keeper relays a signed oracle price. The contract compares it against your encrypted trigger entirely in FHE and runs the same confidential transfer either way — encrypted size if fired, encrypted zero if not.</li>
          <li><strong>Settle.</strong> Firing pays the escrow back to you, encrypted, exactly once. Only you can decrypt your order; optionally, you can publicly reveal the fired bit as an exit receipt.</li>
        </ol>
      </Card>

      <Card title="Confidentiality design">
        <ul className="bullets">
          <li><strong>No plaintext levels, ever.</strong> Trigger, size and direction exist on-chain only as FHE ciphertext handles, ACL'd to the owner.</li>
          <li><strong>Uniform checks.</strong> Fire and no-fire checks have identical shape — same event, same confidential transfer — so a check reveals not even the fired bit.</li>
          <li><strong>Owner-only decryption.</strong> Reading your order needs an EIP-712 permit signed by your wallet; the KMS rejects non-owners at the ACL.</li>
          <li><strong>Signed prices.</strong> Keepers can't invent a price: checks carry an oracle signature the contract verifies. Anyone may relay, nobody can forge.</li>
          <li><strong>Optional reveal.</strong> Only the owner can make the fired bit publicly decryptable, and only as a deliberate receipt after exit.</li>
        </ul>
      </Card>

      <Card title="Honest limits">
        <ul className="bullets">
          <li><strong>Testnet only.</strong> BSC testnet (chain 97) with mock tokens. No real funds, no mainnet deployment yet.</li>
          <li><strong>Mock oracle.</strong> Demo prices are signed by a throwaway testnet key so judges can run checks. Production needs an authenticated feed (signed Chainlink/Pyth-style payloads) and staleness bounds.</li>
          <li><strong>Metadata is public.</strong> Addresses, timing, expiry, check count and the public price per check are visible — amounts and levels are not. Timing correlation is a known residual leak.</li>
          <li><strong>Gas shape.</strong> The first check that initializes a balance handle can differ slightly in gas; the full build warms balances so every check is uniform.</li>
          <li><strong>Escrow token.</strong> Settlement is in the confidential token itself; swapping to a stable/asset on fire needs a confidential DEX leg, which is future work.</li>
        </ul>
      </Card>

      <Card title="Mainnet readiness">
        <ul className="bullets">
          <li>Zama Protocol is live on BSC testnet; mainnet is planned by Zama for Q1 2027. The contract and this frontend are chain-config swaps away.</li>
          <li>Production checklist: authenticated oracle feed, audited contracts, uniform-gas warm-up, keeper incentives, confidential swap leg for true exit-to-stable.</li>
        </ul>
        <dl className="meta">
          <div><dt>Ghostline</dt><dd><a className="mono" href={explorerAddress(TRIGGER_ADDRESS)} target="_blank" rel="noreferrer">{shortAddr(TRIGGER_ADDRESS)} ↗</a></dd></div>
          <div><dt>Escrow token ({TOKEN_SYMBOL})</dt><dd><a className="mono" href={explorerAddress(TOKEN_ADDRESS)} target="_blank" rel="noreferrer">{shortAddr(TOKEN_ADDRESS)} ↗</a></dd></div>
          <div><dt>Oracle signer</dt><dd className="mono">{shortAddr(ORACLE_SIGNER_ADDRESS)}</dd></div>
          <div><dt>Network</dt><dd>BSC testnet · chain 97</dd></div>
        </dl>
      </Card>
    </div>
  );
}
