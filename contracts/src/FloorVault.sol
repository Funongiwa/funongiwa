// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {Params} from "./Params.sol";
import {Errors} from "./libs/Errors.sol";
import {MathLib} from "./libs/MathLib.sol";
import {IFloorVault} from "./interfaces/IFloorVault.sol";
import {ILaunchToken} from "./interfaces/ILaunchToken.sol";
import {IBondingCurve} from "./interfaces/IBondingCurve.sol";
import {IHealthMonitor} from "./interfaces/IHealthMonitor.sol";

/// @title FloorVault
/// @notice Per-token ETH reserve backing post-bond redemptions and wind-down payouts.
contract FloorVault is ReentrancyGuard, IFloorVault {
    address private constant DEAD = 0x000000000000000000000000000000000000dEaD;

    address public immutable factory;

    bool private _initialized;
    ILaunchToken public token;
    IBondingCurve public curve;
    address public pool;
    address public vesting;
    IHealthMonitor public health;
    address public feeSplitter;

    uint256 private _vaultEth;
    uint64 public lastCapDay;
    uint256 public dayStartVault;
    uint256 public dayUsedEth;

    constructor(address factory_) {
        if (factory_ == address(0)) revert Errors.ZeroAddress();
        factory = factory_;
        _initialized = true;
    }

    /// @inheritdoc IFloorVault
    function initialize(
        address token_,
        address curve_,
        address pool_,
        address vesting_,
        address health_,
        address feeSplitter_
    ) external {
        if (msg.sender != factory) revert Errors.Unauthorized();
        if (_initialized) revert Errors.AlreadyInitialized();
        if (
            token_ == address(0) || curve_ == address(0) || pool_ == address(0)
                || vesting_ == address(0) || health_ == address(0) || feeSplitter_ == address(0)
        ) {
            revert Errors.ZeroAddress();
        }
        _initialized = true;
        token = ILaunchToken(token_);
        curve = IBondingCurve(curve_);
        pool = pool_;
        vesting = vesting_;
        health = IHealthMonitor(health_);
        feeSplitter = feeSplitter_;
    }

    /// @inheritdoc IFloorVault
    function deposit() external payable nonReentrant {
        uint8 kind = _defaultDepositKind(msg.sender);
        _deposit(kind);
    }

    /// @inheritdoc IFloorVault
    function depositKind(uint8 kind) external payable nonReentrant {
        if (!_isAuthorizedDepositor(msg.sender)) revert Errors.Unauthorized();
        if (kind > 4) revert Errors.InvalidParameter();
        _deposit(kind);
    }

    /// @inheritdoc IFloorVault
    function topUp() external payable nonReentrant {
        if (msg.value == 0) revert Errors.ZeroAmount();
        IHealthMonitor.State st = health.state();
        if (st == IHealthMonitor.State.Closed || st == IHealthMonitor.State.Expired) {
            revert Errors.WrongState();
        }

        uint256 prevEth = _vaultEth;
        _vaultEth = prevEth + msg.value;
        emit VaultDeposit(address(token), msg.sender, msg.value, 5);

        if (
            (st == IHealthMonitor.State.Watch || st == IHealthMonitor.State.Warning) && prevEth > 0
                && msg.value * Params.BPS_DENOM >= prevEth * Params.TOPUP_RECOVER_BPS
        ) {
            health.recover();
        }
    }

    /// @inheritdoc IFloorVault
    function transferAllToHealth() external nonReentrant returns (uint256 amount) {
        if (msg.sender != address(health)) revert Errors.Unauthorized();
        amount = address(this).balance;
        _vaultEth = 0;
        if (amount > 0) {
            SafeTransferLib.safeTransferETH(address(health), amount);
        }
    }

    /// @inheritdoc IFloorVault
    function totalEth() external view returns (uint256) {
        return _vaultEth;
    }

    /// @inheritdoc IFloorVault
    function circulating() public view returns (uint256) {
        uint256 excluded = token.balanceOf(pool) + token.balanceOf(vesting)
            + token.balanceOf(address(curve)) + token.balanceOf(address(health))
            + token.balanceOf(address(this)) + token.balanceOf(DEAD);
        uint256 supply = token.totalSupply();
        return supply > excluded ? supply - excluded : 0;
    }

    /// @inheritdoc IFloorVault
    function floorPrice() public view returns (uint256) {
        return MathLib.floorPrice(_vaultEth, circulating());
    }

    /// @inheritdoc IFloorVault
    function capLeft() external view returns (uint256) {
        uint64 today = uint64(block.timestamp / Params.SECONDS_PER_DAY);
        uint256 startVault = today == lastCapDay ? dayStartVault : _vaultEth;
        uint256 used = today == lastCapDay ? dayUsedEth : 0;
        uint256 dailyCap = (startVault * Params.REDEEM_DAILY_CAP_BPS) / Params.BPS_DENOM;
        return dailyCap > used ? dailyCap - used : 0;
    }

    /// @inheritdoc IFloorVault
    function quoteRedeem(uint256 tokens) public view returns (uint256 ethOut, uint256 feeEth) {
        return MathLib.quoteRedeem(_vaultEth, circulating(), tokens);
    }

    /// @inheritdoc IFloorVault
    function redeem(uint256 tokens, uint256 minEthOut, address recipient)
        external
        nonReentrant
        returns (uint256 ethOut)
    {
        if (tokens == 0) revert Errors.ZeroAmount();
        if (recipient == address(0)) revert Errors.ZeroAddress();
        if (curve.phase() != IBondingCurve.Phase.Graduated) revert Errors.WrongState();

        IHealthMonitor.State st = health.state();
        if (
            st != IHealthMonitor.State.Healthy && st != IHealthMonitor.State.Watch
                && st != IHealthMonitor.State.Warning
        ) {
            revert Errors.WrongState();
        }

        uint64 acquiredAt = token.lastAcquired(msg.sender);
        if (acquiredAt != 0 && block.timestamp < uint256(acquiredAt) + Params.REDEEM_HOLD) {
            revert Errors.HoldPeriod();
        }

        uint64 today = uint64(block.timestamp / Params.SECONDS_PER_DAY);
        if (today != lastCapDay) {
            lastCapDay = today;
            dayStartVault = _vaultEth;
            dayUsedEth = 0;
        }

        uint256 dailyCap = (dayStartVault * Params.REDEEM_DAILY_CAP_BPS) / Params.BPS_DENOM;

        uint256 feeEth;
        (ethOut, feeEth) = quoteRedeem(tokens);
        if (ethOut == 0 || ethOut < minEthOut) revert Errors.SlippageExceeded();
        if (dayUsedEth + ethOut > dailyCap) revert Errors.DailyCapReached();

        dayUsedEth += ethOut;
        _vaultEth -= ethOut;

        token.burnFor(msg.sender, tokens);
        SafeTransferLib.safeTransferETH(recipient, ethOut);

        emit Redeemed(address(token), msg.sender, tokens, ethOut, feeEth, floorPrice());
    }

    function _deposit(uint8 kind) private {
        if (msg.value == 0) return;
        _vaultEth += msg.value;
        emit VaultDeposit(address(token), msg.sender, msg.value, kind);
    }

    function _isAuthorizedDepositor(address caller) private view returns (bool) {
        return caller == factory || caller == address(curve) || caller == pool
            || caller == feeSplitter || caller == address(health);
    }

    function _defaultDepositKind(address caller) private view returns (uint8) {
        if (caller == factory) return 0;
        if (caller == address(curve)) return 2;
        if (caller == feeSplitter) return 3;
        if (caller == pool || caller == address(health)) return 3;
        revert Errors.Unauthorized();
    }
}
