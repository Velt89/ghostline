// ─────────────────────────────────────────────────────────────────────────────
// Ghostline — ALL chain configuration lives in this file (+ abi.ts).
// Coordinator: after the v2 deploy, swap the values marked TODO and rebuild.
// Nothing else in the app hard-codes an address, RPC, or key.
// ─────────────────────────────────────────────────────────────────────────────

export const CHAIN = {
  id: 97,
  name: "BNB Smart Chain Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrl: "https://bsc-testnet.bnbchain.org",
  explorerUrl: "https://testnet.bscscan.com",
} as const;

/** Ghostline v2 (deployment-v2.json, BSC testnet). */
export const TRIGGER_ADDRESS =
  "0xfa01a74c4d4030404c00dbd5305527347667b880" as `0x${string}`;

/** Escrow token: Zama cUSDCMock on BSC testnet (ERC-7984 wrapper, 6dp). */
export const TOKEN_ADDRESS =
  "0xbD875FBC6048461f703691793049Da082CeF9e78" as `0x${string}`;
export const TOKEN_SYMBOL = "cUSDCMock";
export const TOKEN_DECIMALS = 6;

/** Demo oracle signer baked into Ghostline v2 (testnet mock). */
export const ORACLE_SIGNER_ADDRESS =
  "0x150d39d6668087bedd324524c7215d1b7ef5e53A" as `0x${string}`;

/** Underlying USDCMock (public faucet mint + wrap into cUSDCMock). */
export const UNDERLYING_ADDRESS =
  "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC" as `0x${string}`;
export const UNDERLYING_SYMBOL = "USDCMock";

/**
 * ⚠️⚠️ TESTNET MOCK DEMO ORACLE KEY — PUBLIC BY DESIGN IN THE DEPLOYED DEMO ⚠️⚠️
 *
 * Repo source is KEY-FREE: this reads `VITE_DEMO_ORACLE_KEY` from the build
 * environment and defaults to "" (demo signing disabled; paste-signed-payload
 * relay mode still works). The deployed demo bundle is built with the env var
 * set, so the throwaway testnet mock key IS present in the public JS bundle —
 * anyone can extract it. That is intentional and bounded:
 *  - the key is a testnet-only mock, never funded, never reused on mainnet;
 *  - it can only sign demo prices for the Keeper view; a fake price can at
 *    most force an early exit, and payout goes only to the order owner —
 *    it cannot reveal trigger/size/direction or divert funds;
 *  - the signer is rotatable on-chain (`setOracleSigner`, contract-owner
 *    only), so a compromised/abused demo signer can be replaced without
 *    redeploying.
 * NEVER set this env var to a key that holds funds or is used anywhere else.
 */
export const DEMO_ORACLE_PRIVATE_KEY =
  (import.meta.env.VITE_DEMO_ORACLE_KEY as string | undefined) ?? "";

/**
 * Price scale: plain uint64 whole dollars (CONTRACT_API.md demo unit —
 * trigger 100 means $100). If the demo moves to fixed-point, change here.
 */
export const PRICE_DECIMALS = 0;

/**
 * Sepolia read-only RPC for FHE key verification (PROOF.md §7 quirk):
 * chain 97 has no KMSGeneration contract; the SDK verifies KMS keys against
 * the Ethereum testnet that hosts it. Read-only — no Sepolia tx/funds.
 */
export const SEPOLIA_RPC_URL = "https://ethereum-sepolia-rpc.publicnode.com";

/**
 * Log-scan RPC. The default bnbchain.org endpoint rejects eth_getLogs
 * ("limit exceeded" even for a 1-block range, verified 2026-12-17), so
 * event scans go to PublicNode (CORS-open, ~10k-block spans) in chunks.
 */
export const LOG_RPC_URL = "https://bsc-testnet-rpc.publicnode.com";
/** How far back the Observer event scan looks (blocks, chunked). */
export const LOG_SCAN_BLOCKS = 60_000n;

/**
 * tBNB faucets (gas money — separate from the in-app USDCMock test-USDC
 * faucet below). Official BNB Chain faucet first; alternatives as listed in
 * BNB Chain docs: https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/
 * Official faucet: 0.3 tBNB/day, receiving wallet must hold >= 0.002 BNB
 * on BSC mainnet.
 */
export const TBNB_FAUCETS = [
  { label: "Official BNB Chain faucet ↗", url: "https://www.bnbchain.org/en/testnet-faucet", primary: true },
  { label: "QuickNode ↗", url: "https://faucet.quicknode.com/binance-smart-chain/bnb-testnet", primary: false },
  { label: "Chainstack ↗", url: "https://faucet.chainstack.com/bnb-testnet-faucet", primary: false },
] as const;

export const explorerTx = (hash: string) => `${CHAIN.explorerUrl}/tx/${hash}`;
export const explorerAddress = (addr: string) =>
  `${CHAIN.explorerUrl}/address/${addr}`;
