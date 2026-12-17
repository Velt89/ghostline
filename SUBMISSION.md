# Ghostline — HackQuest submission draft (Zama track)

**Ghostline — the stop-loss no one can hunt.**

> DRAFT — do not submit from this file until every `{{PLACEHOLDER}}` is filled
> and re-verified live. No registration, submission, or X post has been made
> from this draft.
>
> Deadline: **15 Jan 2027, 23:59 UTC** (= 16 Jan 2027, 06:59 WIB).
> Zama workshop: **22 Dec, 17:00 WIB** — attend / catch up before finalising
> the confidentiality and oracle sections below; adjust wording if the
> workshop guidance differs.

## Title

Ghostline

## Tagline

Confidential stop-loss / take-profit on BNB Chain: encrypted trigger, size,
and direction, so the market cannot see — or hunt — your exit.

## Track

Zama track — BNB Chain Privacy Hackathon (HackQuest). Built on the Zama
Protocol, live on BSC testnet (chain 97).

## Description

### Problem: a public stop is a stop-hunting map

On a public chain, a stop-loss order announces exactly where forced selling
sits: the trigger price, the position size, and the direction are readable by
anyone. That turns every stop into a target — push the price into the cluster
of stops, trigger the forced exits, and trade against them. Traders who want
an automated exit must choose between no protection and publishing their exit
plan to the whole market.

Ghostline removes that trade-off. The trigger price, size, and direction
(encrypted `ebool`: `true` = take-profit, `false` = stop-loss) stay encrypted on-chain. The market can see that an
order exists; it cannot see where it fires, how large it is, or whether it has
fired.

### How it works

1. The trader creates an order with an **encrypted trigger price**
   (`euint64`), **encrypted size** (`euint64`), and encrypted direction
   (encrypted `ebool`: `true` = take-profit, `false` = stop-loss), backed by escrowed confidential tokens — escrow is **real cUSDCMock** (ERC-7984, `0xbD875FBC6048461f703691793049Da082CeF9e78`): the trader wraps USDCMock into cUSDCMock, `setOperator`s Ghostline for a bounded window, and `createOrder` pulls the encrypted size via `confidentialTransferFrom`; effective size = actual transferred (all-or-nothing, encrypted 0 if underfunded).
2. A keeper submits a price check. In v2 the price arrives with an oracle
   signature (EIP-191 signature over `keccak256(abi.encode(chainId, contract, price, timestamp))`, verified on-chain against a rotatable `oracleSigner`; 300s staleness bound, 60s future-skew bound, per-order monotonic-timestamp replay guard; anyone can relay a signed price); in the v1 proof slice the price was a
   keeper-supplied mock value (see Honest limits).
3. The contract compares the public price against the encrypted trigger
   entirely in FHE, with no branch on encrypted data. For a stop-loss:
   `fired = active AND (price <= trigger)`,
   `payout = FHE.select(fired, size, 0)`,
   `active = active AND NOT fired`. Take-profit is the mirrored comparison
   via the encrypted direction: `crossed = select(isTP, price >= trigger, trigger >= price)` — direction never appears in plaintext, events, or calldata.
4. **Every check performs the same confidential transfer** — an encrypted `0`
   before the trigger, the encrypted `size` at/after it. Fire and no-fire
   checks have the same shape, so neither the keeper nor any observer learns
   anything from a check — not the trigger, not the size, not even whether
   it fired.
5. The order can fire exactly once. Cancel / expiry: the owner may `cancel`
   anytime — refund = escrowed size if still active, encrypted 0 after fire
   or double-cancel, and cancel still refunds after expiry; orders carry a
   public `expiry` and checks after expiry pay encrypted 0.
6. Only the owner can decrypt the order's values. The owner may optionally
   reveal the cumulative fired bit publicly afterwards as an exit receipt
   (`makePubliclyDecryptable` → off-chain public decryption →
   `checkSignatures` callback). The keeper cannot force a reveal.

### Confidentiality design

- **Encrypted inputs.** Trigger, size, and direction enter the contract as
  encrypted inputs with input proofs, bound to the contract and the sender
  (`FHE.fromExternal`). Plaintext values never touch the chain.
- **No branching on secrets.** The comparison, the payout selection
  (`FHE.select`), and the active flag are all computed on ciphertexts. There
  is no code path that behaves visibly differently when the trigger is hit.
- **Checks reveal nothing — including the fired bit.** Every check runs the
  same confidential transfer of an encrypted amount. The fired bit itself is
  an encrypted `ebool`; it is never publicly decrypted during a check.
- **ACL-gated decryption.** Handles are ACL'd to the contract itself
  (`allowThis`) and to the order owner only (`allow`). The keeper receives no
  decryption rights over trigger, size, active, or fired state. In the live
  v1 run, owner decryption of the escrow balance handle was rejected with
  `AclUserDecryptionError` because that handle is ACL'd to the trigger
  contract — ACL enforcement verified live, not just in local tests.
- **Owner-only reveal.** Public reveal of the cumulative `everFired` bit can
  only be initiated by the owner, and finalisation verifies the KMS-signed
  cleartext on-chain (`FHE.checkSignatures`) with a replay guard.
- **What an observer sees:** addresses, contract addresses, timing/blocks,
  the public price submitted with each check, encrypted handles, and FHE/ACL
  event logs containing handles only. In the v1 live run, check calldata was
  selector + orderId + public price (68 bytes); create-order calldata was
  encrypted handles + input proofs (708 bytes). Trigger, size, payout, and
  fired bit were not readable. The fire check (@100) and the no-re-fire
  check (@80) were identical in gas (561,959) and log shape (21 logs).

### Tech stack

Versions as installed in the proof slice (re-confirm against the final
lockfile before submitting — confirmed against the final lockfiles 2026-12-17: contracts `@fhevm/solidity` 0.14.9, `@fhevm/hardhat-plugin-v3` 0.14.2, `@fhevm/sdk` 0.14.10, `@zama-fhe/sdk` 3.9.2, Hardhat 3.25.0, viem 2.58.13, solc 0.8.27; frontend Vite 7.3.8, React 19.3.1, TypeScript 5.9.3, viem 2.58.13, `@fhevm/sdk` 0.14.10):

| Component | Version |
|---|---|
| `@fhevm/solidity` | 0.14.9 |
| `@fhevm/hardhat-plugin-v3` | 0.14.2 |
| `@fhevm/sdk` | 0.14.10 |
| `@zama-fhe/sdk` | 3.9.2 (`bscTestnet` preset) |
| Hardhat | 3.25.0 |
| viem | 2.58.13 |
| solc | 0.8.27 (EVM cancun) |
| Frontend | Vite 7.3.8 + React 19.3.1 + TypeScript 5.9.3 + viem 2.58.13 + `@fhevm/sdk` 0.14.10 (multi-view Trader / Keeper / Observer / Guide, mobile-first bottom nav; FHE WASM lazy-loaded) |

Network: BSC testnet, chain 97, via the Zama Protocol (ACL, FHEVM Executor /
coprocessor, InputVerifier, KMSVerifier, Wrappers Registry — official
testnet addresses cross-checked against the installed SDKs and live RPC;
see `PROOF.md`).

### Proof

**v1 proof slice — live on BSC testnet (chain 97), 2026-12-17.** Full
evidence in `PROOF.md`. Scenario: encrypted trigger 100, encrypted size 500;
keeper checks at 150 / 100 / 80. Owner decryption afterwards confirmed
trigger = 100, size = 500, `everFired = true`, owner confidential balance =
500 exactly — paid once at @100, encrypted 0 at @150, no re-pay at @80.

- Ghostline (v1): https://testnet.bscscan.com/address/0xc8ec4641270e2e6c31ca962fd6ec17343839c5f5
- MockConfidentialToken (v1): https://testnet.bscscan.com/address/0xd55dea68a77dc24418757f52456185f03932d767
- Create order (encrypted trigger/size): https://testnet.bscscan.com/tx/0x8eb22030430b8062eee23a4d41612990f6b60c4d8ae866348402583188d779e2
- Check @150 (above trigger, encrypted payout 0): https://testnet.bscscan.com/tx/0x2aa1616adddb8cf4fdd50f7ea606fada00a78adb1d17c1fdd73c1559dabbc47b
- Check @100 (at trigger, fires): https://testnet.bscscan.com/tx/0x8e14663ca736b689d3ecdc8122d32e504af12bd6c8186bf757a5cb36cd0cde17
- Check @80 (below trigger, no re-fire): https://testnet.bscscan.com/tx/0x04d304d40c1580c26a2ff0fe978fe2328885342fe2ec5edd96ed78dabd6c2ef4
- Local gates: 7/7 passing on Zama's official Hardhat FHEVM cleartext/mock
  stack (real ACL/handle semantics; live ciphertext/KMS path proven by the
  testnet run above).
- Total v1 run cost: 4,861,577 gas = 0.0004861577 tBNB at 0.1 gwei.

**v2 full build:** live on BSC testnet (chain 97), 2026-12-17, real cUSDCMock escrow.
Full evidence in `PROOF.md` §8 + `deployment-v2.json`. Ghostline v2:
https://testnet.bscscan.com/address/0xfa01a74c4d4030404c00dbd5305527347667b880
(token cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78`, demo oracle
signer `0x150d39d6668087bedd324524c7215d1b7ef5e53A`). Scenario: SL trigger
100 / size 500, TP trigger 200 / size 300, cancel-demo 50 / 200, all escrowed
in real cUSDCMock via operator pull. Signed checks: SL @150 no-fire, @100
fire, @80 no-refire; TP @150 no-fire, @250 fire; cancel refunded 200. Every
check = **32 logs, 784,351–784,368 gas** (17-gas spread — fire vs no-fire
indistinguishable). Owner decryption afterwards: SL 100/500/direction=false/
everFired=true, TP 200/300/direction=true/everFired=true, cancel order
everFired=false, owner cUSDCMock balance exactly 100,000. Local gates:
**14/14** (`npm test`, Zama Hardhat FHEVM mock stack).

- Deploy v2: https://testnet.bscscan.com/tx/0xfd732171c2464be9b741b1acd9a21c413ed58443b70ba1ef20e98e0d1a4a9514
- Create SL (enc 100/500, escrow pull): https://testnet.bscscan.com/tx/0xaeecb73bed6adc09c463dafad4f7bfe960caf68c7548a003189e3e35cdee15fc
- Create TP (enc 200/300): https://testnet.bscscan.com/tx/0x9cb844bcb988e108f0f28d035c65d0b59ce74df43735da4313c466eaefb846e0
- Check SL @150 (no fire): https://testnet.bscscan.com/tx/0x43198b88c83941cf7c3c49299d61a8dc64ea97e42b19de81c3f89b4da39bdc22
- Check SL @100 (fires): https://testnet.bscscan.com/tx/0x2df0d56b18fec482b059f7c584a874d90e6f0eb1b82950385d4b3825d5a44d15
- Check TP @250 (fires): https://testnet.bscscan.com/tx/0x86bede6450a9f1442d235fea8cb0fb784693c3d26241fccfa823ba99ce112236
- Cancel refund: https://testnet.bscscan.com/tx/0x5337bd56c1c71469615d76b67e9b91e2869286a12ab9331c4e479dda254b7fed


### Honest limits

- **Addresses, timing, and token are public.** Owner/keeper addresses, the
  token and trigger contracts, check timing, and the public price in each
  check are visible. Only trigger, size, direction, payout, and fired state
  are confidential.
- **Oracle trust.** v1 used a keeper-supplied mock price. v2 uses a signed
  oracle (EIP-191 signature over `keccak256(abi.encode(chainId, contract, price, timestamp))`, verified on-chain against a rotatable `oracleSigner`; 300s staleness bound, 60s future-skew bound, per-order monotonic-timestamp replay guard; anyone can relay a signed price) — on testnet the signer is a demo key, so the
  trust assumption is "the demo signer reports honest prices," not a
  decentralised feed. A malicious price could force an early exit; it still
  cannot reveal trigger/size, and payout goes only to the owner. Production
  path: a signed/authenticated production feed with signer rotation (below),
  staleness bounds, and keeper rate limits — production path: authenticated multi-signer feed (e.g. threshold/median of signed prices) replacing the single demo signer, signer rotation via `setOracleSigner`, heartbeat/staleness bounds, and keeper rate limits; the on-chain digest format already binds chainId + contract + price + timestamp.
- **Demo oracle key is public by design in the deployed demo.** Repo
  source is key-free (`VITE_DEMO_ORACLE_KEY` build env, default empty);
  the deployed bundle is built with the throwaway testnet mock key set,
  so anyone can extract it from the public JS and sign demo prices.
  Bounded impact: the key is never funded and never reused on mainnet;
  a fake price can at most force an early exit, payout goes only to the
  order owner, and trigger/size/direction stay encrypted; the signer is
  rotatable on-chain (`setOracleSigner`) if abused.
- **Escrow token.** v2 escrows **real cUSDCMock** (ERC-7984,
  `0xbD875FBC6048461f703691793049Da082CeF9e78`, 6 decimals): the trader mints
  USDCMock from its public mock faucet, approves the exact amount, `wrap`s
  into cUSDCMock, `setOperator`s Ghostline for a bounded window, and
  `createOrder` pulls the encrypted size — payout is funded by the trader's
  own escrow. ERC-7984 operator approval is all-amount until expiry (no
  allowance amount in the standard), so the UI uses a short window; the
  pull is all-or-nothing (underfunded => effective size encrypted 0).
  `MockConfidentialToken` remains only for local tests/fallback. (v1 escrow
  was that mock, pre-funded; the trader did not deposit in v1.)
- **Gas cost per check.** v1 checks cost 561,959 gas (fire and no-re-fire
  identical); the first check cost 576,345 gas because the owner's balance
  handle was initialised on first credit — a uniformity leak in v1 that the
  full build addresses by pre-initialising/warming balances (encrypted-0
  warm-up credit at `createOrder`). Every check pays full FHE comparison +
  select + confidential-transfer gas even when nothing fires; that is the
  price of revealing nothing. v2 measured live: **784,351–784,368 gas per
  signed check, 32 logs every check** (17-gas spread across
  fire/no-fire/no-refire — indistinguishable).
- **Scope.** No partial fills, no multi-asset routing, single demo oracle
  signer on testnet. v2 scope: SL + TP (encrypted direction), cancel, public
  expiry, signed oracle, real cUSDCMock escrow. Prices are plain `uint64`
  whole dollars in the demo (trigger 100 = $100); production needs a
  fixed-point price convention agreed with the feed.
- **Testnet only.** No mainnet deployment, no real funds. Zama Protocol on
  BSC mainnet is planned for Q1 2027 per Zama.

### Mainnet readiness

- **Dependency:** Zama Protocol BSC mainnet launch (planned Q1 2027 per
  Zama's 15 Dec 2026 announcement). The contract targets the same
  `ZamaMultiChainConfig` surface used on BSC testnet; mainnet addresses and
  config must be re-verified against official docs at launch.
- **Oracle signer rotation:** production deployment needs a signer-rotation
  procedure (add/remove authorised price signers without redeploying),
  staleness/heartbeat bounds, and a fallback if the feed halts — rotation
  is implemented in v2 (`setOracleSigner`, contract-owner only,
  `OracleSignerUpdated` event) and staleness/future/replay bounds are
  enforced on-chain; multi-signer/threshold feed is the production step.
- **Audit needs:** independent audit of the trigger contract and escrow
  flows before any real funds; review of ACL grants on every handle, the
  reveal/finalise path, and keeper abuse cases (spam checks, griefing,
  price-timing). No audit has been performed for this hackathon build.
- **Economics:** keeper incentives to submit checks, and who pays check gas
  at mainnet prices, are open design items — v2 has no keeper fee: anyone can relay a signed price and pays the check gas; production options (order-funded keeper bounty paid on fire, keeper network, or trader-submitted checks) are open design items, since a per-check fee would need to not leak the fired bit.

### What's next

- Production signed price feed with signer rotation and staleness bounds.
- Mainnet deployment once Zama Protocol is live on BSC mainnet (Q1 2027),
  after audit.
- Partial fills, trailing triggers, multi-order positions, and a keeper-incentive design that pays for checks without leaking the fired bit.

## Submission fields checklist

- [ ] Title / tagline / track (above)
- [ ] Description (above, placeholders filled)
- [ ] Codebase repo: https://github.com/Velt89/ghostline (public; `.gitignore` verified — no keys)
- [ ] Live demo: https://ghostline-3ly.pages.dev (BSC testnet; pre-funded demo path verified
      in a fresh browser/wallet before submitting)
- [ ] Demo video: {{VIDEO_URL}} (script in `VIDEO_SCRIPT.md`; continuous
      live screen recording in the product, no slides)
- [ ] X thread: posted by the user personally from `X_THREAD.md` draft;
      link: {{X_THREAD_URL}}
- [ ] Contract addresses + proof links (v1 + v2 above; `PROOF.md` §7–§8)
- [ ] Team / builder profile fields: Filla Amer, GitHub Velt89 — confirm HackQuest builder profile fields at submission
- [ ] Final read-through: no placeholder remains, every number traces to
      `PROOF.md` / `deployment.json` / v2 deployment record

## Calendar plan

| Dates (WIB) | Focus |
|---|---|
| Dec 17–19 | Ghostline full build (contracts v2 + frontend + docs) |
| Dec 20–28 | Stellar build window |
| Dec 22, 17:00 | Zama workshop — fold guidance into docs/demo |
| Dec 29–31 | Fly build window |
| Jan 8 | Chroma |
| Early Jan | Ghostline polish + demo video recording |
| Before Jan 12 | **Safe-submit target** (ahead of Twilio Jan 12) |
| Jan 15, 23:59 UTC / Jan 16, 06:59 WIB | Hard deadline |

**Safe-submit recommendation:** submit by **Jan 11 WIB** at the latest —
after the early-January polish/video pass, before the Twilio window opens on
Jan 12, leaving ~4 days of buffer before the hard deadline for form issues,
demo downtime, or a re-record. Do not plan to use the final 48 hours.
