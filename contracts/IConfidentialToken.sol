// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";

/// @title IConfidentialToken — the ERC-7984 subset Ghostline uses.
/// @notice Matches the live cUSDCMock on BSC testnet
///         (0xbD875FBC6048461f703691793049Da082CeF9e78, UUPS proxy ->
///         0xc2200ccdb8900a7678f0223528536332c2496795, Sourcify exact_match,
///         OpenZeppelin confidential-contracts 0.5.3 ERC7984Upgradeable).
///         Semantics verified from that verified source:
///         - confidentialTransferFrom requires isOperator(from, msg.sender)
///           and FHE.isAllowed(amount, msg.sender); returns the ACTUAL
///           transferred amount (all-or-nothing: full amount if the balance
///           covers it, encrypted 0 otherwise — never a partial, never a
///           revert on insufficient balance).
///         - confidentialTransfer(to, amount) likewise returns actual.
///         - transferred handle is ACL'd to from, to, the token, and
///           transiently to msg.sender.
///         MockConfidentialToken implements the same interface for local
///         tests / fallback.
interface IConfidentialToken {
    function confidentialBalanceOf(address account) external view returns (euint64);
    function isOperator(address holder, address spender) external view returns (bool);
    function setOperator(address operator, uint48 until) external;
    function confidentialTransfer(address to, euint64 amount) external returns (euint64 transferred);
    function confidentialTransferFrom(address from, address to, euint64 amount)
        external
        returns (euint64 transferred);
}
