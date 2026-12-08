// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "solady/tokens/ERC20.sol";
import {Params} from "./Params.sol";
import {Errors} from "./libs/Errors.sol";
import {ILaunchToken} from "./interfaces/ILaunchToken.sol";
import {IHolderRewards} from "./interfaces/IHolderRewards.sol";

/// @title LaunchToken
/// @notice Ownerless, fixed-supply ERC-20 + EIP-2612 token deployed as a minimal clone.
/// @dev No mint after initialization, no fees, no blacklist, no pause, no transfer restrictions.
contract LaunchToken is ERC20, ILaunchToken {
    address private constant DEAD = 0x000000000000000000000000000000000000dEaD;

    address public immutable factory;

    bool private _initialized;
    string private _name;
    string private _symbol;

    address public curve;
    address public pool;
    address public vault;
    address public vesting;
    address public rewards;
    address public health;

    mapping(address => uint64) public lastAcquired;

    constructor(address factory_) {
        if (factory_ == address(0)) revert Errors.ZeroAddress();
        factory = factory_;
        // Lock the implementation contract so it can never be initialized directly.
        _initialized = true;
    }

    /// @inheritdoc ILaunchToken
    function initialize(
        string calldata name_,
        string calldata symbol_,
        address curve_,
        address pool_,
        address vault_,
        address vesting_,
        address rewards_,
        address health_,
        uint256 creatorAlloc_
    ) external {
        if (msg.sender != factory) revert Errors.Unauthorized();
        if (_initialized) revert Errors.AlreadyInitialized();
        if (
            curve_ == address(0) || pool_ == address(0) || vault_ == address(0)
                || vesting_ == address(0) || rewards_ == address(0) || health_ == address(0)
        ) {
            revert Errors.ZeroAddress();
        }
        if (creatorAlloc_ > Params.CREATOR_MAX_ALLOC) revert Errors.InvalidParameter();

        _initialized = true;
        _name = name_;
        _symbol = symbol_;
        curve = curve_;
        pool = pool_;
        vault = vault_;
        vesting = vesting_;
        rewards = rewards_;
        health = health_;

        // Mint fixed supply once at initialization. Unminted creator allocation never exists.
        _mint(curve_, Params.CURVE_TOKENS + Params.POOL_TOKENS);
        if (creatorAlloc_ > 0) {
            _mint(vesting_, creatorAlloc_);
        }
    }

    /// @inheritdoc ERC20
    function name() public view override(ERC20, ILaunchToken) returns (string memory) {
        return _name;
    }

    /// @inheritdoc ERC20
    function symbol() public view override(ERC20, ILaunchToken) returns (string memory) {
        return _symbol;
    }

    /// @inheritdoc ERC20
    function decimals() public pure override(ERC20, ILaunchToken) returns (uint8) {
        return 18;
    }

    /// @inheritdoc ERC20
    function totalSupply() public view override(ERC20, ILaunchToken) returns (uint256) {
        return super.totalSupply();
    }

    /// @inheritdoc ERC20
    function balanceOf(address account)
        public
        view
        override(ERC20, ILaunchToken)
        returns (uint256)
    {
        return super.balanceOf(account);
    }

    /// @inheritdoc ERC20
    function transfer(address to, uint256 amount)
        public
        override(ERC20, ILaunchToken)
        returns (bool)
    {
        return super.transfer(to, amount);
    }

    /// @inheritdoc ERC20
    function transferFrom(address from, address to, uint256 amount)
        public
        override(ERC20, ILaunchToken)
        returns (bool)
    {
        return super.transferFrom(from, to, amount);
    }

    /// @inheritdoc ERC20
    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) public override(ERC20, ILaunchToken) {
        super.permit(owner, spender, value, deadline, v, r, s);
    }

    /// @inheritdoc ILaunchToken
    function burn(uint256 amount) external {
        if (amount == 0) revert Errors.ZeroAmount();
        _burn(msg.sender, amount);
    }

    /// @inheritdoc ILaunchToken
    function burnFor(address holder, uint256 amount) external {
        if (msg.sender != vault && msg.sender != health) revert Errors.Unauthorized();
        if (amount == 0) revert Errors.ZeroAmount();
        _burn(holder, amount);
    }

    /// @inheritdoc ILaunchToken
    function isExcluded(address account) public view returns (bool) {
        return account == pool || account == vault || account == vesting || account == curve
            || account == health || account == rewards || account == address(0) || account == DEAD;
    }

    /// @dev Disable Solady's default infinite Permit2 allowance per Section 10 security rules.
    function _givePermit2InfiniteAllowance() internal pure override returns (bool) {
        return false;
    }

    /// @dev Hook order per Section 5.3: (1) notify rewards BEFORE balance change.
    function _beforeTokenTransfer(address from, address to, uint256 amount) internal override {
        address rewards_ = rewards;
        if (rewards_ != address(0)) {
            IHolderRewards(rewards_).beforeTransfer(from, to, amount);
        }
    }

    /// @dev Hook order per Section 5.3: (3) set lastAcquired when receiving directly from pool.
    /// Kept strict to `from == pool` to avoid dust-transfer hold-griefing attacks.
    function _afterTokenTransfer(address from, address to, uint256) internal override {
        if (from == pool && to != address(0)) {
            lastAcquired[to] = uint64(block.timestamp);
        }
    }
}
