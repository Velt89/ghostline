// ─────────────────────────────────────────────────────────────────────────────
// Demo-oracle price signing (Keeper view).
//
// ⚠️ TESTNET MOCK ONLY. The demo oracle is a throwaway key (config.ts
// DEMO_ORACLE_PRIVATE_KEY) so judges can run a keeper check end-to-end.
// Production would use an authenticated price feed (e.g. a signed
// Chainlink/Pyth payload); the contract only trusts oracleSigner().
//
// Signature scheme (CONTRACT_API.md, exact — matches priceDigest view):
//   digest = keccak256(abi.encode(chainId, ghostline, price, timestamp))
//   signature = EIP-191 personal_sign(digest) by the oracle key
// One signature is reusable across orders; guards: timestamp within
// [-300s, +60s] and strictly after the order's lastCheckTimestamp.
// ─────────────────────────────────────────────────────────────────────────────
import { encodeAbiParameters, keccak256, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CHAIN, DEMO_ORACLE_PRIVATE_KEY, TRIGGER_ADDRESS } from "./config";

export const demoOracleConfigured = () =>
  /^0x[0-9a-fA-F]{64}$/.test(DEMO_ORACLE_PRIVATE_KEY);

export function demoOracleAddress(): string | null {
  if (!demoOracleConfigured()) return null;
  return privateKeyToAccount(DEMO_ORACLE_PRIVATE_KEY as Hex).address;
}

export async function signDemoPrice(
  price: bigint,
  timestamp: bigint,
): Promise<Hex> {
  if (!demoOracleConfigured())
    throw new Error(
      "Demo oracle key not configured (config.ts DEMO_ORACLE_PRIVATE_KEY). Use paste-signed-payload relay mode instead.",
    );
  const account = privateKeyToAccount(DEMO_ORACLE_PRIVATE_KEY as Hex);
  const digest = keccak256(
    encodeAbiParameters(
      [
        { type: "uint256" }, { type: "address" },
        { type: "uint64" }, { type: "uint64" },
      ],
      [BigInt(CHAIN.id), TRIGGER_ADDRESS, price, timestamp],
    ),
  );
  return account.signMessage({ message: { raw: digest } });
}
