// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEbool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IConfidentialToken} from "./IConfidentialToken.sol";

/// @title Ghostline v2 — confidential stop-loss / take-profit.
/// @notice A trader escrows a confidential ERC-7984 token (cUSDCMock on BSC
///         testnet) and sets an ENCRYPTED trigger price, ENCRYPTED size and
///         ENCRYPTED direction (stop-loss / take-profit). A keeper relays a
///         SIGNED public price; the contract compares in FHE, never
///         branching on encrypted data:
///
///           crossed = select(isTP, price >= trigger, trigger >= price)
///           fired   = active AND crossed AND notExpired
///           payout  = select(fired, size, 0)
///           active  = active AND NOT fired
///
///         Every check performs the same confidential transfer (encrypted 0
///         before the trigger, encrypted size at/after it, encrypted 0 after
///         fire/expiry/cancel), so a public observer — including the keeper
///         — learns nothing from a check: not trigger, size, direction, or
///         even whether it fired. Only the owner is ACL'd to decrypt the
///         order fields; the owner may optionally reveal the cumulative
///         fired bit publicly afterwards as an exit receipt.
///
/// @dev Honest limits:
///      - Addresses, token contract, expiry and timing are public.
///        Trigger/size/direction/payout/fired-bit are not.
///      - Oracle is a single signed signer (rotatable by contractOwner).
///        Demo signer is a labelled testnet mock; production needs a real
///        authenticated feed / threshold signer set. A compromised oracle
///        can force an early exit, but payout goes only to the owner and
///        trigger/size/direction stay secret.
///      - ERC-7984 operator approval is all-amount until expiry (no
///        allowance amount exists in the standard); users should set a
///        short operator window. This contract only ever pulls the
///        encrypted size the owner submitted in createOrder.
///      - Escrow pull is all-or-nothing (ERC-7984 semantics): if the
///        owner's confidential balance is below size, effective size is
///        encrypted 0 and the order can never pay. Fund first.
contract Ghostline is ZamaMultiChainConfig {
    struct Order {
        address owner;
        euint64 triggerPrice; // encrypted, owner-decryptable only
        euint64 size; // encrypted EFFECTIVE escrowed size, owner only
        ebool isTakeProfit; // encrypted direction, owner only
        ebool active; // encrypted: true until fired or cancelled
        ebool lastFired; // encrypted result of latest check, owner only
        ebool everFired; // encrypted cumulative fired bit, owner only
        uint64 expiry; // public
        uint64 lastPublicPrice; // public signed price of latest check
        uint64 lastCheckTimestamp; // public, per-order replay guard
        uint64 checkCount;
        bool exists;
        bool firedRevealed; // plaintext receipt, only after owner reveal
        bool revealFinalized;
    }

    uint64 public constant MAX_PRICE_AGE = 300; // seconds
    uint64 public constant MAX_FUTURE_SKEW = 60; // seconds

    IConfidentialToken public immutable token;
    address public contractOwner;
    address public oracleSigner;
    uint256 public nextOrderId = 1;
    mapping(uint256 => Order) private _orders;

    event OrderCreated(uint256 indexed orderId, address indexed owner, uint64 expiry);
    // Deliberately identical shape for fire / no-fire / expired checks.
    event Checked(uint256 indexed orderId, address indexed keeper, uint64 publicPrice, uint64 checkCount);
    event Cancelled(uint256 indexed orderId);
    event FiredRevealed(uint256 indexed orderId, bool fired);
    event OracleSignerUpdated(address indexed oldSigner, address indexed newSigner);

    constructor(address token_, address oracleSigner_) {
        require(token_ != address(0) && oracleSigner_ != address(0), "zero address");
        token = IConfidentialToken(token_);
        oracleSigner = oracleSigner_;
        contractOwner = msg.sender;
    }

    /// @notice Rotate the oracle signer (mainnet readiness: feed key
    ///         rotation without redeploying escrow). Contract owner only.
    function setOracleSigner(address newSigner) external {
        require(msg.sender == contractOwner, "only contract owner");
        require(newSigner != address(0), "zero address");
        emit OracleSignerUpdated(oracleSigner, newSigner);
        oracleSigner = newSigner;
    }

    /// @notice Create an order; pulls encrypted `size` from the caller into
    ///         escrow. Caller must first setOperator(this, until) on the
    ///         token. Effective size = actual transferred (0 if underfunded).
    /// @dev Inputs are bound to this contract + msg.sender by their proofs.
    function createOrder(
        externalEuint64 encTrigger,
        bytes calldata triggerProof,
        externalEuint64 encSize,
        bytes calldata sizeProof,
        externalEbool encIsTakeProfit,
        bytes calldata directionProof,
        uint64 expiry
    ) external returns (uint256 orderId) {
        require(expiry > block.timestamp, "expiry in past");
        euint64 trigger = FHE.fromExternal(encTrigger, triggerProof);
        euint64 size = FHE.fromExternal(encSize, sizeProof);
        ebool isTP = FHE.fromExternal(encIsTakeProfit, directionProof);

        // Escrow pull (operator required; reverts without it).
        FHE.allowThis(size);
        FHE.allowTransient(size, address(token));
        euint64 escrowed = token.confidentialTransferFrom(msg.sender, address(this), size);

        // Warm-up: encrypted-0 credit so the owner's balance handle is
        // initialized before the first check — first check then has the
        // same shape/gas as later checks (proof-slice nuance, PROOF §7).
        euint64 zero = FHE.asEuint64(0);
        FHE.allowTransient(zero, address(token));
        token.confidentialTransfer(msg.sender, zero);

        orderId = nextOrderId++;
        Order storage o = _orders[orderId];
        o.owner = msg.sender;
        o.triggerPrice = trigger;
        o.size = escrowed;
        o.isTakeProfit = isTP;
        o.active = FHE.asEbool(true);
        o.lastFired = FHE.asEbool(false);
        o.everFired = FHE.asEbool(false);
        o.expiry = expiry;
        o.exists = true;

        FHE.allowThis(o.triggerPrice);
        FHE.allow(o.triggerPrice, msg.sender);
        FHE.allowThis(o.size);
        FHE.allow(o.size, msg.sender);
        FHE.allowThis(o.isTakeProfit);
        FHE.allow(o.isTakeProfit, msg.sender);
        FHE.allowThis(o.active);
        FHE.allow(o.active, msg.sender);
        FHE.allowThis(o.lastFired);
        FHE.allow(o.lastFired, msg.sender);
        FHE.allowThis(o.everFired);
        FHE.allow(o.everFired, msg.sender);

        emit OrderCreated(orderId, msg.sender, expiry);
    }

    /// @notice Digest the oracle signs (EIP-191 over this bytes32).
    /// @dev Binds chain + this contract + price + timestamp; reusable
    ///      across orders, not across chains/contracts/prices/times.
    function priceDigest(uint64 price, uint64 timestamp) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), price, timestamp));
    }

    /// @notice Keeper check with a signed public price. Anyone can relay.
    function check(uint256 orderId, uint64 price, uint64 timestamp, bytes calldata signature) external {
        Order storage o = _orders[orderId];
        require(o.exists, "no such order");
        require(timestamp > o.lastCheckTimestamp, "replayed timestamp");
        require(timestamp <= block.timestamp + MAX_FUTURE_SKEW, "price from future");
        require(block.timestamp <= uint256(timestamp) + MAX_PRICE_AGE, "stale price");
        require(_recover(price, timestamp, signature) == oracleSigner, "bad oracle signature");

        ebool crossed = FHE.select(o.isTakeProfit, FHE.ge(price, o.triggerPrice), FHE.ge(o.triggerPrice, price));
        ebool notExpired = FHE.asEbool(block.timestamp <= o.expiry);
        ebool fired = FHE.and(FHE.and(o.active, crossed), notExpired);
        euint64 payout = FHE.select(fired, o.size, FHE.asEuint64(0));
        o.active = FHE.and(o.active, FHE.not(fired));
        o.lastFired = fired;
        o.everFired = FHE.or(o.everFired, fired);
        o.lastPublicPrice = price;
        o.lastCheckTimestamp = timestamp;
        o.checkCount += 1;

        FHE.allowThis(o.active);
        FHE.allow(o.active, o.owner);
        FHE.allowThis(o.lastFired);
        FHE.allow(o.lastFired, o.owner); // owner only — keeper gets nothing
        FHE.allowThis(o.everFired);
        FHE.allow(o.everFired, o.owner);

        FHE.allowTransient(payout, address(token));
        token.confidentialTransfer(o.owner, payout);

        emit Checked(orderId, msg.sender, price, o.checkCount);
    }

    /// @notice Owner cancel: refunds escrow if still active, encrypted 0
    ///         after fire / double-cancel. Works after expiry too.
    function cancel(uint256 orderId) external {
        Order storage o = _orders[orderId];
        require(o.exists && msg.sender == o.owner, "only owner");
        euint64 refund = FHE.select(o.active, o.size, FHE.asEuint64(0));
        o.active = FHE.asEbool(false);
        FHE.allowThis(o.active);
        FHE.allow(o.active, o.owner);
        FHE.allowTransient(refund, address(token));
        token.confidentialTransfer(o.owner, refund);
        emit Cancelled(orderId);
    }

    /// @notice Owner-only optional public reveal of the cumulative fired bit.
    function revealFired(uint256 orderId) external {
        Order storage o = _orders[orderId];
        require(o.exists && msg.sender == o.owner, "only owner");
        FHE.makePubliclyDecryptable(o.everFired);
    }

    /// @notice Anyone relays the KMS-signed cleartext back on-chain.
    function finalizeReveal(uint256 orderId, bool firedClear, bytes calldata decryptionProof) external {
        Order storage o = _orders[orderId];
        require(o.exists && !o.revealFinalized, "no such order / already finalized");
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = ebool.unwrap(o.everFired);
        FHE.checkSignatures(handles, abi.encode(firedClear), decryptionProof);
        o.firedRevealed = firedClear;
        o.revealFinalized = true;
        emit FiredRevealed(orderId, firedClear);
    }

    function _recover(uint64 price, uint64 timestamp, bytes calldata signature) internal view returns (address) {
        require(signature.length == 65, "bad signature length");
        bytes32 digest = priceDigest(price, timestamp);
        bytes32 ethHash = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest));
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        require(v == 27 || v == 28, "bad v");
        // Reject malleable high-s signatures.
        require(uint256(s) <= 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0, "bad s");
        address signer = ecrecover(ethHash, v, r, s);
        require(signer != address(0), "bad signature");
        return signer;
    }

    // --- Views (handles only; decryption is ACL-gated off-chain) ---
    function ownerOf(uint256 orderId) external view returns (address) {
        return _orders[orderId].owner;
    }

    function triggerHandle(uint256 orderId) external view returns (euint64) {
        return _orders[orderId].triggerPrice;
    }

    function sizeHandle(uint256 orderId) external view returns (euint64) {
        return _orders[orderId].size;
    }

    function directionHandle(uint256 orderId) external view returns (ebool) {
        return _orders[orderId].isTakeProfit;
    }

    function activeHandle(uint256 orderId) external view returns (ebool) {
        return _orders[orderId].active;
    }

    function lastFiredHandle(uint256 orderId) external view returns (ebool) {
        return _orders[orderId].lastFired;
    }

    function everFiredHandle(uint256 orderId) external view returns (ebool) {
        return _orders[orderId].everFired;
    }

    function orderMeta(uint256 orderId)
        external
        view
        returns (
            address owner,
            uint64 expiry,
            uint64 lastPublicPrice,
            uint64 lastCheckTimestamp,
            uint64 checkCount,
            bool exists,
            bool firedRevealed
        )
    {
        Order storage o = _orders[orderId];
        return (o.owner, o.expiry, o.lastPublicPrice, o.lastCheckTimestamp, o.checkCount, o.exists, o.firedRevealed);
    }
}
