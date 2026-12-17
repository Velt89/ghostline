// ONE batched run: deploy MockConfidentialToken + Ghostline to BSC
// TESTNET (chain 97) and run the live demo sequence. Testnet-only deployer
// from ./.deployer-key (0600). Refuses any other chain. Prints tx hashes +
// explorer links; writes deployment.json. No mainnet, no user funds.
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, formatEther, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet as fhevmBscTestnet, sepolia as fhevmSepolia } from "@fhevm/sdk/chains";
import { createFhevmClient, setFhevmRuntimeConfig, hasFhevmRuntimeConfig } from "@fhevm/sdk/viem";

const RPC = process.env.BSC_TESTNET_RPC ?? "https://bsc-testnet.bnbchain.org";
const EXPLORER = "https://testnet.bscscan.com";
const key = readFileSync(new URL("../.deployer-key", import.meta.url), "utf8").trim() as `0x${string}`;
const account = privateKeyToAccount(key);

const chain = {
  id: 97,
  name: "BNB Smart Chain Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
} as const;

const publicClient = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ account, chain, transport: http(RPC) });

const chainId = await publicClient.getChainId();
if (chainId !== 97) throw new Error(`refusing: chainId ${chainId} != 97`);
const balance = await publicClient.getBalance({ address: account.address });
console.log("deployer", account.address, "tBNB", formatEther(balance));
if (balance < parseEther("0.005")) {
  console.log("BLOCKER: insufficient tBNB. Fund the deployer from a BSC testnet faucet, then re-run this one script.");
  process.exit(2);
}

function artifact(name: string) {
  const p = new URL(`../artifacts/contracts/${name}.sol/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(p, "utf8"));
}
const txs: Record<string, string> = {};
async function send(label: string, hash: `0x${string}`) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  txs[label] = hash;
  console.log(label, receipt.status, `${EXPLORER}/tx/${hash}`, "gas", receipt.gasUsed.toString());
  if (receipt.status !== "success") throw new Error(`${label} reverted`);
  return receipt;
}

const tokenArt = artifact("MockConfidentialToken");
const triggerArt = artifact("Ghostline");

// Reuse path: TOKEN_ADDRESS/TRIGGER_ADDRESS env reuses a prior partial run
// (escrow already funded); PRIOR_TXS is a JSON map merged into deployment.json.
if (process.env.PRIOR_TXS) Object.assign(txs, JSON.parse(process.env.PRIOR_TXS));
let token = process.env.TOKEN_ADDRESS as `0x${string}` | undefined;
let trigger = process.env.TRIGGER_ADDRESS as `0x${string}` | undefined;
if (token && trigger) {
  console.log("reusing token", `${EXPLORER}/address/${token}`);
  console.log("reusing trigger", `${EXPLORER}/address/${trigger}`);
} else {
  const tokenHash = await wallet.deployContract({ abi: tokenArt.abi, bytecode: tokenArt.bytecode });
  const tokenReceipt = await send("deployToken", tokenHash);
  token = tokenReceipt.contractAddress!;
  console.log("token", `${EXPLORER}/address/${token}`);

  const triggerHash = await wallet.deployContract({
    abi: triggerArt.abi,
    bytecode: triggerArt.bytecode,
    args: [token],
  });
  const triggerReceipt = await send("deployTrigger", triggerHash);
  trigger = triggerReceipt.contractAddress!;
  console.log("trigger", `${EXPLORER}/address/${trigger}`);

  await send("fundEscrow", await wallet.writeContract({
    address: token, abi: tokenArt.abi, functionName: "mintPlain", args: [trigger, 10_000n],
  }));
}

// Encrypt trigger=100, size=500 for this contract + deployer (owner).
if (!hasFhevmRuntimeConfig()) setFhevmRuntimeConfig({});
// Chain 97 has no KMSGeneration: SDK requires keyVerification against the
// Ethereum chain that holds it (Sepolia for testnets), read-only RPC only.
const sepoliaRpc = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
const sepoliaChain = {
  id: 11155111,
  name: "Sepolia",
  nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [sepoliaRpc] } },
} as const;
const sepoliaClient = createPublicClient({ chain: sepoliaChain, transport: http(sepoliaRpc) });
const fhevm = createFhevmClient({
  publicClient,
  chain: fhevmBscTestnet as any,
  options: { keyVerification: { chain: fhevmSepolia as any, client: sepoliaClient as any } },
});
await (fhevm as any).ready;
console.log("fhevm client methods:", Object.keys(fhevm as any).join(","));

const enc = async (value: bigint) =>
  (fhevm as any).encryptValue({
    value: { type: "euint64", value },
    contractAddress: trigger,
    userAddress: account.address,
  });
const encTrigger = await enc(100n);
const encSize = await enc(500n);
console.log("encrypted inputs ready (handles only):", encTrigger, encSize);

await send("createOrder", await wallet.writeContract({
  address: trigger, abi: triggerArt.abi, functionName: "createOrder",
  args: [
    encTrigger.encryptedValue,
    encTrigger.inputProof,
    encSize.encryptedValue,
    encSize.inputProof,
  ],
}));
await send("checkAbove150", await wallet.writeContract({
  address: trigger, abi: triggerArt.abi, functionName: "check", args: [1n, 150n],
}));
await send("checkAt100", await wallet.writeContract({
  address: trigger, abi: triggerArt.abi, functionName: "check", args: [1n, 100n],
}));
await send("checkAgain80", await wallet.writeContract({
  address: trigger, abi: triggerArt.abi, functionName: "check", args: [1n, 80n],
}));

const meta = await publicClient.readContract({
  address: trigger, abi: triggerArt.abi, functionName: "orderMeta", args: [1n],
});
console.log("orderMeta (public view):", meta);

writeFileSync(
  new URL("../deployment.json", import.meta.url),
  JSON.stringify({ chainId: 97, rpc: RPC, deployer: account.address, token, trigger, txs, explorer: EXPLORER }, null, 2),
);
console.log("wrote deployment.json");
process.exit(0); // SDK/rpc connections otherwise keep event loop alive
