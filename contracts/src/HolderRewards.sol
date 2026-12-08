// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {Params} from "./Params.sol";
import {Errors} from "./libs/Errors.sol";
import {IHolderRewards} from "./interfaces/IHolderRewards.sol";
import {ILaunchToken} from "./interfaces/ILaunchToken.sol";

/// @title HolderRewards
/// @notice Per-token pull-based ETH reward accumulator for non-excluded token holders.
contract HolderRewards is ReentrancyGuard, IHolderRewards {
    address public immutable factory;

    bool private _initialized;
    ILaunchToken public token;
    address public feeSplitter;

    uint256 public rewardPerTokenStored;
    uint256 public eligibleSupply;

    mapping(address => uint256) public userRewardPerTokenPaid;
    mapping(address => uint256) public accrued;

    constructor(address factory_) {
        if (factory_ == address(0)) revert Errors.ZeroAddress();
        factory = factory_;
        _initialized = true;
    }

    /// @inheritdoc IHolderRewards
    function initialize(address token_, address feeSplitter_) external {
        if (msg.sender != factory) revert Errors.Unauthorized();
        if (_initialized) revert Errors.AlreadyInitialized();
        if (token_ == address(0) || feeSplitter_ == address(0)) revert Errors.ZeroAddress();

        _initialized = true;
        token = ILaunchToken(token_);
        feeSplitter = feeSplitter_;
    }

    /// @inheritdoc IHolderRewards
    function notify() external payable nonReentrant {
        if (msg.sender != feeSplitter) revert Errors.Unauthorized();
        if (msg.value == 0) return;

        uint256 supply = eligibleSupply;
        if (supply == 0) revert Errors.WrongState();

        uint256 delta = (msg.value * Params.REWARD_PRECISION) / supply;
        rewardPerTokenStored += delta;
    }

    /// @inheritdoc IHolderRewards
    function beforeTransfer(address from, address to, uint256 amount) external {
        if (msg.sender != address(token)) revert Errors.Unauthorized();

        bool fromExcluded = token.isExcluded(from);
        bool toExcluded = token.isExcluded(to);

        if (!fromExcluded) {
            _settle(from);
        }
        if (!toExcluded && to != from) {
            _settle(to);
        }

        if (from != to && amount > 0) {
            if (!fromExcluded && toExcluded) {
                eligibleSupply -= amount;
            } else if (fromExcluded && !toExcluded) {
                eligibleSupply += amount;
            }
        }
    }

    /// @inheritdoc IHolderRewards
    function claim() external nonReentrant returns (uint256 amount) {
        if (token.isExcluded(msg.sender)) revert Errors.Unauthorized();
        _settle(msg.sender);
        amount = accrued[msg.sender];
        if (amount == 0) revert Errors.NothingToClaim();
        accrued[msg.sender] = 0;

        SafeTransferLib.safeTransferETH(msg.sender, amount);
        emit RewardsClaimed(address(token), msg.sender, amount);
    }

    /// @inheritdoc IHolderRewards
    function pending(address account) external view returns (uint256) {
        if (token.isExcluded(account)) return 0;
        uint256 bal = token.balanceOf(account);
        uint256 delta = rewardPerTokenStored - userRewardPerTokenPaid[account];
        return accrued[account] + ((bal * delta) / Params.REWARD_PRECISION);
    }

    function _settle(address account) private {
        uint256 rpt = rewardPerTokenStored;
        uint256 paid = userRewardPerTokenPaid[account];
        if (rpt != paid) {
            uint256 bal = token.balanceOf(account);
            if (bal > 0) {
                accrued[account] += (bal * (rpt - paid)) / Params.REWARD_PRECISION;
            }
            userRewardPerTokenPaid[account] = rpt;
        }
    }
}
