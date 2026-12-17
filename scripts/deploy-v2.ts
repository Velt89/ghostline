// ONE batched run: deploy Ghostline v2 to BSC TESTNET (chain 97) wired
// to REAL cUSDCMock (ERC-7984), fund via USDCMock public mock mint ->
// approve exact -> wrap -> setOperator -> create SL/TP/cancel orders ->
// signed-oracle checks -> cancel -> owner-decrypt verification.
// Testnet-only deployer (.deployer-key) + demo oracle (.demo-oracle-key,
// signs only, never funded). Refuses any other chain. Simulates every
// contract call before broadcast; stops on revert. Writes
// deployment-v2.json incrementally. No mainnet, no user funds.
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, http, formatEther, parseEther, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet as fhevmBscTestnet, sepolia as fhevmSepolia } from "@fhevm/sdk/chains";
import { createFhevmClient, setFhevmRuntimeConfig, hasFhevmRuntimeConfig } from "@fhevm/sdk/viem";

const RPC = process.env.BSC_TESTNET_RPC ?? "https://bsc-testnet.bnbchain.org";
const EXPLORER = "https://testnet.bscscan.com";
const CUSDC = "0xbD875FBC6048461f703691793049Da082CeF9e78" as const;
const USDCMOCK = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC" as const;

const account = privateKeyToAccount(readFileSync(new URL("../.deployer-key", import.meta.url), "utf8").trim() as `0x${string}`);
const oracle = privateKeyToAccount(readFileSync(new URL("../.demo-oracle-key", import.meta.url), "utf8").trim() as `0x${string}`);

const chain = { id: 97, name: "BNB Smart Chain Testnet", nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } } as const;
const publicClient = createPublicClient({ chain, transport: http(RPC) });
const wallet = createWalletClient({ account, chain, transport: http(RPC) });

if ((await publicClient.getChainId()) !== 97) throw new Error("refusing: not chain 97");
const startBalance = await publicClient.getBalance({ address: account.address });
console.log("deployer", account.address, "tBNB", formatEther(startBalance));
console.log("demo oracle (mock, unfunded)", oracle.address);
if (startBalance < parseEther("0.01")) { console.log("BLOCKER: insufficient tBNB"); process.exit(2); }

const erc20Abi = parseAbi([
  "function name() view returns (string)", "function symbol() view returns (string)",
  "function decimals() view returns (uint8)", "function balanceOf(address) view returns (uint256)",
  "function mint(address,uint256)", "function approve(address,uint256) returns (bool)",
]);
const cusdcAbi = parseAbi([
  "function name() view returns (string)", "function symbol() view returns (string)",
  "function decimals() view returns (uint8)", "function underlying() view returns (address)",
  "function rate() view returns (uint256)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
  "function isOperator(address,address) view returns (bool)",
  "function setOperator(address,uint48)", "function wrap(address,uint256) returns (bytes32)",
]);
const read = (address: string, abi: any, functionName: string, args: any[] = []) =>
  publicClient.readContract({ address: address as `0x${string}`, abi, functionName, args } as any);

console.log("cUSDCMock", await read(CUSDC, cusdcAbi, "name"), await read(CUSDC, cusdcAbi, "symbol"),
  "decimals", await read(CUSDC, cusdcAbi, "decimals"), "underlying", await read(CUSDC, cusdcAbi, "underlying"),
  "rate", String(await read(CUSDC, cusdcAbi, "rate")));
if ((await read(CUSDC, cusdcAbi, "underlying") as string).toLowerCase() !== USDCMOCK.toLowerCase())
  throw new Error("cUSDCMock underlying mismatch");

const triggerArt = JSON.parse(readFileSync(new URL("../artifacts/contracts/Ghostline.sol/Ghostline.json", import.meta.url), "utf8"));

const out: any = {
  chainId: 97, rpc: RPC, explorer: EXPLORER, deployer: account.address,
  demoOracleSigner: oracle.address, token: CUSDC, tokenSymbol: "cUSDCMock (real ERC-7984, BSC testnet)",
  underlying: USDCMOCK, trigger: null, txs: {}, checks: [], decrypted: {},
  startedAt: new Date().toISOString(),
};
const save = () => writeFileSync(new URL("../deployment-v2.json", import.meta.url), JSON.stringify(out, null, 2));
save();

async function send(label: string, hash: `0x${string}`) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  out.txs[label] = { hash, explorer: `${EXPLORER}/tx/${hash}`, gasUsed: receipt.gasUsed.toString(), logs: receipt.logs.length, status: receipt.status, block: receipt.blockNumber.toString() };
  save();
  console.log(label, receipt.status, `${EXPLORER}/tx/${hash}`, "gas", receipt.gasUsed.toString(), "logs", receipt.logs.length);
  if (receipt.status !== "success") throw new Error(`${label} reverted`);
  return receipt;
}
// Simulate (eth_call) first; broadcast only if simulation succeeds.
async function call(label: string, address: string, abi: any, functionName: string, args: any[]) {
  await publicClient.simulateContract({ address: address as `0x${string}`, abi, functionName, args, account } as any);
  return send(label, await wallet.writeContract({ address: address as `0x${string}`, abi, functionName, args } as any));
}

// 1. Deploy Ghostline v2 (token = real cUSDCMock, oracle = demo signer)
const deployReceipt = await send("deployTriggerV2", await wallet.deployContract({
  abi: triggerArt.abi, bytecode: triggerArt.bytecode, args: [CUSDC, oracle.address],
}));
const trigger = deployReceipt.contractAddress!;
out.trigger = trigger; out.triggerExplorer = `${EXPLORER}/address/${trigger}`; save();
console.log("Ghostline v2", out.triggerExplorer);
console.log("on-chain token()", await read(trigger, triggerArt.abi, "token"),
  "oracleSigner()", await read(trigger, triggerArt.abi, "oracleSigner"));

// 2. Fund: mint USDCMock (public mock faucet) -> approve exact -> wrap
const FUND = 100_000n;
await call("mintUSDCMock", USDCMOCK, erc20Abi, "mint", [account.address, FUND]);
console.log("USDCMock balance", String(await read(USDCMOCK, erc20Abi, "balanceOf", [account.address])));
await call("approveUSDCMockExact", USDCMOCK, erc20Abi, "approve", [CUSDC, FUND]);
await call("wrapToCUSDC", CUSDC, cusdcAbi, "wrap", [account.address, FUND]);
console.log("cUSDC balance handle", await read(CUSDC, cusdcAbi, "confidentialBalanceOf", [account.address]));

// 3. Operator approval for escrow pull (1 day window)
const until = Math.floor(Date.now() / 1000) + 86_400;
await call("setOperator", CUSDC, cusdcAbi, "setOperator", [trigger, until]);
console.log("isOperator(deployer, trigger)", await read(CUSDC, cusdcAbi, "isOperator", [account.address, trigger]));

// 4. FHE client (Sepolia keyVerification quirk, PROOF §7 — read-only)
if (!hasFhevmRuntimeConfig()) setFhevmRuntimeConfig({});
const sepoliaRpc = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
const sepoliaChain = { id: 11155111, name: "Sepolia", nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [sepoliaRpc] } } } as const;
const sepoliaClient = createPublicClient({ chain: sepoliaChain, transport: http(sepoliaRpc) });
const fhevm: any = createFhevmClient({ publicClient, chain: fhevmBscTestnet as any,
  options: { keyVerification: { chain: fhevmSepolia as any, client: sepoliaClient as any } } });
await fhevm.ready;
const enc = (type: string, value: any) =>
  fhevm.encryptValue({ value: { type, value }, contractAddress: trigger, userAddress: account.address });

const expiry = BigInt(Math.floor(Date.now() / 1000) + 7 * 86_400);
async function createOrder(label: string, trig: bigint, size: bigint, isTP: boolean) {
  const t = await enc("euint64", trig), s = await enc("euint64", size), d = await enc("ebool", isTP);
  const id = await read(trigger, triggerArt.abi, "nextOrderId");
  await call(label, trigger, triggerArt.abi, "createOrder",
    [t.encryptedValue, t.inputProof, s.encryptedValue, s.inputProof, d.encryptedValue, d.inputProof, expiry]);
  console.log(label, "orderId", String(id), "meta", await read(trigger, triggerArt.abi, "orderMeta", [id]));
  return id as bigint;
}
const slId = await createOrder("createSL_100_500", 100n, 500n, false);
const tpId = await createOrder("createTP_200_300", 200n, 300n, true);
const cancelId = await createOrder("createCancel_50_200", 50n, 200n, false);

// 5. Signed-oracle checks (demo oracle signs; deployer relays as keeper)
let tsCounter = 0;
async function check(label: string, orderId: bigint, price: bigint) {
  const ts = BigInt(Math.floor(Date.now() / 1000) + ++tsCounter);
  const digest = await read(trigger, triggerArt.abi, "priceDigest", [price, ts]) as `0x${string}`;
  const sig = await oracle.signMessage({ message: { raw: digest } });
  const receipt = await call(label, trigger, triggerArt.abi, "check", [orderId, price, ts, sig]);
  out.checks.push({ label, orderId: orderId.toString(), price: price.toString(), timestamp: ts.toString(),
    gasUsed: receipt.gasUsed.toString(), logs: receipt.logs.length });
  save();
}
await check("checkSL_150_nofire", slId, 150n);
await check("checkSL_100_fire", slId, 100n);
await check("checkSL_80_norefire", slId, 80n);
await check("checkTP_150_nofire", tpId, 150n);
await check("checkTP_250_fire", tpId, 250n);

// 6. Cancel demo (refund escrow)
await call("cancelOrder_refund", trigger, triggerArt.abi, "cancel", [cancelId]);

for (const [name, id] of [["SL", slId], ["TP", tpId], ["cancel", cancelId]] as const)
  console.log(name, "orderMeta", await read(trigger, triggerArt.abi, "orderMeta", [id]));

// 7. Owner-decrypt verification (EIP-712 permit via relayer/KMS)
const transportKeyPair = await fhevm.generateTransportKeyPair();
const signedPermit = await fhevm.signDecryptionPermit({
  contractAddresses: [trigger, CUSDC], startTimestamp: Math.floor(Date.now() / 1000),
  durationSeconds: 86400, signerAddress: account.address, signer: account, transportKeyPair,
});
const pairs: { label: string; encryptedValue: string; contractAddress: string }[] = [];
for (const [name, id] of [["SL", slId], ["TP", tpId], ["cancel", cancelId]] as const)
  for (const fn of ["triggerHandle", "sizeHandle", "directionHandle", "activeHandle", "everFiredHandle"])
    pairs.push({ label: `${name}.${fn}`, encryptedValue: await read(trigger, triggerArt.abi, fn, [id]) as string, contractAddress: trigger });
pairs.push({ label: "ownerCUSDCBalance", encryptedValue: await read(CUSDC, cusdcAbi, "confidentialBalanceOf", [account.address]) as string, contractAddress: CUSDC });
const clear = await fhevm.decryptValuesFromPairs({
  pairs: pairs.map(({ encryptedValue, contractAddress }) => ({ encryptedValue, contractAddress })),
  transportKeyPair, signedPermit,
});
pairs.forEach((p, i) => {
  out.decrypted[p.label] = String((clear[i] as any).value);
  console.log("DECRYPTED", p.label, "=", out.decrypted[p.label]);
});

const endBalance = await publicClient.getBalance({ address: account.address });
out.tBNBStart = formatEther(startBalance);
out.tBNBEnd = formatEther(endBalance);
out.tBNBSpent = formatEther(startBalance - endBalance);
out.finishedAt = new Date().toISOString();
save();
console.log("tBNB spent", out.tBNBSpent, "remaining", out.tBNBEnd);
console.log("wrote deployment-v2.json");
process.exit(0); // FHE SDK otherwise keeps event loop alive
