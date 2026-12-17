# Ghostline — X thread draft (for the user to post personally)

**Ghostline — the stop-loss no one can hunt.**

> DRAFT ONLY. This is never posted by the agent and X is never logged into
> from here. The user reviews, fills `{{PLACEHOLDERS}}`, and posts it
> himself. Handles/tags marked `{{HANDLE}}` are unverified — confirm the
> exact official handles before posting; do not guess them.
> Every number below traces to `PROOF.md` §7–§8 / `deployment-v2.json`
> (live BSC testnet runs, 2026-12-17).

---

**1/**
A public stop-loss is a map for stop-hunters.

Anyone can read your trigger price and your size, push the market into your
stop, and trade against your forced exit.

I built Ghostline: confidential stop-loss / take-profit on BNB Chain,
powered by {{ZAMA_HANDLE}} FHE. 🧵

**2/**
How it works:

• Trigger price, size, and direction are encrypted before they touch the
  chain
• A keeper submits a price check
• The contract compares price vs. trigger entirely on encrypted values
• Payout is picked with an encrypted select: 0 before the trigger, full
  size at the trigger

**3/**
The key detail: every check runs the same confidential transfer.

Fire and no-fire checks look identical on-chain. The keeper cannot tell
which check fired. Neither can anyone watching the explorer — not the
trigger, not the size, not even the fired bit.

Demo: https://ghostline-3ly.pages.dev
Video: {{VIDEO_URL}}

**4/**
Proof, live on BSC testnet (chain 97):

Encrypted trigger 100, size 500. Checks at 150 / 100 / 80.
Owner decryption after: balance exactly 500 — paid once at the trigger,
encrypted 0 before it, no re-pay after.

Create order: https://testnet.bscscan.com/tx/0x8eb22030430b8062eee23a4d41612990f6b60c4d8ae866348402583188d779e2
Check @100 (fires): https://testnet.bscscan.com/tx/0x8e14663ca736b689d3ecdc8122d32e504af12bd6c8186bf757a5cb36cd0cde17

v2 (real cUSDCMock escrow, signed oracle): SL 100/500 + TP 200/300 +
cancel-refund, every check 32 logs / 784,351–784,368 gas.
Contract: https://testnet.bscscan.com/address/0xfa01a74c4d4030404c00dbd5305527347667b880
Check SL @100 (fires): https://testnet.bscscan.com/tx/0x2df0d56b18fec482b059f7c584a874d90e6f0eb1b82950385d4b3825d5a44d15

**5/**
Confidentiality design:

• Encrypted inputs with proofs, bound to contract + sender
• No branching on secrets — comparison, select, and active flag all run on
  ciphertexts
• Handles ACL'd to the contract and the owner only; the keeper gets no
  decryption rights
• Public reveal of the fired bit is owner-only, KMS-signature-verified
  on-chain

**6/**
Honest limits:

• Addresses, timing, and token are public — amounts and trigger are not
• Testnet oracle signer is a labelled demo key (EIP-191 signed prices,
  rotatable signer, staleness + replay guards on-chain); production needs
  a multi-signer feed
• Escrow: real cUSDCMock (ERC-7984), pulled via operator approval;
  operator approval is all-amount until expiry, so use a short window
• Every check pays full FHE gas (v2 live: 784,351–784,368 gas/check,
  32 logs, fire = no-fire shape) — that is the price of revealing nothing
• Testnet only, no real funds

**7/**
What's next:

• Production signed price feed + signer rotation
• Audit before any real funds
• Mainnet when {{ZAMA_HANDLE}} Protocol launches on BSC mainnet (planned
  Q1 2027)
• Partial fills, trailing triggers, multi-order positions, and a keeper-incentive design that pays for checks without leaking the fired bit

Code: https://github.com/Velt89/ghostline

**8/**
Built for the BNB Chain Privacy Hackathon, Zama track {{HACKQUEST_HANDLE}}
{{BNB_CHAIN_HANDLE}}.

If your exit is public, it is a target. Encrypt the trigger.

{{HACKATHON_HASHTAGS}}
