// Read-only verification of the live BSC testnet deployment + owner
// user-decryption via EIP-712 permit. No transactions sent.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, formatEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet as fhevmBscTestnet, sepolia as fhevmSepolia } from "@fhevm/sdk/chains";
import { createFhevmClient, setFhevmRuntimeConfig, hasFhevmRuntimeConfig } from "@fhevm/sdk/viem";

const dep = JSON.parse(readFileSync(new URL("../deployment.json", import.meta.url), "utf8"));
const RPC = dep.rpc;
const key = readFileSync(new URL("../.deployer-key", import.meta.url), "utf8").trim() as `0x${string}`;
const account = privateKeyToAccount(key);
const chain = { id: 97, name: "BNB Smart Chain Testnet", nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } } as const;
const publicClient = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ account, chain, transport: http(RPC) });
if ((await publicClient.getChainId()) !== 97) throw new Error("not chain 97");
console.log("deployer", account.address, "tBNB remaining", formatEther(await publicClient.getBalance({ address: account.address })));

const art = (n: string) => JSON.parse(readFileSync(new URL(`../artifacts/contracts/${n}.sol/${n}.json`, import.meta.url), "utf8"));
const trig = art("Ghostline"), tok = art("MockConfidentialToken");
const read = (address: string, abi: any, functionName: string, args: any[] = []) =>
  publicClient.readContract({ address: address as `0x${string}`, abi, functionName, args } as any);

console.log("orderMeta", await read(dep.trigger, trig.abi, "orderMeta", [1n]));
const handles: Record<string, string> = {};
for (const fn of ["triggerHandle", "sizeHandle", "activeHandle", "lastFiredHandle", "everFiredHandle"])
  handles[fn] = (await read(dep.trigger, trig.abi, fn, [1n])) as string;
handles.ownerBalance = (await read(dep.token, tok.abi, "confidentialBalanceOf", [account.address])) as string;
handles.escrowBalance = (await read(dep.token, tok.abi, "confidentialBalanceOf", [dep.trigger])) as string;
console.log("handles (public, ciphertext refs only)", handles);

let totalGas = 0n, totalCost = 0n;
for (const [label, hash] of Object.entries(dep.txs)) {
  const r = await publicClient.getTransactionReceipt({ hash: hash as `0x${string}` });
  const tx = await publicClient.getTransaction({ hash: hash as `0x${string}` });
  const cost = r.gasUsed * r.effectiveGasPrice;
  totalGas += r.gasUsed; totalCost += cost;
  console.log(label, r.status, "block", r.blockNumber.toString(), "gas", r.gasUsed.toString(),
    "cost tBNB", formatEther(cost), "to", tx.to, "value", tx.value.toString(),
    "calldataBytes", (tx.input.length - 2) / 2, "logs", r.logs.length,
    "logTopics", r.logs.map((l) => l.topics[0]?.slice(0, 10)).join(","));
}
console.log("TOTAL gas", totalGas.toString(), "cost tBNB", formatEther(totalCost));

// Owner user-decryption (permit flow)
if (!hasFhevmRuntimeConfig()) setFhevmRuntimeConfig({});
const sepoliaRpc = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
const sepoliaChain = { id: 11155111, name: "Sepolia", nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [sepoliaRpc] } } } as const;
const sepoliaClient = createPublicClient({ chain: sepoliaChain, transport: http(sepoliaRpc) });
const fhevm: any = createFhevmClient({ publicClient, chain: fhevmBscTestnet as any,
  options: { keyVerification: { chain: fhevmSepolia as any, client: sepoliaClient as any } } });
await fhevm.ready;
const transportKeyPair = await fhevm.generateTransportKeyPair();
const signedPermit = await fhevm.signDecryptionPermit({
  contractAddresses: [dep.trigger, dep.token],
  startTimestamp: Math.floor(Date.now() / 1000),
  durationSeconds: 86400,
  signerAddress: account.address,
  signer: account,
  transportKeyPair,
});
const pairs = [
  { label: "triggerPrice (expect 100)", encryptedValue: handles.triggerHandle, contractAddress: dep.trigger },
  { label: "size (expect 500)", encryptedValue: handles.sizeHandle, contractAddress: dep.trigger },
  { label: "active (expect false)", encryptedValue: handles.activeHandle, contractAddress: dep.trigger },
  { label: "everFired (expect true)", encryptedValue: handles.everFiredHandle, contractAddress: dep.trigger },
  { label: "owner token balance (expect 500)", encryptedValue: handles.ownerBalance, contractAddress: dep.token },
  // escrow balance deliberately omitted: ACL'd to trigger contract, owner
  // decryption is rejected (AclUserDecryptionError) — verified 2026-12-17.
];
const clear = await fhevm.decryptValuesFromPairs({
  pairs: pairs.map(({ encryptedValue, contractAddress }) => ({ encryptedValue, contractAddress })),
  transportKeyPair, signedPermit,
});
pairs.forEach((p, i) => console.log("DECRYPTED", p.label, "=", String((clear[i] as any).value), "type", (clear[i] as any).type));
process.exit(0);
