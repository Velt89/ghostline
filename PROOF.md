# Ghostline — proof slice evidence

> Historical rename note: sections below were originally recorded under the project name "Hidden Trigger" and have been renamed to **Ghostline** (user pick, 2026-12-17). Pre-rename contract deployments (v1/v2) are archived in `deployment-v1-pre-rename.json` / `deployment-v2-pre-rename.json`; the canonical Ghostline redeploy is recorded at the end of this file and in `deployment-v2.json`.

Date: 2026-12-17 (WIB). Scope: proof slice only. No HackQuest registration,
no submission, no X post, no mainnet, no user funds.

## 1. Research — Zama Protocol on BSC testnet (firsthand, official sources)

**Verdict: BSC testnet is really supported.** Not Sepolia-only.

- Zama announcement (15 Dec 2026): protocol live on BSC testnet, mainnet
  planned Q1 2027, hackathon track 10,000 cUSDT.
  https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem
- Official addresses (testnet core/apps):
  https://docs.zama.org/protocol/addresses/testnet/core.md
  https://docs.zama.org/protocol/addresses/testnet/apps.md
- Hardhat installation (versions + config):
  https://docs.zama.org/protocol/solidity-guides/hardhat/installation.md
- Public decryption flow:
  https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/public-decryption.md
- Chains/RPC table (@fhevm/forge):
  https://docs.zama.org/protocol/solidity-guides/foundry/reference/chains-and-rpc

### Versions (installed, from docs — note `latest` tags lag)

| Package | Installed | Note |
|---|---|---|
| `@fhevm/solidity` | 0.14.9 | npm `latest` is 0.13.4; docs say keep `^0.14` |
| `@fhevm/hardhat-plugin-v3` | 0.14.2 | Hardhat 3 plugin |
| `@fhevm/sdk` | 0.14.10 | low-level relayer SDK |
| `@zama-fhe/sdk` | 3.9.2 | high-level SDK, `bscTestnet` preset |
| `hardhat` | 3.25.0 | |
| `viem` | 2.58.13 | |
| solc | 0.8.27 | evm cancun |

API: `import {FHE, euint64, externalEuint64, ebool} from "@fhevm/solidity/lib/FHE.sol"`,
inherit `ZamaMultiChainConfig` (or `ZamaBscConfig`); `FHE.fromExternal`,
`FHE.ge(euint64,uint64)`, `FHE.select`, `FHE.and/or/not`,
`FHE.allow/allowThis/allowTransient`, `FHE.makePubliclyDecryptable` +
off-chain public decryption + `FHE.checkSignatures(handles, abi.encode(clear), proof)`.
Old Gateway/`requestDecryption` flow is gone (self-relaying since v0.9+).

### BSC testnet (chain 97) addresses — docs + installed SDK + on-chain code check

| Contract | Address |
|---|---|
| ACL | `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36` |
| FHEVM Executor (coprocessor) | `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08` |
| InputVerifier | `0xDd378841F0125656b97818d9d371e1027Df4c424` |
| KMSVerifier | `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` |
| ProtocolConfig | `0xC320dd3d4e15D8E4c20dff42fE09Aa936A88b3ED` |
| Wrappers Registry | `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43` |
| cUSDCMock | `0xbD875FBC6048461f703691793049Da082CeF9e78` |
| USDCMock (underlying) | `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` |

Cross-checks performed:
- `@fhevm/solidity@0.14.9` `ZamaConfig._getBscTestnetConfig()` (chainid 97)
  contains the same ACL/Executor/KMSVerifier addresses as the docs.
- `@zama-fhe/sdk@3.9.2` `bscTestnet` preset: id 97, gatewayChainId 10901,
  relayer `https://relayer.testnet.zama.org`, network
  `https://bsc-testnet.bnbchain.org`, same ACL/KMS/InputVerifier/registry.
- `@fhevm/sdk` `bscTestnet` chain preset: same contracts + relayer.
- Live RPC (`https://bsc-testnet.bnbchain.org`, chainId 97, block 148926918):
  code present at ACL/Executor/Registry/cUSDCMock/USDCMock;
  `cUSDCMock` name "Confidential USDC (Mock)", symbol `cUSDCMock`, 6 decimals;
  `USDCMock` name "USD Coin (Mock)", symbol `USDCMock`, 6 decimals.

## 2. Scaffold

```
ghostline/
  contracts/Ghostline.sol        encrypted trigger+size, keeper check, FHE-select payout, owner-only reveal
  contracts/MockConfidentialToken.sol ERC-7984-style mock (encrypted balances/amounts)
  test/Ghostline.ts              proof gates (official Hardhat FHEVM cleartext/mock stack)
  scripts/make-deployer.ts           fresh testnet-only deployer + recoverability check
  scripts/deploy-bsc-testnet.ts      ONE batched deploy+demo run (chain-97 guarded)
  hardhat.config.ts  README.md  PROOF.md
```

Design note (stronger than the original sketch): checks do **not** publicly
decrypt anything. `payout = FHE.select(active AND price<=trigger, size, 0)`
and the same confidential transfer runs on every check, so keeper/observer
learn nothing — not even the fired bit. Public reveal of the cumulative
`everFired` bit is owner-only and optional (exit receipt), via
`makePubliclyDecryptable` → `decryptPublicBoolWithSignatures` →
`finalizeReveal`/`checkSignatures`, with replay guard.

## 3. Local mock FHE tests

Command: `npx hardhat test test/Ghostline.ts`

```
Compiled 1 Solidity file with solc 0.8.27 (evm target: cancun)
Running node:test tests

  Ghostline proof slice
    ✔ setup: fund escrow (mock) and create encrypted order
    ✔ owner can decrypt trigger and size
    ✔ non-owner cannot decrypt trigger or size
    ✔ price above trigger: no fire, payout 0, keeper learns nothing
    ✔ price at trigger: fires, encrypted payout equals size
    ✔ second check below trigger cannot re-fire
    ✔ only owner can reveal fired bit; checkSignatures callback records it

  7 passing (7 nodejs)
```

Scenario: trigger 100, size 500. Check @150 → payout 0, still active, keeper
decrypt of fired-bit rejected, nothing publicly revealed. Check @100 → payout
500 to owner confidential balance. Check @80 → balance unchanged (exactly once).
One real bug found+fixed during the slice: reveal originally used per-check
`lastFired` (overwritten false by the post-fire check); now cumulative
`everFired`.

Caveat: local stack is Zama's official cleartext/mock FHEVM (real ACL/handle
semantics, no real ciphertext/KMS). Live relayer/KMS path is only proven by
the testnet run below.

## 4. BSC testnet deploy attempt

> **Superseded:** §§4–6 record the pre-funding state (0 tBNB, no live txs).
> The deployer was funded and both the v1 (§7) and v2 (§8) live runs
> passed — read §§4–6 as history only, not current status.

- Fresh testnet-only deployer created, key in `.deployer-key` (0600, gitignored),
  recoverability verified by re-deriving address from stored file:
  `0xFc3197259a1Eb802BfBB23547BE9990fe0514FB0`
  Explorer: https://testnet.bscscan.com/address/0xFc3197259a1Eb802BfBB23547BE9990fe0514FB0
- Balance: **0 tBNB**. Deploy script run: stopped at funding gate, exit 2,
  **no transaction sent**:
  `BLOCKER: insufficient tBNB. Fund the deployer from a BSC testnet faucet, then re-run this one script.`
- Faucet gate (researched 2026-12-17): official BNB Chain faucet gives
  0.3 tBNB/24h but requires the RECEIVING wallet to hold >=0.002 BNB on BSC
  mainnet (anti-bot). Fresh deployer holds 0 mainnet BNB, and funding it on
  mainnet would break the zero-mainnet/zero-user-funds boundary, so this
  route is blocked for an autonomous run. Alternatives (QuickNode/Chainstack)
  similarly require mainnet balance and/or API key signup. Relayer host
  https://relayer.testnet.zama.org is alive (JSON 404 on `/` = service up).
  Unblock options for user (testnet only): (a) claim faucet to own eligible
  address then send ~0.05 tBNB to deployer, (b) send tBNB from any existing
  BSC-testnet balance to deployer. Then: `npm run deploy:testnet` (one run).

## 5. Observer view

Local/testnet-design level (no live txs yet): observer sees deployer/owner/
keeper addresses, token+trigger contracts, timing, public mock price per
check, and encrypted handles. Trigger, size, payout amount and fired bit are
not readable; check txs are identical in shape whether they fire or not.
Explorer evidence pending funded deploy.

## 6. Recommendation

GO for full build, conditional on live testnet run — local gates 7/7, BSC testnet support verified firsthand.
Remaining proof risk is exactly the live path: relayer input encryption,
coprocessor execution on chain 97, KMS public decryption. That needs
~0.01 tBNB (testnet gas price read 0.1 gwei; bytecode 4.2KB+7.2KB) in the deployer above, then one script run.

## 7. LIVE BSC testnet run (2026-12-17, chain 97) — PASSED

User sent 0.2 tBNB to the deployer. Two script runs, all hashes honest:
run 1 deployed both contracts + funded escrow, then FHE client creation
failed (`Chain 97 has no KMSGeneration contract... set options.keyVerification`);
run 2 reused those contracts (no redeploy) with `keyVerification` = Sepolia
fhevm chain + read-only Sepolia RPC (multichain design: KMSGeneration lives
on Ethereum; no Sepolia tx/funds), encrypted via relayer, created order,
checked 150/100/80.

Contracts:
- MockConfidentialToken: https://testnet.bscscan.com/address/0xd55dea68a77dc24418757f52456185f03932d767
- Ghostline: https://testnet.bscscan.com/address/0xc8ec4641270e2e6c31ca962fd6ec17343839c5f5
- Deployer/owner/keeper: https://testnet.bscscan.com/address/0xFc3197259a1Eb802BfBB23547BE9990fe0514FB0

Transactions (all success, value 0):
| Step | Tx | Gas |
|---|---|---|
| deployToken | https://testnet.bscscan.com/tx/0x2dddd2deda9003070444afc6ff5b690df32cc7149b9d552c1c559b0af6915b2c | 780,333 |
| deployTrigger | https://testnet.bscscan.com/tx/0x124b839cb72b362b8d1167451e3ddc3376fdc5e842725a3fbf9f46396ac06e89 | 1,434,997 |
| fundEscrow mintPlain 10,000 | https://testnet.bscscan.com/tx/0xf8026365513603bc9d1510654958599eed77c78084fc545a5217bf570c7fcd2b | 150,298 |
| createOrder (enc trigger/size) | https://testnet.bscscan.com/tx/0x8eb22030430b8062eee23a4d41612990f6b60c4d8ae866348402583188d779e2 | 795,686 |
| check @150 (above trigger) | https://testnet.bscscan.com/tx/0x2aa1616adddb8cf4fdd50f7ea606fada00a78adb1d17c1fdd73c1559dabbc47b | 576,345 |
| check @100 (at trigger, fires) | https://testnet.bscscan.com/tx/0x8e14663ca736b689d3ecdc8122d32e504af12bd6c8186bf757a5cb36cd0cde17 | 561,959 |
| check @80 (below, no re-fire) | https://testnet.bscscan.com/tx/0x04d304d40c1580c26a2ff0fe978fe2328885342fe2ec5edd96ed78dabd6c2ef4 | 561,959 |

Total gas 4,861,577; total cost 0.0004861577 tBNB at 0.1 gwei;
deployer remaining 0.1995138423 tBNB.

On-chain verification (`scripts/verify-live.ts`, read-only + owner
user-decryption via EIP-712 permit, relayer/KMS):
- orderMeta: owner=deployer, lastPublicPrice=80, checkCount=3, exists=true, firedRevealed=false
- DECRYPTED triggerPrice = 100; size = 500; active = false; everFired = true
- DECRYPTED owner confidential token balance = 500 exactly
  (paid once at @100; @150 paid encrypted 0; @80 did not re-pay)
- Escrow balance handle: owner decryption REJECTED
  (`AclUserDecryptionError`, ACL'd to trigger contract) — ACL works live.

Observer view (from RPC receipts/calldata): public sees addresses, contract
addresses, timing/blocks, check calldata = selector+orderId+public price
(68 bytes), createOrder calldata = encrypted handles + input proofs
(708 bytes), and FHE/ACL event logs with handles only. Trigger, size,
payout and fired bit are not readable. Fire (@100) and no-re-fire (@80)
checks are identical in gas (561,959) and log shape (21 logs). Honest
nuance: first check (@150) used 576,345 gas / 20 logs — owner balance
handle initialization on first credit, not the fired bit; full build should
pre-initialize/warm balances so every check is uniform.

Updated recommendation: **GO for full build.** Live relayer encryption,
coprocessor FHE comparison/select/transfer on chain 97, ACL, and KMS user
decryption all proven end-to-end. Remaining full-build work: cUSDCMock
escrow/operator flow, signed-oracle keeper, take-profit mirror,
cancel/expiry, uniform-check warm-up, multi-view frontend, demo/submission.

## 8. v2 full build — real cUSDCMock, signed oracle, SL/TP/cancel/expiry (2026-12-17)

### 8.1 cUSDCMock research verdict: REAL token is workable end-to-end

Firsthand evidence (docs + on-chain + verified source):

- Official docs list cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78`
  with underlying USDCMock `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` on
  BSC testnet: https://docs.zama.org/protocol/addresses/testnet/apps.md
- On-chain reads (chain 97): cUSDCMock is a 212-byte UUPS proxy
  (EIP-1967 impl `0xc2200ccdb8900a7678f0223528536332c2496795`, 22,346 bytes);
  name "Confidential USDC (Mock)", symbol `cUSDCMock`, 6 decimals,
  `underlying()` = USDCMock above, `rate()` = 1, `supportsInterface(0x01ffc9a7)`
  = true, `confidentialBalanceOf(fresh)` = zero handle, `isOperator(self,self)`
  = true. All ERC-7984 selectors present in impl bytecode:
  `confidentialTransfer(address,bytes32[,bytes])`,
  `confidentialTransferFrom(address,address,bytes32[,bytes])`,
  `setOperator(address,uint48)`, `isOperator`, `confidentialBalanceOf`,
  `wrap(address,uint256)`, `unwrap(...)`.
- Sourcify exact_match for both proxy (matchId 59941291) and impl
  (59941298). Verified source = OpenZeppelin confidential-contracts 0.5.3
  `ERC7984Upgradeable` + wrapper. Semantics read from that source:
  `confidentialTransferFrom(from,to,euint64)` requires
  `isOperator(from,msg.sender)` + `FHE.isAllowed(amount,msg.sender)`,
  returns ACTUAL transferred (all-or-nothing: full amount or encrypted 0
  on insufficient balance, `transferred = select(success, amount, 0)`),
  ACLs transferred to from/to/token + transient msg.sender.
  `wrap(to,amount)` pulls underlying via SafeERC20 (approve first), mints
  `amount/rate` confidential. So Ghostline escrow pull + payout via
  `confidentialTransfer` is fully compatible.
- Funding path: USDCMock `mint(address,uint256)` is a public mock faucet —
  `simulateContract` from the fresh deployer succeeded (no owner gate);
  `mint(uint256)`/`faucet()`/`claim()` revert (absent). USDCMock itself is
  NOT Sourcify-verified (match null), so mint openness rests on simulation
  + the live mint tx below, not source. No blocker; mock fallback kept
  behind the same `IConfidentialToken` interface for local tests.

### 8.2 Contracts v2

- `contracts/Ghostline.sol` — constructor(token, oracleSigner);
  contractOwner-rotatable oracle (`setOracleSigner`, event);
  `createOrder(encTrigger, encSize, encDirection ebool, expiry)` pulls
  escrow via operator `confidentialTransferFrom`, effective size = actual
  transferred, encrypted-0 warm-up credit; `check(orderId, price,
  timestamp, signature)` EIP-191 signed digest binding
  chainId+contract+price+timestamp, 300s staleness / 60s future /
  per-order monotonic replay guards, FHE
  `crossed=select(isTP, price>=trigger, trigger>=price)`,
  `fired=active AND crossed AND notExpired`, same transfer every check,
  minimal `Checked` event; `cancel` refund select(active,size,0), works
  after expiry/fire (pays 0); owner-only reveal kept; views incl.
  `directionHandle`, `orderMeta(owner,expiry,lastPublicPrice,
  lastCheckTimestamp,checkCount,exists,firedRevealed)`, `priceDigest`.
- `contracts/IConfidentialToken.sol` — ERC-7984 subset both tokens satisfy.
- `contracts/MockConfidentialToken.sol` — extended with
  setOperator/isOperator/confidentialTransferFrom + all-or-nothing actual
  amounts, mirroring cUSDCMock semantics.
- `CONTRACT_API.md` — frozen ABI + signing format + demo oracle signer
  `0x150d39d6668087bedd324524c7215d1b7ef5e53A` (testnet mock, never funded;
  key `.demo-oracle-key` 0600 gitignored).

### 8.3 Local tests (mock FHE stack): 14/14

`npx hardhat test test/Ghostline.ts` — SL no-fire/fire/no-refire,
cancel-after-fire pays 0, TP no-fire/fire, cancel refund + double-cancel 0,
expiry check pays 0 + cancel-after-expiry refunds, bad signature rejected,
stale rejected, replayed timestamp rejected, non-owner decrypt rejected
(trigger/size/direction/everFired), owner decrypt ok, escrow pull via
operator + create without operator reverts, underfunded pull => effective
size 0, owner-only reveal + replay rejected, oracle rotation owner-only.
Uniform shape in mock: check logs 31/31/31 identical; gas
1,398,896 / 1,480,470 / 1,398,879 (5.8% mock-only spread from trivial-0
handle ACL reuse in the cleartext mock — live numbers below are the
authoritative uniformity measure).

### 8.4 LIVE BSC testnet v2 run — PASSED (real cUSDCMock)

One batched script `scripts/deploy-v2.ts` (chain-97 guard, simulate before
every broadcast, stop on revert), 14 txs all success, value 0.
Ghostline v2: https://testnet.bscscan.com/address/0x81ace0e0c363715e20904309cb5bb2449605eaa7
Token: real cUSDCMock (above). Full record: `deployment-v2.json`.

| Step | Tx | Gas | Logs |
|---|---|---|---|
| deployTriggerV2 | https://testnet.bscscan.com/tx/0xfd732171c2464be9b741b1acd9a21c413ed58443b70ba1ef20e98e0d1a4a9514 | 2,183,728 | 0 |
| mintUSDCMock 100,000 | https://testnet.bscscan.com/tx/0x573518ada27739c6f79311e92c56e0caf78f6ac11e37580ffeed4f197f2ff2d6 | 52,575 | 1 |
| approve exact 100,000 | https://testnet.bscscan.com/tx/0x468c66a76746819c279c3af79b67b2b846cd345a3a50a435f5ea773ba418e6e4 | 46,892 | 1 |
| wrap to cUSDC | https://testnet.bscscan.com/tx/0x5d443b93b7ad4dfc9c2c967335cecbb892dbaae7ee90534cf09c181309a2f36c | 374,961 | 16 |
| setOperator (1d) | https://testnet.bscscan.com/tx/0x986eb6b1e7779c9d45f4db3fd34d0275cb0ce089153f71dae0315b6b1e4cfb9d | 51,210 | 1 |
| create SL 100/500 | https://testnet.bscscan.com/tx/0xaeecb73bed6adc09c463dafad4f7bfe960caf68c7548a003189e3e35cdee15fc | 1,747,979 | 50 |
| create TP 200/300 | https://testnet.bscscan.com/tx/0x9cb844bcb988e108f0f28d035c65d0b59ce74df43735da4313c466eaefb846e0 | 1,722,578 | 49 |
| create cancel-demo 50/200 | https://testnet.bscscan.com/tx/0xf759990dfc78f7a92bebb8ad31c5f978d563a60c58a38964069d55344f75e0f8 | 1,722,554 | 49 |
| check SL @150 no-fire | https://testnet.bscscan.com/tx/0x43198b88c83941cf7c3c49299d61a8dc64ea97e42b19de81c3f89b4da39bdc22 | 784,368 | 32 |
| check SL @100 FIRE | https://testnet.bscscan.com/tx/0x2df0d56b18fec482b059f7c584a874d90e6f0eb1b82950385d4b3825d5a44d15 | 784,351 | 32 |
| check SL @80 no-refire | https://testnet.bscscan.com/tx/0xb659a42ef264cdc7ab7274db492174c724ad00f273052bb51f05f8e01a916fe6 | 784,368 | 32 |
| check TP @150 no-fire | https://testnet.bscscan.com/tx/0x544f5e6205bb98bbbcbee14170fc3f99bcd9a308320f1350083df3972d7cf761 | 784,351 | 32 |
| check TP @250 FIRE | https://testnet.bscscan.com/tx/0x86bede6450a9f1442d235fea8cb0fb784693c3d26241fccfa823ba99ce112236 | 784,351 | 32 |
| cancel refund | https://testnet.bscscan.com/tx/0x5337bd56c1c71469615d76b67e9b91e2869286a12ab9331c4e479dda254b7fed | 500,417 | 20 |

Uniformity (live): every signed check = 32 logs; gas 784,351–784,368
(17-gas spread, fire vs no-fire indistinguishable; warm-up removed the
v1 first-check delta). tBNB spent 0.0012324683, remaining 0.198281374.

Owner-decrypt verification (permit/KMS, same run): SL trigger 100, size
500, direction false, active false, everFired true; TP trigger 200, size
300, direction true, active false, everFired true; cancel order trigger
50, size 200, direction false, active false, everFired false; owner cUSDC
balance = 100,000 exactly (100,000 wrapped − 1,000 escrowed + 500 SL payout
+ 300 TP payout + 200 cancel refund). Exactly-once payout, TP mirror,
cancel refund, and real-cUSDC escrow all proven live.

Honest limits unchanged: demo oracle is a single labelled mock signer
(rotatable); ERC-7984 operator approval is all-amount until expiry;
underfunded escrow pull yields effective size 0; addresses/timing/expiry/
public price visible; BSC mainnet Zama planned Q1 2027.

## 9. Rename to Ghostline + canonical redeploy (2026-12-17)

User picked the one-word name **Ghostline** — "The stop-loss no one can hunt."
Folder moved to `~/workspace/hackathons/ghostline/` (old path kept as symlink),
contract renamed `Ghostline.sol`, tests re-run **14/14 passing**, and the
contract redeployed to BSC testnet (chain 97) as the canonical deployment.
Pre-rename deployments are archived in `deployment-v1-pre-rename.json` and
`deployment-v2-pre-rename.json` (historical, superseded).

- **Ghostline (canonical):** https://testnet.bscscan.com/address/0xfa01a74c4d4030404c00dbd5305527347667b880
- Token: real cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78`

| Step | Tx | Gas | Logs |
|---|---|---|---|
| deployTriggerV2 | https://testnet.bscscan.com/tx/0xcfe3bd3591ba4b1aead3ed71d59eda5e58e686ba57bdd25455d0437a735de965 | 2183728 | 0 |
| mintUSDCMock | https://testnet.bscscan.com/tx/0x7f504355df5fbe650dd34c2869eae4bb514fec8747cd800f6fc61834ed5ccf60 | 52575 | 1 |
| approveUSDCMockExact | https://testnet.bscscan.com/tx/0xe7eea3a042acde760948aff2ff06cca3baaf2b84ce60e6a09c44c4c0a717c98e | 46892 | 1 |
| wrapToCUSDC | https://testnet.bscscan.com/tx/0x156c4119e0d750cb2c12cf5e24d9743062be6620dbe91772b89621cc5c6a7571 | 349560 | 15 |
| setOperator | https://testnet.bscscan.com/tx/0xe0944f7e9c2b68462550b219b76045194f99296cc4c81d50a145d3b757a49eb4 | 51198 | 1 |
| createSL_100_500 | https://testnet.bscscan.com/tx/0x9d966e4168783beeb2fd4b88a871abeaed21546b45dadb9524d6f1421ff2da1e | 1747955 | 50 |
| createTP_200_300 | https://testnet.bscscan.com/tx/0xe6aaae10964c2b749e3411b90535d26511f19b042ac2d658d9dbf5cf819c6046 | 1722554 | 49 |
| createCancel_50_200 | https://testnet.bscscan.com/tx/0x2b700b050b9792fd9a81f4c187ba51957420c6efda023da682ed9771c239d4f8 | 1722566 | 49 |
| checkSL_150_nofire | https://testnet.bscscan.com/tx/0x2c0ff9f5b09d553c950f1d457b30d1527234f3bec251167b7e684adbb0e90a03 | 784344 | 32 |
| checkSL_100_fire | https://testnet.bscscan.com/tx/0x528b166f879656190686c121a1a6623201cce55520a149c3c17894df3c954658 | 784351 | 32 |
| checkSL_80_norefire | https://testnet.bscscan.com/tx/0x6c7a332c34d597635462590651b61dc18ca7e855031a4b85d85796363882bb1a | 784368 | 32 |
| checkTP_150_nofire | https://testnet.bscscan.com/tx/0xd7fef26b8b1388625f7d928e4bdd16acfa915149ea19abac2c0aa7a551e436d8 | 784351 | 32 |
| checkTP_250_fire | https://testnet.bscscan.com/tx/0xbfcb2795b1ad7ea0b3c22d63358f6eab4a47b61b152deb98a882e1fa0d193a12 | 784368 | 32 |
| cancelOrder_refund | https://testnet.bscscan.com/tx/0x8354bda39d7db75d4c2b83b95bd7b65c18799c5e3d629c3833414f23a06df94b | 500417 | 20 |

Checks uniform: 32 logs each, gas 784,344–784,368 (fire vs no-fire spread
within 24 gas). Owner-decrypted: SL 100/500/inactive/everFired, TP
200/300/inactive/everFired, cancel 50/200/inactive/never-fired, owner cUSDC
balance **200,000** (prior 100,000 + newly wrapped 100,000 − 1,000 escrow +
500 + 300 + 200 payouts/refund). tBNB spent 0.0012299227, remaining
0.1970514513. Repo to create: `Velt89/ghostline`; demo project: `ghostline`
(Vercel scope re-auth still pending).
