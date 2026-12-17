// ─────────────────────────────────────────────────────────────────────────────
// FHE encryption / decryption — isolated behind this module.
//
// Uses @fhevm/sdk (the low-level relayer SDK) — the exact stack proven live
// on BSC testnet in PROOF.md §7 (encryptValue → createOrder, EIP-712 permit
// user-decryption, ACL rejection for non-owners). @zama-fhe/sdk is the
// high-level ERC-7984 token wrapper; it does not expose arbitrary-contract
// input encryption, so the low-level SDK is the right tool here.
//
// The SDK (incl. TFHE/TKMS WASM) is dynamically imported on first use so it
// never blocks first paint and stays out of the initial bundle.
// ─────────────────────────────────────────────────────────────────────────────
import { createPublicClient, http, type Address, type WalletClient } from "viem";
import { publicClient } from "./chain";
import { SEPOLIA_RPC_URL, TRIGGER_ADDRESS } from "./config";
import { encodeDirection, type Direction } from "./abi";

/* eslint-disable @typescript-eslint/no-explicit-any */
type FhevmClient = any;

let clientPromise: Promise<FhevmClient> | null = null;

export function getFhevmClient(): Promise<FhevmClient> {
  if (!clientPromise) {
    clientPromise = (async () => {
      const [{ bscTestnet, sepolia }, viemSdk] = await Promise.all([
        import("@fhevm/sdk/chains"),
        import("@fhevm/sdk/viem"),
      ]);
      if (!viemSdk.hasFhevmRuntimeConfig()) viemSdk.setFhevmRuntimeConfig({});
      // PROOF.md §7 quirk: chain 97 has no KMSGeneration contract, so KMS
      // key verification runs against Sepolia (read-only RPC, no funds/tx).
      const sepoliaChain = {
        id: 11155111,
        name: "Sepolia",
        nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
        rpcUrls: { default: { http: [SEPOLIA_RPC_URL] } },
      } as const;
      const sepoliaClient = createPublicClient({
        chain: sepoliaChain,
        transport: http(SEPOLIA_RPC_URL),
      });
      const client = viemSdk.createFhevmClient({
        publicClient: publicClient as any,
        chain: bscTestnet as any,
        options: {
          keyVerification: { chain: sepolia as any, client: sepoliaClient as any },
        },
      });
      await client.ready;
      return client;
    })().catch((e) => {
      clientPromise = null; // allow retry after a transient relayer failure
      throw e;
    });
  }
  return clientPromise;
}

export interface EncryptedInput {
  encryptedValue: `0x${string}`;
  inputProof: `0x${string}`;
}

export type EncryptStage = "keys" | "sealing";

/**
 * Start loading the SDK + WASM + FHE keys in the background (Trader mount),
 * so tapping "Encrypt & create" doesn't pay the full cold-start. Measured
 * 2026-12-17: client ready alone took ~12s; first proof also fetches the
 * ~4.6MB CRS from the relayer.
 */
export function warmFhevm(): void {
  void getFhevmClient().catch(() => { /* surfaced for real on encrypt */ });
}

const ENCRYPT_TIMEOUT_MS = 120_000;

function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(
          `${what} timed out after ${Math.round(ms / 1000)}s — the Zama relayer ` +
          `did not answer. Nothing was sent and no money moved. Check your ` +
          `connection and tap Retry.`,
        )),
        ms,
      ),
    ),
  ]);
}

/**
 * Encrypt trigger + size + direction for createOrder (browser-side).
 *
 * ONE batched encryptValues request with a single shared input proof
 * (verified on-chain by simulation 2026-12-17: same proof passed for all
 * three handles). The old code made 3 sequential encryptValue requests;
 * each relayer proof takes ~19s, so users stared at a spinner for ~72s+
 * before the wallet even opened. Batched: one proof, ~20s warm.
 */
export async function encryptOrderInputs(
  triggerPrice: bigint,
  size: bigint,
  direction: Direction,
  userAddress: Address,
  onStage?: (stage: EncryptStage) => void,
): Promise<{ trigger: EncryptedInput; size: EncryptedInput; direction: EncryptedInput }> {
  onStage?.("keys");
  const fhevm = await withTimeout(getFhevmClient(), ENCRYPT_TIMEOUT_MS, "Loading encryption keys");
  onStage?.("sealing");
  const r: any = await withTimeout(
    fhevm.encryptValues({
      values: [
        { type: "euint64", value: triggerPrice },
        { type: "euint64", value: size },
        { type: "ebool", value: encodeDirection(direction) },
      ],
      contractAddress: TRIGGER_ADDRESS,
      userAddress,
    }),
    ENCRYPT_TIMEOUT_MS,
    "Sealing your order",
  );
  const proof = r.inputProof as `0x${string}`;
  const [trigger, sizeEnc, directionEnc] = (r.encryptedValues as string[]).map(
    (encryptedValue) => ({ encryptedValue: encryptedValue as `0x${string}`, inputProof: proof }),
  );
  return { trigger, size: sizeEnc, direction: directionEnc };
}

export interface DecryptedOrder {
  triggerPrice: bigint;
  size: bigint;
  isTakeProfit: boolean;
  active: boolean;
  everFired: boolean;
}

/**
 * Owner user-decryption via EIP-712 permit. The wallet signs the permit;
 * the KMS only releases values the ACL grants to this owner. A non-owner
 * gets an ACL rejection from the relayer (proven live, PROOF.md §7).
 */
export async function decryptOrderForOwner(
  handles: { trigger: string; size: string; direction: string; active: string; everFired: string },
  owner: Address,
  wallet: WalletClient,
): Promise<DecryptedOrder> {
  const fhevm = await getFhevmClient();
  const transportKeyPair = await fhevm.generateTransportKeyPair();
  // Adapt the injected wallet to the SDK's signer shape (signTypedData).
  const signer = {
    address: owner,
    signTypedData: (args: any) =>
      wallet.signTypedData({ account: owner, ...args } as any),
    signMessage: (args: any) =>
      wallet.signMessage({ account: owner, ...args } as any),
  };
  const signedPermit = await fhevm.signDecryptionPermit({
    contractAddresses: [TRIGGER_ADDRESS],
    startTimestamp: Math.floor(Date.now() / 1000),
    durationSeconds: 86400,
    signerAddress: owner,
    signer,
    transportKeyPair,
  });
  const pairs = [handles.trigger, handles.size, handles.direction, handles.active, handles.everFired].map(
    (encryptedValue) => ({ encryptedValue, contractAddress: TRIGGER_ADDRESS }),
  );
  const clear = await fhevm.decryptValuesFromPairs({
    pairs,
    transportKeyPair,
    signedPermit,
  });
  return {
    triggerPrice: BigInt(clear[0].value),
    size: BigInt(clear[1].value),
    isTakeProfit: Boolean(clear[2].value),
    active: Boolean(clear[3].value),
    everFired: Boolean(clear[4].value),
  };
}

/**
 * Public decryption of the everFired bit after revealFired() made it
 * publicly decryptable. Returns the clear value + KMS proof to relay into
 * finalizeReveal(orderId, fired, decryptionProof).
 */
export async function publicDecryptFired(
  everFiredHandle: string,
): Promise<{ fired: boolean; decryptionProof: `0x${string}` }> {
  const fhevm = await getFhevmClient();
  const r = await fhevm.decryptPublicValuesWithSignatures({
    encryptedValues: [everFiredHandle],
  });
  return {
    fired: Boolean(r.clearValues[0].value),
    decryptionProof: r.checkSignaturesArgs.decryptionProof as `0x${string}`,
  };
}

/** Owner-decrypt the cUSDCMock confidential balance handle. */
export async function decryptTokenBalance(
  balanceHandle: string,
  tokenAddress: Address,
  owner: Address,
  wallet: WalletClient,
): Promise<bigint> {
  const fhevm = await getFhevmClient();
  const transportKeyPair = await fhevm.generateTransportKeyPair();
  const signer = {
    address: owner,
    signTypedData: (args: any) =>
      wallet.signTypedData({ account: owner, ...args } as any),
    signMessage: (args: any) =>
      wallet.signMessage({ account: owner, ...args } as any),
  };
  const signedPermit = await fhevm.signDecryptionPermit({
    contractAddresses: [tokenAddress],
    startTimestamp: Math.floor(Date.now() / 1000),
    durationSeconds: 86400,
    signerAddress: owner,
    signer,
    transportKeyPair,
  });
  const clear = await fhevm.decryptValuesFromPairs({
    pairs: [{ encryptedValue: balanceHandle, contractAddress: tokenAddress }],
    transportKeyPair,
    signedPermit,
  });
  return BigInt(clear[0].value);
}
