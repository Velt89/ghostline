// ─────────────────────────────────────────────────────────────────────────────
// Ghostline v2 ABI (spec) + ERC-7984 token subset.
// Coordinator: if CONTRACT_API.md differs, this file + config.ts are the
// only places to change. Direction encoding is isolated in
// encodeDirection() below and in fhe.ts (encryptDirection).
//
// Assumed v2 surface (from the build spec):
//   createOrder(encTrigger, triggerProof, encSize, sizeProof,
//               encDirection, directionProof, expiry) -> orderId
//   check(orderId, price, timestamp, signature)
//   cancel(orderId) · revealFired(orderId) · finalizeReveal(orderId, bool, bytes)
//   ownerOf / triggerHandle / sizeHandle / activeHandle / everFiredHandle
//   orderMeta(orderId) -> (owner, expiry, lastPublicPrice,
//                          lastCheckTimestamp, checkCount, exists,
//                          firedRevealed)   [exact per CONTRACT_API.md]
//   nextOrderId() · token() · oracleSigner()
// ─────────────────────────────────────────────────────────────────────────────

export const ghostlineAbi = [
  {
    type: "function", name: "createOrder", stateMutability: "nonpayable",
    inputs: [
      { name: "encTrigger", type: "bytes32" },
      { name: "triggerProof", type: "bytes" },
      { name: "encSize", type: "bytes32" },
      { name: "sizeProof", type: "bytes" },
      { name: "encDirection", type: "bytes32" },
      { name: "directionProof", type: "bytes" },
      { name: "expiry", type: "uint64" },
    ],
    outputs: [{ name: "orderId", type: "uint256" }],
  },
  {
    type: "function", name: "check", stateMutability: "nonpayable",
    inputs: [
      { name: "orderId", type: "uint256" },
      { name: "price", type: "uint64" },
      { name: "timestamp", type: "uint64" },
      { name: "signature", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function", name: "cancel", stateMutability: "nonpayable",
    inputs: [{ name: "orderId", type: "uint256" }], outputs: [],
  },
  {
    type: "function", name: "revealFired", stateMutability: "nonpayable",
    inputs: [{ name: "orderId", type: "uint256" }], outputs: [],
  },
  {
    type: "function", name: "finalizeReveal", stateMutability: "nonpayable",
    inputs: [
      { name: "orderId", type: "uint256" },
      { name: "firedClear", type: "bool" },
      { name: "decryptionProof", type: "bytes" },
    ],
    outputs: [],
  },
  { type: "function", name: "ownerOf", stateMutability: "view",
    inputs: [{ name: "orderId", type: "uint256" }],
    outputs: [{ name: "", type: "address" }] },
  { type: "function", name: "triggerHandle", stateMutability: "view",
    inputs: [{ name: "orderId", type: "uint256" }],
    outputs: [{ name: "", type: "bytes32" }] },
  { type: "function", name: "sizeHandle", stateMutability: "view",
    inputs: [{ name: "orderId", type: "uint256" }],
    outputs: [{ name: "", type: "bytes32" }] },
  { type: "function", name: "directionHandle", stateMutability: "view",
    inputs: [{ name: "orderId", type: "uint256" }],
    outputs: [{ name: "", type: "bytes32" }] },
  { type: "function", name: "activeHandle", stateMutability: "view",
    inputs: [{ name: "orderId", type: "uint256" }],
    outputs: [{ name: "", type: "bytes32" }] },
  { type: "function", name: "everFiredHandle", stateMutability: "view",
    inputs: [{ name: "orderId", type: "uint256" }],
    outputs: [{ name: "", type: "bytes32" }] },
  {
    type: "function", name: "orderMeta", stateMutability: "view",
    inputs: [{ name: "orderId", type: "uint256" }],
    outputs: [
      { name: "owner", type: "address" },
      { name: "expiry", type: "uint64" },
      { name: "lastPublicPrice", type: "uint64" },
      { name: "lastCheckTimestamp", type: "uint64" },
      { name: "checkCount", type: "uint64" },
      { name: "exists", type: "bool" },
      { name: "firedRevealed", type: "bool" },
    ],
  },
  { type: "function", name: "nextOrderId", stateMutability: "view",
    inputs: [], outputs: [{ name: "", type: "uint256" }] },
  { type: "function", name: "token", stateMutability: "view",
    inputs: [], outputs: [{ name: "", type: "address" }] },
  { type: "function", name: "oracleSigner", stateMutability: "view",
    inputs: [], outputs: [{ name: "", type: "address" }] },
  {
    type: "event", name: "OrderCreated",
    inputs: [
      { name: "orderId", type: "uint256", indexed: true },
      { name: "owner", type: "address", indexed: true },
      { name: "expiry", type: "uint64", indexed: false },
    ],
  },
  {
    type: "event", name: "Checked",
    inputs: [
      { name: "orderId", type: "uint256", indexed: true },
      { name: "keeper", type: "address", indexed: true },
      { name: "publicPrice", type: "uint64", indexed: false },
      { name: "checkCount", type: "uint64", indexed: false },
    ],
  },
  {
    type: "event", name: "Cancelled",
    inputs: [{ name: "orderId", type: "uint256", indexed: true }],
  },
  {
    type: "event", name: "FiredRevealed",
    inputs: [
      { name: "orderId", type: "uint256", indexed: true },
      { name: "fired", type: "bool", indexed: false },
    ],
  },
] as const;

/** ERC-7984 confidential token subset (operator escrow flow). */
export const confidentialTokenAbi = [
  {
    type: "function", name: "setOperator", stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "until", type: "uint48" },
    ],
    outputs: [],
  },
  {
    type: "function", name: "isOperator", stateMutability: "view",
    inputs: [
      { name: "holder", type: "address" },
      { name: "operator", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function", name: "confidentialBalanceOf", stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function", name: "wrap", stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bytes32" }],
  },
  { type: "function", name: "symbol", stateMutability: "view",
    inputs: [], outputs: [{ name: "", type: "string" }] },
  { type: "function", name: "decimals", stateMutability: "view",
    inputs: [], outputs: [{ name: "", type: "uint8" }] },
] as const;

/** Underlying USDCMock subset: public faucet mint + exact approve. */
export const underlyingAbi = [
  {
    type: "function", name: "mint", stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function", name: "approve", stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function", name: "balanceOf", stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

export type Direction = "stop-loss" | "take-profit";

/**
 * Direction encoding (CONTRACT_API.md, exact): encrypted ebool,
 * true = take-profit (fire when price >= trigger),
 * false = stop-loss (fire when price <= trigger).
 */
export function encodeDirection(d: Direction): boolean {
  return d === "take-profit";
}
