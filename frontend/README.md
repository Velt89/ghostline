# Ghostline — frontend

Confidential stop-loss / take-profit on Zama FHE, BSC testnet (chain 97).
Multi-view app (Trader / Keeper / Observer / Guide), mobile-first, dark.
No long single page: bottom nav on phones, top nav on desktop.

## Run / build

```bash
npm install
npm run dev      # local dev server
npm run build    # tsc + vite build -> dist/ (static, deploy anywhere)
npm run preview  # serve the production build
```

Stack: Vite + React 19 + TypeScript + viem + `@fhevm/sdk` 0.14.10
(the low-level relayer SDK proven live in `../PROOF.md` §7;
`@zama-fhe/sdk` is the ERC-7984 token wrapper and does not expose
arbitrary-contract input encryption). The FHE SDK + TFHE/TKMS WASM is
lazy-loaded on first encrypt/decrypt, so first paint stays lean.
No external fonts/CDN — system fonts only, builds offline after install.

## Config swap (coordinator)

All chain config is isolated in two files:

- `src/config.ts` — chain, RPCs, `TRIGGER_ADDRESS`, `TOKEN_ADDRESS`
  (cUSDCMock), `UNDERLYING_ADDRESS` (USDCMock), `ORACLE_SIGNER_ADDRESS`,
  `DEMO_ORACLE_PRIVATE_KEY`, price decimals, log-scan RPC/window.
- `src/abi.ts` — Ghostline v2 ABI (exact per `../CONTRACT_API.md`),
  ERC-7984 token + underlying subsets, direction encoding
  (`ebool`: true = take-profit, false = stop-loss).

Current values point at the live v2 deployment
(`../deployment-v2.json`): Ghostline
`0xfa01a74c4d4030404c00dbd5305527347667b880`, demo oracle signer
`0x150d39d6668087bedd324524c7215d1b7ef5e53A`.

**Demo oracle key:** repo source is key-free — `DEMO_ORACLE_PRIVATE_KEY`
reads `import.meta.env.VITE_DEMO_ORACLE_KEY ?? ""`. The deployed demo
bundle is built with that env var set from the throwaway testnet mock
key file, so the key is public by design in the bundle (never funded,
never reused on mainnet; a fake signed price can at most force an early
exit to the order owner; signer rotatable via `setOracleSigner`).
Without the env var, demo signing is disabled and paste-signed-payload
relay mode is the keeper path. Never set it to a funded key.

## Views

- **Trader** — fund escrow (mint USDCMock → exact approve → wrap into
  cUSDCMock, decrypt confidential balance), time-boxed `setOperator`,
  create order (trigger/size/direction encrypted in-browser via Zama
  relayer), My Orders with owner-only EIP-712-permit decryption,
  cancel, two-step reveal-fired (makePubliclyDecryptable → KMS public
  decrypt → `finalizeReveal`).
- **Keeper** — pick an order, sign a demo price with the mock oracle
  (digest = `keccak256(abi.encode(chainId, trigger, price, timestamp))`,
  EIP-191 — exact `priceDigest` scheme) or relay a pasted signed payload;
  shows last public price / check count. Prices are whole dollars.
- **Observer** — no wallet needed. Live public data from RPC: orders,
  truncated ciphertext handles, recent events, and the
  "sees / cannot see" panel. Event scans use a chunked `eth_getLogs`
  against PublicNode (`LOG_RPC_URL`) because the default bnbchain.org
  endpoint rejects `eth_getLogs` outright (verified 2026-12-17).
- **Guide** — how it works, confidentiality design, honest limits
  (public metadata, mock oracle, testnet), mainnet readiness, links.

## FHE notes

- Encryption: `encryptValue` bound to (Ghostline, user) —
  `euint64` trigger, `euint64` size (cUSDC 6dp base units), `ebool`
  direction. Isolated in `src/fhe.ts`.
- User decryption: transport key pair + EIP-712 permit signed by the
  injected wallet; ACL rejects non-owners.
- Sepolia quirk (PROOF.md §7): chain 97 has no KMSGeneration contract,
  so the SDK verifies KMS keys against Sepolia via a read-only RPC
  (`SEPOLIA_RPC_URL`). No Sepolia transactions or funds.
- Escrow is all-or-nothing: if the confidential balance is below the
  order size, the effective size is 0 — the UI warns to fund first.

## QA

Local `qa/` holds desktop (1280×900) and phone (390×844) screenshots of all
four views against the live v2 contract. Note: this VM's Chrome cannot
egress through the proxy directly, so screenshots were taken with a
local RPC forwarder mapping the two RPC hostnames to 127.0.0.1 — the
data shown is real chain data (orders #1–#3), the transport shim is
QA-only, not part of the app, and not committed to the repo (binary screenshots; snapshot push is UTF-8 only).
