// Create (once) a fresh BSC-TESTNET-ONLY deployer, store key 0600, verify
// recoverability by re-reading the file and re-deriving the address.
// Prints address only — never the key.
import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createPublicClient, http, formatEther } from "viem";

const KEY_PATH = new URL("../.deployer-key", import.meta.url).pathname;
const RPC = process.env.BSC_TESTNET_RPC ?? "https://bsc-testnet.bnbchain.org";

if (!existsSync(KEY_PATH)) {
  const key = generatePrivateKey();
  writeFileSync(KEY_PATH, key + "\n", { mode: 0o600 });
  chmodSync(KEY_PATH, 0o600);
  console.log("created fresh testnet-only deployer key file (0600)");
} else {
  console.log("deployer key file already exists, reusing");
}

// Recoverability check: re-read from disk, re-derive.
const key = readFileSync(KEY_PATH, "utf8").trim() as `0x${string}`;
const account = privateKeyToAccount(key);
const again = privateKeyToAccount(readFileSync(KEY_PATH, "utf8").trim() as `0x${string}`);
if (account.address !== again.address) throw new Error("recoverability check FAILED");
console.log("recoverability: OK (address re-derived from stored key file)");
console.log("deployer address:", account.address);

const client = createPublicClient({ transport: http(RPC) });
const chainId = await client.getChainId();
const balance = await client.getBalance({ address: account.address });
console.log("rpc:", RPC, "chainId:", chainId);
console.log("tBNB balance:", formatEther(balance));
if (chainId !== 97) throw new Error("RPC is not BSC testnet (97) — refusing");
