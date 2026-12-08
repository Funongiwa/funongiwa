// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {Errors} from "./libs/Errors.sol";
import {MathLib} from "./libs/MathLib.sol";
import {IPool} from "./interfaces/IPool.sol";
import {ILaunchToken} from "./interfaces/ILaunchToken.sol";
import {IHealthMonitor} from "./interfaces/IHealthMonitor.sol";
import {IFeeSplitter} from "./interfaces/IFeeSplitter.sol";

/// @title Pool
/// @notice Protocol-owned constant-product AMM pool seeded atomically at graduation.
/// @dev No LP tokens, no add/remove liquidity, reserves only exit via `dissolve` in WindDown.
contract Pool is ReentrancyGuard, IPool {
    address public immutable factory;

    bool private _initialized;
    bool public seeded;
    bool public dissolved;

    ILaunchToken public token;
    address public curve;
    IHealthMonitor public health;
    IFeeSplitter public feeSplitter;

    uint256 private _ethReserve;
    uint256 private _tokenReserve;

    constructor(address factory_) {
        if (factory_ == address(0)) revert Errors.ZeroAddress();
        factory = factory_;
        _initialized = true;
    }

    /// @inheritdoc IPool
    function initialize(address token_, address curve_, address health_, address feeSplitter_)
        external
    {
        if (msg.sender != factory) revert Errors.Unauthorized();
        if (_initialized) revert Errors.AlreadyInitialized();
        if (
            token_ == address(0) || curve_ == address(0) || health_ == address(0)
                || feeSplitter_ == address(0)
        ) {
            revert Errors.ZeroAddress();
        }
        _initialized = true;
        token = ILaunchToken(token_);
        curve = curve_;
        health = IHealthMonitor(health_);
        feeSplitter = IFeeSplitter(feeSplitter_);
    }

    /// @inheritdoc IPool
    function seed(uint256 tokenAmount) external payable nonReentrant {
        if (msg.sender != curve) revert Errors.Unauthorized();
        if (seeded || dissolved) revert Errors.WrongState();
        if (msg.value == 0 || tokenAmount == 0) revert Errors.ZeroAmount();
        if (token.balanceOf(address(this)) < tokenAmount) revert Errors.WrongState();

        seeded = true;
        _ethReserve = msg.value;
        _tokenReserve = tokenAmount;
    }

    /// @inheritdoc IPool
    function buy(uint256 minTokensOut, address recipient)
        external
        payable
        nonReentrant
        returns (uint256 tokensOut)
    {
        _requireTradable();
        if (msg.value == 0) revert Errors.ZeroAmount();
        if (recipient == address(0)) revert Errors.ZeroAddress();

        (uint256 out, uint256 feeEth, uint256 netEth) =
            MathLib.quotePoolBuy(_ethReserve, _tokenReserve, msg.value);
        if (out == 0 || out < minTokensOut || out >= _tokenReserve) {
            revert Errors.SlippageExceeded();
        }

        _ethReserve += netEth;
        _tokenReserve -= out;
        tokensOut = out;

        if (feeEth > 0) {
            feeSplitter.route{value: feeEth}(address(token));
        }
        bool ok = token.transfer(recipient, out);
        if (!ok) revert Errors.WrongState();
        health.recordTrade(recipient, msg.value);

        emit Trade(
            address(token), recipient, true, msg.value, out, feeEth, _ethReserve, _tokenReserve, 1
        );
    }

    /// @inheritdoc IPool
    function sell(uint256 tokensIn, uint256 minEthOut, address recipient)
        external
        nonReentrant
        returns (uint256 ethOut)
    {
        return _sell(tokensIn, minEthOut, recipient);
    }

    /// @inheritdoc IPool
    function sellWithPermit(
        uint256 tokensIn,
        uint256 minEthOut,
        address recipient,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant returns (uint256 ethOut) {
        token.permit(msg.sender, address(this), tokensIn, deadline, v, r, s);
        return _sell(tokensIn, minEthOut, recipient);
    }

    /// @inheritdoc IPool
    function quoteBuy(uint256 ethIn) external view returns (uint256 tokensOut, uint256 feeEth) {
        (tokensOut, feeEth,) = MathLib.quotePoolBuy(_ethReserve, _tokenReserve, ethIn);
    }

    /// @inheritdoc IPool
    function quoteSell(uint256 tokensIn) external view returns (uint256 netEth, uint256 feeEth) {
        (, netEth, feeEth) = MathLib.quotePoolSell(_ethReserve, _tokenReserve, tokensIn);
    }

    /// @inheritdoc IPool
    function reserves() external view returns (uint256 ethR, uint256 tokenR) {
        return (_ethReserve, _tokenReserve);
    }

    /// @inheritdoc IPool
    function dissolve() external nonReentrant {
        if (msg.sender != address(health)) revert Errors.Unauthorized();
        if (dissolved) revert Errors.WrongState();

        dissolved = true;
        _ethReserve = 0;
        _tokenReserve = 0;

        uint256 tokBal = token.balanceOf(address(this));
        if (tokBal > 0) {
            token.burn(tokBal);
        }

        uint256 ethBal = address(this).balance;
        if (ethBal > 0) {
            SafeTransferLib.safeTransferETH(address(health), ethBal);
        }
    }

    function _sell(uint256 tokensIn, uint256 minEthOut, address recipient)
        private
        returns (uint256 ethOut)
    {
        _requireTradable();
        if (tokensIn == 0) revert Errors.ZeroAmount();
        if (recipient == address(0)) revert Errors.ZeroAddress();

        (uint256 grossEth, uint256 netEth, uint256 feeEth) =
            MathLib.quotePoolSell(_ethReserve, _tokenReserve, tokensIn);
        if (netEth == 0 || netEth < minEthOut || grossEth > _ethReserve) {
            revert Errors.SlippageExceeded();
        }

        _ethReserve -= grossEth;
        _tokenReserve += tokensIn;
        ethOut = netEth;

        SafeTransferLib.safeTransferFrom(address(token), msg.sender, address(this), tokensIn);
        if (feeEth > 0) {
            feeSplitter.route{value: feeEth}(address(token));
        }
        SafeTransferLib.safeTransferETH(recipient, netEth);
        health.recordTrade(msg.sender, grossEth);

        emit Trade(
            address(token),
            msg.sender,
            false,
            grossEth,
            tokensIn,
            feeEth,
            _ethReserve,
            _tokenReserve,
            1
        );
    }

    function _requireTradable() private view {
        if (!seeded || dissolved) revert Errors.WrongState();
        IHealthMonitor.State st = health.state();
        if (
            st != IHealthMonitor.State.Healthy && st != IHealthMonitor.State.Watch
                && st != IHealthMonitor.State.Warning
        ) {
            revert Errors.WrongState();
        }
    }
}
