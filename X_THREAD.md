# Ghostline — X thread (FREE account version)

**Ghostline — the stop-loss no one can hunt.**

> For the user to post personally. Agent never logs into X.
> **Free account instructions:** no Pro / article needed. Post **1/** first,
> then reply to your own post with **2/**, reply to that with **3/**, and so
> on — that makes a thread. Pin post 1/ to your profile when done.
> Replace `{{VIDEO_URL}}` with the real video link before posting.
> Handles verified 2026-12-17 from Zama's official Season 6 page
> (zama.org): tag `@zama` and `@BNBCHAIN`, hashtag `#ZamaDeveloperProgram`.
> (Older `@zama_fhe` is superseded — do not use.)
> Every post below is ≤280 characters counting each URL as 23 (X t.co),
> script-verified. Counts shown under each post.

---

```
1/ A public stop-loss is a map for hunters. Anyone can see your exit price and size, push price into it, and trade against you.

I built Ghostline: a sealed stop-loss / take-profit on BNB Chain, powered by @zama FHE. 🧵
```
_218/280 characters_

```
2/ How it works, in plain words:

Your trigger price, size, and direction are locked (encrypted) before they go on-chain.

A checker submits the public price. The contract compares it with your locked trigger — without unlocking it.
```
_232/280 characters_

```
3/ Every check looks the same from outside.

Price above your stop? Sealed payout of 0.
Price hits your stop? Sealed payout of your full size.

Watchers can't tell which check fired. Not even the checker.
```
_204/280 characters_

```
4/ Example: Maya sets a stop at $100 for 500.

Check at $150 → nothing, sealed 0.
Check at $100 → fires once, sealed 500 paid.
Check at $80 → nothing again.

Her stop was never visible. That's the point.
```
_203/280 characters_

```
5/ Proof, live on BSC testnet (practice network, fake money):

Try it: https://ghostline-3ly.pages.dev
Contract: https://testnet.bscscan.com/address/0xfa01a74c4d4030404c00dbd5305527347667b880
```
_128/280 characters_

```
6/ The firing check, on the explorer. Fire and no-fire checks have the same shape: 32 logs, near-identical gas.

https://testnet.bscscan.com/tx/0x528b166f879656190686c121a1a6623201cce55520a149c3c17894df3c954658
```
_136/280 characters_

```
7/ Honest limits: your wallet address and timing are public. Your trigger, size, and direction are not.

Testnet only, fake money, demo price signer clearly labelled. Production needs a real signed price feed + audit.
```
_217/280 characters_

```
8/ Built for newbies too: faucet links, a step-by-step guide, and a worked example inside the demo. No crypto words without an explanation.

Video: {{VIDEO_URL}}
Code: https://github.com/Velt89/ghostline
```
_201/280 characters_

```
9/ Built for the BNB Chain Privacy Hackathon, Zama track. @zama @BNBCHAIN #ZamaDeveloperProgram

If your exit is public, it's a target. Seal the trigger.

Ghostline — the stop-loss no one can hunt.
```
_197/280 characters_
