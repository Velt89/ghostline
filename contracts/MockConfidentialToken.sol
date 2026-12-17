// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaMultiChainConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IConfidentialToken} from "./IConfidentialToken.sol";

/// @title MockConfidentialToken — ERC-7984-style fallback / local-test token.
/// @notice Mirrors the live cUSDCMock interface + semantics that
///         Ghostline depends on: operator approvals with expiry,
///         confidentialTransfer / confidentialTransferFrom returning the
///         ACTUAL transferred amount (all-or-nothing encrypted 0 on
///         insufficient balance), encrypted balances.
///         `mintPlain` exists ONLY so local tests / a fallback deployment
///         can fund accounts; the live v2 deployment holds real cUSDCMock
///         and never mints. Honest limit: addresses/timing public,
///         amounts encrypted.
contract MockConfidentialToken is ZamaMultiChainConfig, IConfidentialToken {
    string public name = "Mock Confidential USD";
    string public symbol = "mcUSD";
    uint8 public decimals = 6;

    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;

    event ConfidentialTransfer(address indexed from, address indexed to, euint64 amount);
    event OperatorSet(address indexed holder, address indexed operator, uint48 until);
    event Minted(address indexed to);

    function confidentialBalanceOf(address account) external view returns (euint64) {
        return _balances[account];
    }

    function isOperator(address holder, address spender) public view returns (bool) {
        return holder == spender || block.timestamp <= _operators[holder][spender];
    }

    function setOperator(address operator, uint48 until) external {
        _operators[msg.sender][operator] = until;
        emit OperatorSet(msg.sender, operator, until);
    }

    /// @notice Mock-only faucet: mint a plaintext amount into an encrypted balance.
    function mintPlain(address to, uint64 amount) external {
        _credit(to, FHE.asEuint64(amount));
        emit Minted(to);
    }

    /// @notice Move an encrypted amount from caller to `to`; returns actual.
    /// @dev Caller must be ACL-allowed on `amount` and grant this contract
    ///      transient access (FHE.allowTransient) before calling — same
    ///      contract as ERC-7984 cUSDCMock.
    function confidentialTransfer(address to, euint64 amount) external returns (euint64 transferred) {
        require(FHE.isAllowed(amount, msg.sender), "amount not allowed for sender");
        return _update(msg.sender, to, amount);
    }

    function confidentialTransferFrom(address from, address to, euint64 amount)
        external
        returns (euint64 transferred)
    {
        require(FHE.isAllowed(amount, msg.sender), "amount not allowed for sender");
        require(isOperator(from, msg.sender), "not operator");
        transferred = _update(from, to, amount);
        FHE.allowTransient(transferred, msg.sender);
    }

    /// @dev All-or-nothing like ERC7984Upgradeable._update: transferred is
    ///      `amount` if the balance covers it, encrypted 0 otherwise.
    function _update(address from, address to, euint64 amount) internal returns (euint64 transferred) {
        euint64 fromBalance = FHE.isInitialized(_balances[from]) ? _balances[from] : FHE.asEuint64(0);
        ebool success = FHE.ge(fromBalance, amount);
        transferred = FHE.select(success, amount, FHE.asEuint64(0));

        _balances[from] = FHE.sub(fromBalance, transferred);
        FHE.allowThis(_balances[from]);
        FHE.allow(_balances[from], from);

        _credit(to, transferred);

        FHE.allow(transferred, from);
        FHE.allow(transferred, to);
        FHE.allowThis(transferred);
        emit ConfidentialTransfer(from, to, transferred);
    }

    function _credit(address to, euint64 amount) internal {
        if (FHE.isInitialized(_balances[to])) {
            _balances[to] = FHE.add(_balances[to], amount);
        } else {
            _balances[to] = amount;
        }
        FHE.allowThis(_balances[to]);
        FHE.allow(_balances[to], to);
    }
}
