// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Params} from "./Params.sol";
import {Errors} from "./libs/Errors.sol";
import {ICreatorVesting} from "./interfaces/ICreatorVesting.sol";
import {ILaunchToken} from "./interfaces/ILaunchToken.sol";

/// @title CreatorVesting
/// @notice Linear 90-day post-graduation vesting contract for a token's creator allocation.
contract CreatorVesting is ICreatorVesting {
    address public immutable factory;

    bool private _initialized;
    ILaunchToken public token;
    address public creator;
    address public curve;
    address public health;

    uint256 public totalAllocation;
    uint256 public released;
    uint64 public startTime;
    bool public burned;

    constructor(address factory_) {
        if (factory_ == address(0)) revert Errors.ZeroAddress();
        factory = factory_;
        _initialized = true;
    }

    /// @inheritdoc ICreatorVesting
    function initialize(
        address token_,
        address creator_,
        address curve_,
        address health_,
        uint256 totalAllocation_
    ) external {
        if (msg.sender != factory) revert Errors.Unauthorized();
        if (_initialized) revert Errors.AlreadyInitialized();
        if (
            token_ == address(0) || creator_ == address(0) || curve_ == address(0)
                || health_ == address(0)
        ) {
            revert Errors.ZeroAddress();
        }
        _initialized = true;
        token = ILaunchToken(token_);
        creator = creator_;
        curve = curve_;
        health = health_;
        totalAllocation = totalAllocation_;
    }

    /// @inheritdoc ICreatorVesting
    function start(uint64 startTime_) external {
        if (msg.sender != curve) revert Errors.Unauthorized();
        if (startTime != 0 || burned) revert Errors.WrongState();
        startTime = startTime_;
        emit VestingStarted(address(token), startTime_);
    }

    /// @inheritdoc ICreatorVesting
    function releasable() public view returns (uint256) {
        if (startTime == 0 || burned || totalAllocation == 0) return 0;
        uint256 vested = _vestedAmount(block.timestamp);
        return vested > released ? vested - released : 0;
    }

    /// @inheritdoc ICreatorVesting
    function release() external returns (uint256 amount) {
        amount = releasable();
        if (amount == 0) revert Errors.NothingToClaim();
        released += amount;
        bool ok = token.transfer(creator, amount);
        if (!ok) revert Errors.WrongState();
        emit VestingReleased(address(token), amount);
    }

    /// @inheritdoc ICreatorVesting
    function burnAll() external {
        if (msg.sender != curve && msg.sender != health) revert Errors.Unauthorized();
        burned = true;
        uint256 bal = token.balanceOf(address(this));
        if (bal > 0) {
            token.burn(bal);
        }
    }

    function _vestedAmount(uint256 timestamp) private view returns (uint256) {
        if (timestamp <= startTime) return 0;
        uint256 elapsed = timestamp - startTime;
        if (elapsed >= Params.VESTING_DURATION) {
            return totalAllocation;
        }
        return (totalAllocation * elapsed) / Params.VESTING_DURATION;
    }
}
