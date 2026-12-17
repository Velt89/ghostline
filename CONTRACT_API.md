# Ghostline v2 — CONTRACT API (frontend alignment, frozen spec)

Chain: **BSC testnet 97 only**. Token: **real cUSDCMock (ERC-7984)**
`0xbD875FBC6048461f703691793049Da082CeF9e78`, underlying USDCMock
`0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` (6 decimals, rate 1).
Ghostline v2 (LIVE, BSC testnet): `0xfa01a74c4d4030404c00dbd5305527347667b880`
https://testnet.bscscan.com/address/0xfa01a74c4d4030404c00dbd5305527347667b880 — full tx list in `deployment-v2.json`.

Demo oracle signer (TESTNET MOCK, never funded, signs demo prices only):
`0x150d39d6668087bedd324524c7215d1b7ef5e53A`
(private key in `.demo-oracle-key`, 0600, gitignored — coordinator copies it
into frontend demo config; label it mock in UI).

## User flow (frontend)

1. Get USDCMock: `USDCMock.mint(user, amount)` — public mock faucet
   (verified: `mint(address,uint256)` simulates OK from a fresh address).
2. `USDCMock.approve(cUSDCMock, amount)` exact amount, then
   `cUSDCMock.wrap(user, amount)` → confidential balance.
3. `cUSDCMock.setOperator(ghostline, untilUnixSeconds)` — REQUIRED
   before createOrder; escrow pull reverts without it
   (`ERC7984UnauthorizedSpender`). Operator can move any amount until
   `until` (ERC-7984 semantics) — use a short window in UI copy.
4. Encrypt inputs bound to (ghostline, user): trigger `euint64`,
   size `euint64` (cUSDC base units, 6dp), direction `ebool`
   (`true` = take-profit, `false` = stop-loss). SDK:
   `encryptValue({value:{type:'euint64'|'ebool',value}, contractAddress, userAddress})`.
5. `createOrder(...)` pulls `size` from user into escrow via
   `confidentialTransferFrom`; effective size = actual transferred
   (all-or-nothing: 0 if balance < size — warn user to fund first).
6. Keeper (anyone) relays signed price: `check(orderId, price, timestamp, signature)`.
7. Owner may `cancel(orderId)` anytime (refund = size if still active, else
   encrypted 0), and optionally `revealFired` + `finalizeReveal`.

## Ghostline ABI (exact signatures)

```solidity
constructor(address token_, address oracleSigner_)
function createOrder(externalEuint64 encTrigger, bytes triggerProof,
                     externalEuint64 encSize, bytes sizeProof,
                     externalEbool encIsTakeProfit, bytes directionProof,
                     uint64 expiry) returns (uint256 orderId)
function check(uint256 orderId, uint64 price, uint64 timestamp, bytes signature)
function cancel(uint256 orderId)
function revealFired(uint256 orderId)
function finalizeReveal(uint256 orderId, bool firedClear, bytes decryptionProof)
function setOracleSigner(address newSigner)        // contractOwner only
// views
function token() view returns (address)
function oracleSigner() view returns (address)
function contractOwner() view returns (address)
function nextOrderId() view returns (uint256)
function ownerOf(uint256 orderId) view returns (address)
function triggerHandle(uint256) view returns (euint64)   // bytes32
function sizeHandle(uint256) view returns (euint64)
function directionHandle(uint256) view returns (ebool)   // true=TP
function activeHandle(uint256) view returns (ebool)
function lastFiredHandle(uint256) view returns (ebool)
function everFiredHandle(uint256) view returns (ebool)
function orderMeta(uint256) view returns (address owner, uint64 expiry,
    uint64 lastPublicPrice, uint64 lastCheckTimestamp, uint64 checkCount,
    bool exists, bool firedRevealed)
function priceDigest(uint64 price, uint64 timestamp) view returns (bytes32)
// events (no amounts/direction ever)
event OrderCreated(uint256 indexed orderId, address indexed owner, uint64 expiry)
event Checked(uint256 indexed orderId, address indexed keeper, uint64 publicPrice, uint64 checkCount)
event Cancelled(uint256 indexed orderId)
event FiredRevealed(uint256 indexed orderId, bool fired)
event OracleSignerUpdated(address indexed oldSigner, address indexed newSigner)
```

`externalEuint64`/`externalEbool`/`euint64`/`ebool` are `bytes32` in ABI JSON.

## Signed-oracle price (exact)

```
digest    = keccak256(abi.encode(block.chainid, address(ghostline), price, timestamp))
            // == priceDigest(price, timestamp) view
signature = oracle.signMessage({ message: { raw: digest } })   // EIP-191, 65 bytes
```
Contract ecrecovers `keccak256("\x19Ethereum Signed Message:\n32" || digest)`
and requires signer == `oracleSigner()`. One signature is reusable across
orders (not bound to orderId). Guards: `timestamp` not >60s in future,
not older than 300s, and strictly greater than the order's
`lastCheckTimestamp` (per-order replay guard). Price is a plain uint64 in
whatever unit the demo uses (demo: whole dollars, trigger 100).

## Semantics

- SL (`isTP=false`): fires when `price <= trigger`. TP: `price >= trigger`.
- Fires at most once; every check does the same confidential transfer
  (encrypted size on fire, encrypted 0 otherwise), including after
  fire/expiry/cancel. Check shape does not reveal the fired bit.
- Expiry is public; checks after expiry pay 0; cancel after expiry refunds.
- Only order owner is ACL'd to decrypt trigger/size/direction/active/
  everFired. Reveal of everFired is owner-initiated only.
- cUSDC balance handle: `cUSDCMock.confidentialBalanceOf(user)` (bytes32),
  owner-decrypt via permit with contractAddress = cUSDCMock.
