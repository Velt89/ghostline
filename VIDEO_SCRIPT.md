# Ghostline — 3-minute demo video script

**Ghostline — the stop-loss no one can hunt.**

Standard (non-negotiable): **continuous live screen recording inside the
product** — the real demo app and the real block explorer, actions performed
live on BSC testnet. No slides, no screenshots, no mockups, no screenshot
pans. If a step fails on camera, fix the cause and re-record the take; do not
edit around a broken flow.

v2 + frontend have landed; remaining `{{...}}` are only the demo/video URLs
filled at deploy/record time. Numbers below (trigger 100, size 500, checks
150/100/80) are the proven live v2 scenario (PROOF.md §8) — narration must
match what is on screen; update every line if recorded values differ.

## Pre-recording setup (do all of this before pressing record)

- [ ] Demo deployed and reachable at https://ghostline-3ly.pages.dev; v2 contracts live on BSC
      testnet (chain 97): Ghostline
      `0xfa01a74c4d4030404c00dbd5305527347667b880`, cUSDCMock
      `0xbD875FBC6048461f703691793049Da082CeF9e78`.
- [ ] Trader wallet funded with tBNB for gas + escrow token balance
      (Trader view: mint USDCMock → exact approve → wrap into cUSDCMock →
      time-boxed `setOperator`; fund at least the order size — escrow pull is
      all-or-nothing); wallet connected to BSC testnet, correct account
      selected, no other accounts visible that should not be on camera.
- [ ] Keeper/oracle path ready: signed-price demo signer running
      (Keeper view signs demo prices in-browser with the labelled testnet
      mock oracle key baked into the deployed demo bundle) and able to submit
      checks at 150, 100, and 80
      on cue. Dry-run the full sequence once off-camera on a throwaway
      order so no step is first-tried on the recorded take.
- [ ] A **second, pre-created order** ready for the take-profit / cancel
      quick cut (Scene 6), so that scene needs no setup on camera.
- [ ] Observer view ready in a second tab/window: BscScan testnet page for
      the trigger contract
      https://testnet.bscscan.com/address/0xfa01a74c4d4030404c00dbd5305527347667b880,
      signed out.
- [ ] Owner decryption path tested: the trader wallet can decrypt trigger,
      size, and balance in the demo UI (EIP-712 permit flow) without errors.
- [ ] Balance warm-up done if v2 requires it, so every check on camera has
      uniform shape/gas (v2 warm-up credit at createOrder; live checks
      measured 32 logs, 784,351–784,368 gas — PROOF.md §8).
- [ ] Screen clean: notifications off, no key files / seed phrases / private
      tabs visible, browser zoom set so values are readable, recording at
      full screen. Test microphone level with the actual narration lines.
- [ ] Explorer tabs pre-opened but **not** pre-loaded with the recorded
      order's results — the point is that everything happens live.

## Script

### 0:00–0:25 — Hook: the stop-hunting map

- **On screen:** Demo app Trader view (bottom nav: Trader / Keeper / Observer / Guide).
  Cursor rests; no clicking yet.
- **Narration:** "A public stop-loss is a map. Anyone can read your trigger
  price and your size, push the market into your stop, and trade against
  your forced exit. Ghostline keeps the exit encrypted — the market
  sees an order exists, and nothing else."
- **Action:** Click into the create-order view at the end of the line.

### 0:25–1:05 — Trader creates an encrypted stop-loss

- **On screen:** Create-order form. Type trigger **100**, size **500**,
  direction **stop-loss** (direction toggle; encrypted `ebool` on-chain). Submit; wallet confirmation;
  pending → confirmed state in the UI.
- **Narration:** "I create a stop-loss: trigger one hundred, size five
  hundred. Both values are encrypted in the browser before the transaction
  is sent — the plaintext never touches the chain. The contract stores
  encrypted handles, and only my wallet is allowed to decrypt them."
- **Action:** When confirmed, open the order detail view. Point the cursor
  at the encrypted handle fields in My Orders (public metadata only until
  owner decrypt).

### 1:05–1:35 — Observer view: handles only

- **On screen:** Switch to the signed-out BscScan tab. Open the create-order
  transaction. Scroll the input data: encrypted handles + proofs.
- **Narration:** "This is what everyone else sees. Addresses, timing, and
  encrypted handles. No trigger, no size, no direction. There is nothing
  here to hunt."
- **Action:** Switch back to the demo app, keeper/check view
  Keeper view.

### 1:35–2:15 — Keeper checks: identical-looking transactions

- **On screen:** Submit a check at price **150**. Wait for confirmation.
  Then submit a check at price **100**. Wait for confirmation. Open both
  transactions on BscScan side by side / in sequence.
- **Narration:** "A keeper submits a signed price check — an EIP-191 oracle signature the contract verifies on-chain, relayable by anyone.
  At one fifty, nothing should fire. At one hundred, the stop should fire.
  Watch the two transactions: same shape, same confidential transfer. The
  comparison happens entirely on encrypted values, and the payout is chosen
  with an encrypted select — zero before the trigger, the full size at the
  trigger. The keeper cannot tell which check fired. Neither can you,
  watching the explorer."
- **Action:** Highlight the identical event/log shape on both tx pages
  (both 32 logs; live v2 checks measured 784,351–784,368 gas). If gas differs between the two checks on the
  recorded take, do not claim identical gas — say "same shape" only, and
  note the warm-up state honestly in the submission text.

### 2:15–2:40 — Owner decrypts the payout

- **On screen:** Back in the demo as the trader. Click decrypt on the order
  / balance (Trader view decrypt, EIP-712 permit); sign the permit; values appear: trigger 100,
  size 500, confidential balance **500**.
- **Narration:** "Only the owner can decrypt. Trigger one hundred, size five
  hundred — and my confidential balance is exactly five hundred. Paid once,
  at the trigger. A third check below the trigger pays nothing more; the
  order fires exactly once."
- **Action:** Optionally submit the third check at **80** live here if time
  allows and re-decrypt to show the balance unchanged; otherwise state it
  as shown in the proof links. Prefer showing it live — it is the
  exactly-once evidence.

### 2:40–2:55 — Take-profit / cancel quick cut

- **On screen:** The pre-created second order. Show take-profit creation
  fields pre-filled (direction toggle = take-profit) and/or click cancel
  on the order; confirmation appears.
- **Narration:** "Take-profit is the mirrored comparison, same encryption.
  And an order can be cancelled before it fires — the escrow refunds to
  the owner, and cancel still works after expiry."
- **Action:** Keep this to one clean action. If cancel/take-profit is not
  in the shipped v2, cut this scene entirely — do not narrate unshipped
  features; give the time to Scene 5's third check instead.

### 2:55–3:00 — Architecture + honest limits close

- **On screen:** Demo app order view (stay in the product; no slide). Cursor
  idle.
- **Narration:** "Built on the Zama Protocol on BSC testnet: encrypted
  inputs, FHE comparison, ACL-gated decryption. Addresses and timing are
  public; the oracle signer is a demo key on testnet. Links and proof
  transactions are in the submission."
- **Action:** End recording on the live product view.

## Recording checklist

- [ ] One continuous take of live product + explorer; no slides/screenshots.
- [ ] Every number spoken matches the screen (100 / 500 / 150 / 100 / 80,
      balance 500) or the script was updated before recording.
- [ ] No private keys, seed phrases, key files, or unrelated accounts on
      screen at any frame; check the wallet popup frames before upload.
- [ ] Audio: narration clear over any background sound; re-record rather
      than publish muffled audio.
- [ ] Watch the full take once before upload: confirmations visible,
      decryption values readable, explorer pages actually loaded.
- [ ] Upload only after user approval of the cut; paste the final URL into
      `SUBMISSION.md` {{VIDEO_URL}} and `X_THREAD.md`.
