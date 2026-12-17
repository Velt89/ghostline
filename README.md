# Ghostline

**The stop-loss no one can hunt.** Confidential stop-loss / take-profit.

Encrypted trigger, size, and direction on BNB Chain, built on the
[Zama Protocol](https://www.zama.org) (FHE). Live on BSC testnet (chain 97).
No mainnet deployment, no real funds.

> Status: v2 full build is live and verified on BSC testnet — real
> cUSDCMock escrow, signed-oracle checks, SL/TP/cancel/expiry (evidence in
> [`PROOF.md`](PROOF.md) §8, txs in `deployment-v2.json`). Demo: https://ghostline-3ly.pages.dev

## The problem: a public stop is a stop-hunting map

A public stop-loss announces exactly where forced selling sits: trigger
price, position size, and direction are readable by anyone. That makes every
stop a target — push the price into the cluster of stops, trigger the forced
exits, and trade against them. Traders must choose between no automated
protection and publishing their exit plan to the whole market.

Ghostline removes that trade-off. The market can see that an order
exists. It cannot see where it fires, how large it is, which direction it
faces (encrypted `ebool` direction: stop-loss or take-profit), or whether it has fired.

## How it works

1. The trader creates an order with an **encrypted trigger price**
   (`euint64`), **encrypted size** (`euint64`), and encrypted direction
   (encrypted `ebool` direction: stop-loss or take-profit), backed by escrowed confidential tokens
   — the contract pulls the encrypted size from the trader via ERC-7984 `confidentialTransferFrom` (operator approval required) and the actual transferred amount becomes the effective size.
2. A keeper submits a price check. In v2 the price carries an oracle
   signature (EIP-191 signature over `keccak256(abi.encode(chainId, contract, price, timestamp))`, verified against a rotatable `oracleSigner`; 300s staleness bound, 60s future-skew bound, per-order monotonic-timestamp replay guard; anyone can relay); in the v1 proof slice it was a
   keeper-supplied mock value (see Honest limits).
3. The contract compares the public price against the encrypted trigger
   entirely in FHE, with no branch on encrypted data. For a stop-loss:

   ```
   fired  = active AND (price <= trigger)   // ebool, never branched on
   payout = FHE.select(fired, size, 0)      // encrypted either way
   active = active AND NOT fired            // fires exactly once
   ```

   Take-profit is the mirrored comparison via encrypted direction: `crossed = select(isTP, price >= trigger, trigger >= price)` — the direction itself never appears in plaintext, events, or calldata.
4. **Every check performs the same confidential transfer** — an encrypted
   `0` before the trigger, the encrypted `size` at/after it. Fire and
   no-fire checks have the same shape, so the keeper and any observer learn
   nothing from a check: not the trigger, not the size, not even whether it
   fired.
5. Cancel / expiry: owner `cancel` refunds the escrow if the order is still active (encrypted 0 after fire or double-cancel, works after expiry); orders carry a public `expiry`, and checks after expiry pay encrypted 0.
6. Only the owner is ACL'd to decrypt trigger, size, and fired state. The
   owner may optionally reveal the cumulative fired bit publicly afterwards
   (`makePubliclyDecryptable` → off-chain public decryption →
   `checkSignatures` callback) as an exit receipt. The keeper cannot force
   a reveal.

## Architecture

```mermaid
flowchart LR
    T[Trader browser] -->|encrypt trigger/size/direction<br/>+ input proofs| HT[Ghostline contract<br/>BSC testnet, chain 97]
    T -->|escrow| TOK[Confidential token<br/>cUSDCMock ERC-7984]
    K[Keeper] -->|signed price check<br/>(EIP-191 signature over `keccak256(abi.encode(chainId, contract, price, timestamp))`, verified against a rotatable `oracleSigner`; 300s staleness bound, 60s future-skew bound, per-order monotonic-timestamp replay guard; anyone can relay)| HT
    HT -->|FHE compare + select<br/>same transfer every check| TOK
    TOK -->|encrypted payout 0 or size| T
    HT -.->|handles only| OBS[Observer / explorer<br/>sees no values]
    Z[Zama Protocol<br/>ACL · coprocessor · KMS] -.->|FHE ops + ACL-gated<br/>decryption| HT
```

```
Trader ──enc(trigger,size)──▶ Ghostline ──select(fired,size,0)──▶ confidential payout
Keeper ──signed price───────▶      │  ▲
                                   │  └── Zama ACL / coprocessor / KMS (chain 97)
Observer ──sees handles, addresses, timing, public price. Nothing else.
```

## Confidentiality: who sees what

| Data | Owner | Keeper | Public observer |
|---|---|---|---|
| Trigger price | decryptable (ACL) | ✗ | ✗ |
| Order size | decryptable (ACL) | ✗ | ✗ |
| Direction (encrypted `ebool` direction: stop-loss or take-profit) | decryptable (ACL) | ✗ | ✗ |
| Fired / active state | decryptable (ACL) | ✗ | ✗ (unless owner reveals) |
| Payout amount | decryptable (ACL) | ✗ | ✗ |
| Owner / keeper addresses | ✓ | ✓ | ✓ |
| Token + trigger contracts | ✓ | ✓ | ✓ |
| Check timing + public price per check | ✓ | ✓ | ✓ |
| Encrypted handles + FHE/ACL event logs | ✓ | ✓ | ✓ (handles only) |

Enforcement is cryptographic, not policy: handles are ACL'd to the contract
(`allowThis`) and the owner (`allow`) only, and decryption is gated by the
Zama ACL/KMS. In the live v1 run, decryption of the escrow balance handle by
the owner was rejected (`AclUserDecryptionError`) because that handle is
ACL'd to the trigger contract — ACL enforcement verified live.

## Proof (v1, live on BSC testnet)

Full evidence — research, official addresses, test output, gas, observer
view — is in [`PROOF.md`](PROOF.md). Summary: encrypted trigger 100,
encrypted size 500; keeper checks at 150 / 100 / 80; owner decryption
afterwards confirmed trigger = 100, size = 500, `everFired = true`, owner
confidential balance = 500 exactly (paid once at @100, encrypted 0 at @150,
no re-pay at @80). Local gates: 7/7 on Zama's official Hardhat FHEVM
cleartext/mock stack.

| Contract / step | Link |
|---|---|
| Ghostline (v1) | https://testnet.bscscan.com/address/0xc8ec4641270e2e6c31ca962fd6ec17343839c5f5 |
| MockConfidentialToken (v1) | https://testnet.bscscan.com/address/0xd55dea68a77dc24418757f52456185f03932d767 |
| Create order (encrypted trigger/size) | https://testnet.bscscan.com/tx/0x8eb22030430b8062eee23a4d41612990f6b60c4d8ae866348402583188d779e2 |
| Check @150 (above trigger, payout 0) | https://testnet.bscscan.com/tx/0x2aa1616adddb8cf4fdd50f7ea606fada00a78adb1d17c1fdd73c1559dabbc47b |
| Check @100 (at trigger, fires) | https://testnet.bscscan.com/tx/0x8e14663ca736b689d3ecdc8122d32e504af12bd6c8186bf757a5cb36cd0cde17 |
| Check @80 (below, no re-fire) | https://testnet.bscscan.com/tx/0x04d304d40c1580c26a2ff0fe978fe2328885342fe2ec5edd96ed78dabd6c2ef4 |

v2 Ghostline (live, real cUSDCMock escrow): https://testnet.bscscan.com/address/0xfa01a74c4d4030404c00dbd5305527347667b880 · v2 proof: PROOF.md §8–§9 + `deployment-v2.json`

## Quickstart

Requirements: Node.js 24 (developed on v24.22.1), npm 10.9.4. Versions as installed in the
proof slice: `@fhevm/solidity` 0.14.9, `@fhevm/hardhat-plugin-v3` 0.14.2,
`@fhevm/sdk` 0.14.10, `@zama-fhe/sdk` 3.9.2, Hardhat 3.25.0, viem 2.58.13,
solc 0.8.27 (EVM cancun). Stack confirmed against the final lockfiles 2026-12-17: contracts `@fhevm/solidity` 0.14.9, `@fhevm/hardhat-plugin-v3` 0.14.2, `@fhevm/sdk` 0.14.10, `@zama-fhe/sdk` 3.9.2, Hardhat 3.25.0, viem 2.58.13, solc 0.8.27; frontend Vite 7.3.8, React 19.3.1, TypeScript 5.9.3, viem 2.58.13, `@fhevm/sdk` 0.14.10.

```sh
npm install

# Local FHE mock tests (official Hardhat FHEVM cleartext/mock stack)
npx hardhat test test/Ghostline.ts

# Frontend (v2)
cd frontend && npm install
npm run dev     # local dev server (Trader / Keeper / Observer / Guide)
npm run build   # tsc + vite build -> dist/ (static)
# Deployed demo build only: VITE_DEMO_ORACLE_KEY=<testnet mock key> npm run build
# (repo source stays key-free; see Honest limits)
```

### Deploy to BSC testnet (chain 97)

Testnet only. The deployer is a fresh testnet-only key generated locally and
stored in a gitignored file — never commit it, never fund it on mainnet.

```sh
npm run deployer        # create fresh testnet-only deployer, verify recoverability
# Fund the printed address with tBNB from a BSC testnet faucet (~0.01 tBNB
# covered the full v1 run: 4,861,577 gas at 0.1 gwei).
npm run deploy:testnet  # one batched deploy + demo run, chain-97 guarded
```

v2: `node --experimental-strip-types scripts/deploy-v2.ts` — one batched chain-97 run (deploy, USDCMock mint/approve/wrap, setOperator, SL+TP+cancel orders, signed checks, owner-decrypt verification), writes `deployment-v2.json`. Contract API for frontend: `CONTRACT_API.md`.

## Honest limits

- **Addresses, timing, and token are public.** Only trigger, size,
  direction, payout, and fired state are confidential.
- **Oracle trust.** v1 used a keeper-supplied mock price. v2 uses a signed
  oracle (EIP-191 signature over `keccak256(abi.encode(chainId, contract, price, timestamp))`, verified against a rotatable `oracleSigner`; 300s staleness bound, 60s future-skew bound, per-order monotonic-timestamp replay guard; anyone can relay) with a demo signer on testnet — the trust
  assumption is "the demo signer reports honest prices," not a
  decentralised feed. A malicious price could force an early exit; it
  cannot reveal trigger/size, and payout goes only to the owner.
  Production path: signed/authenticated feed, signer rotation, staleness
  bounds, keeper rate limits — production path: authenticated multi-signer feed (e.g. threshold/median of signed prices) replacing the single demo signer, signer rotation via `setOracleSigner`, heartbeat/staleness bounds, and keeper rate limits; the on-chain digest format already binds chainId + contract + price + timestamp.
- **Demo oracle key is public by design in the deployed demo.** Repo
  source is key-free (`VITE_DEMO_ORACLE_KEY` build env, default empty);
  the deployed bundle is built with the throwaway testnet mock key set,
  so anyone can extract it from the public JS and sign demo prices.
  Bounded impact: the key is never funded and never reused on mainnet;
  a fake price can at most force an early exit, payout goes only to the
  order owner, and trigger/size/direction stay encrypted; the signer is
  rotatable on-chain (`setOracleSigner`) if abused.
- **Escrow token.** v2 escrows **real cUSDCMock** (ERC-7984, `0xbD875FBC6048461f703691793049Da082CeF9e78`): trader mints USDCMock from its public mock faucet, approves the exact amount, `wrap`s into cUSDCMock, `setOperator`s Ghostline for a bounded window, and `createOrder` pulls the encrypted size. ERC-7984 operator approval is all-amount until expiry (the standard has no allowance amount) — use a short window. Escrow pull is all-or-nothing: underfunded orders get effective size encrypted 0. `MockConfidentialToken` remains only as the local-test/fallback token behind the same interface — v1 escrow was a mock
  ERC-7984-style token with a plaintext mint faucet, pre-funded with 10,000
  units; the trader did not deposit the order size in v1. (`cUSDCMock` on
  BSC testnet: `0xbD875FBC6048461f703691793049Da082CeF9e78`, 6 decimals.)
- **Gas per check.** v1 checks cost 561,959 gas, fire and no-re-fire
  identical; the first check cost 576,345 gas because the owner's balance
  handle was initialised on first credit — v2 pre-initialises/warms
  balances (encrypted-0 warm-up credit at createOrder). Every check pays full FHE
  comparison + select + confidential-transfer gas even when nothing fires;
  that is the price of revealing nothing. v2 measured live: 784,351–784,368 gas per signed check (17-gas spread across fire/no-fire/no-refire, 32 logs every check) — see PROOF.md §8.
- **Scope.** No partial fills. v2 scope: SL + TP, cancel, public expiry, signed oracle, real cUSDCMock escrow. No partial fills, no multi-asset routing, single demo oracle signer on testnet.
- **Testnet only.** Zama Protocol on BSC mainnet is planned for Q1 2027
  per Zama.

## Mainnet readiness

- **Dependency:** Zama Protocol BSC mainnet launch (planned Q1 2027).
  Mainnet contract addresses/config must be re-verified against official
  docs at launch; this code targets the same `ZamaMultiChainConfig`
  surface proven on BSC testnet.
- **Oracle signer rotation:** add/remove authorised price signers without
  redeploying, plus staleness/heartbeat bounds and a halt fallback
  — implemented in v2: `setOracleSigner` (contract-owner only, `OracleSignerUpdated` event); staleness/future/replay bounds enforced on-chain.
- **Audit:** independent audit of the trigger contract, escrow flows, ACL
  grants, and reveal path before any real funds. No audit has been
  performed for this hackathon build.
- **Keeper economics:** who submits checks and who pays check gas at
  mainnet prices is an open design item — v2 has no keeper fee: anyone can relay a signed price and pays the check gas; production options (order-funded keeper bounty paid on fire, keeper network, or trader-submitted checks) are open design items, since a per-check fee would need to not leak the fired bit.

## Repository layout

- `contracts/Ghostline.sol` — v2: encrypted trigger/size/direction, signed-oracle keeper check, FHE-select payout, cancel/expiry, owner-only reveal
- `contracts/IConfidentialToken.sol` — ERC-7984 subset interface (real cUSDCMock + mock fallback)
- `contracts/MockConfidentialToken.sol` — ERC-7984-style mock (operator approvals, transferFrom, encrypted balances) for local tests/fallback
- `CONTRACT_API.md` — frozen v2 ABI, signed-price format, demo oracle signer
- `test/Ghostline.ts` — proof gates
- `scripts/` — BSC testnet deploy/demo (testnet-only deployer)
- `frontend/` — Vite 7.3.8 + React 19.3.1 + TypeScript 5.9.3 + viem 2.58.13 + `@fhevm/sdk` 0.14.10 (multi-view Trader / Keeper / Observer / Guide, mobile-first bottom nav; FHE WASM lazy-loaded); `src/config.ts` holds all chain config, `src/abi.ts` the frozen v2 ABI
- `PROOF.md` — evidence: research, addresses, test output, live run, go/no-go
- `SUBMISSION.md` / `VIDEO_SCRIPT.md` / `X_THREAD.md` — hackathon submission drafts

## License

MIT


> Historical note: this project was originally built and first deployed on BSC testnet under the name "Hidden Trigger" (v1/v2, 2026-12-17), then renamed **Ghostline** the same day (user pick). Pre-rename deployments are archived in `deployment-v1-pre-rename.json` / `deployment-v2-pre-rename.json`; the canonical Ghostline deployment is in `deployment-v2.json`.
