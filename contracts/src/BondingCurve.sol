// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {Params} from "./Params.sol";
import {Errors} from "./libs/Errors.sol";
import {MathLib} from "./libs/MathLib.sol";
import {IBondingCurve} from "./interfaces/IBondingCurve.sol";
import {ILaunchToken} from "./interfaces/ILaunchToken.sol";
import {IPool} from "./interfaces/IPool.sol";
import {IFloorVault} from "./interfaces/IFloorVault.sol";
import {ICreatorVesting} from "./interfaces/ICreatorVesting.sol";
import {IHealthMonitor} from "./interfaces/IHealthMonitor.sol";
import {IFeeSplitter} from "./interfaces/IFeeSplitter.sol";

/// @title BondingCurve
/// @notice Virtual constant-product pre-bond trading curve with atomic graduation and expiry.
contract BondingCurve is ReentrancyGuard, IBondingCurve {
    address public immutable factory;

    bool private _initialized;
    ILaunchToken public token;
    IPool public pool;
    IFloorVault public vault;
    ICreatorVesting public vesting;
    IHealthMonitor public health;
    IFeeSplitter public feeSplitter;

    Phase public phase;
    uint256 public tokensSold;
    uint256 public ethReserve;
    uint64 public lastTradeAt;
    uint64 public createdAt;

    mapping(address => uint256) public lastBuyBlock;

    constructor(address factory_) {
        if (factory_ == address(0)) revert Errors.ZeroAddress();
        factory = factory_;
        _initialized = true;
    }

    /// @inheritdoc IBondingCurve
    function initialize(
        address token_,
        address pool_,
        address vault_,
        address vesting_,
        address health_,
        address feeSplitter_
    ) external {
        if (msg.sender != factory) revert Errors.Unauthorized();
        if (_initialized) revert Errors.AlreadyInitialized();
        if (
            token_ == address(0) || pool_ == address(0) || vault_ == address(0)
                || vesting_ == address(0) || health_ == address(0) || feeSplitter_ == address(0)
        ) {
            revert Errors.ZeroAddress();
        }
        _initialized = true;
        token = ILaunchToken(token_);
        pool = IPool(pool_);
        vault = IFloorVault(vault_);
        vesting = ICreatorVesting(vesting_);
        health = IHealthMonitor(health_);
        feeSplitter = IFeeSplitter(feeSplitter_);
        phase = Phase.Active;
        createdAt = uint64(block.timestamp);
        lastTradeAt = uint64(block.timestamp);
    }

    /// @inheritdoc IBondingCurve
    function currentFeeBps() public view returns (uint16) {
        return MathLib.curveFeeBps(block.timestamp - createdAt);
    }

    /// @inheritdoc IBondingCurve
    function quoteBuy(uint256 grossEth)
        external
        view
        returns (uint256 tokensOut, uint256 feeEth, uint256 grossUsed, bool completes)
    {
        MathLib.CurveBuyResult memory r = MathLib.quoteCurveBuy(
            ethReserve, tokensSold, grossEth, block.timestamp - createdAt
        );
        return (r.tokensOut, r.feeEth, r.grossUsed, r.completes);
    }

    /// @inheritdoc IBondingCurve
    function quoteSell(uint256 tokensIn) external view returns (uint256 netEth, uint256 feeEth) {
        (, netEth, feeEth) = MathLib.quoteCurveSell(ethReserve, tokensSold, tokensIn);
    }

    /// @inheritdoc IBondingCurve
    function buy(uint256 minTokensOut, address recipient)
        external
        payable
        nonReentrant
        returns (uint256 tokensOut)
    {
        if (phase != Phase.Active) revert Errors.WrongState();
        if (msg.value == 0) revert Errors.ZeroAmount();
        if (recipient == address(0)) revert Errors.ZeroAddress();
        if (lastBuyBlock[recipient] == block.number) revert Errors.OneBuyPerBlock();

        uint256 elapsed = block.timestamp - createdAt;
        MathLib.CurveBuyResult memory r =
            MathLib.quoteCurveBuy(ethReserve, tokensSold, msg.value, elapsed);

        uint256 cap = MathLib.curveWalletCap(elapsed);
        if (token.balanceOf(recipient) + r.tokensOut > cap) revert Errors.WalletCapExceeded();
        if (r.tokensOut == 0 || r.tokensOut < minTokensOut) revert Errors.SlippageExceeded();

        lastBuyBlock[recipient] = block.number;
        ethReserve += r.netEthUsed;
        tokensSold += r.tokensOut;
        lastTradeAt = uint64(block.timestamp);
        tokensOut = r.tokensOut;

        if (r.baseFeeEth > 0) {
            feeSplitter.route{value: r.baseFeeEth}(address(token));
        }
        if (r.excessFeeEth > 0) {
            vault.depositKind{value: r.excessFeeEth}(2);
        }

        bool ok = token.transfer(recipient, r.tokensOut);
        if (!ok) revert Errors.WrongState();
        health.recordTrade(recipient, r.grossUsed);

        emit Trade(
            address(token),
            recipient,
            true,
            r.grossUsed,
            r.tokensOut,
            r.feeEth,
            ethReserve,
            tokensSold,
            0
        );

        if (r.completes) {
            _graduate();
        }

        if (r.refundEth > 0) {
            SafeTransferLib.safeTransferETH(msg.sender, r.refundEth);
        }
    }

    /// @inheritdoc IBondingCurve
    function sell(uint256 tokensIn, uint256 minEthOut, address recipient)
        external
        nonReentrant
        returns (uint256 ethOut)
    {
        return _sell(tokensIn, minEthOut, recipient);
    }

    /// @inheritdoc IBondingCurve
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

    /// @inheritdoc IBondingCurve
    function expire() external nonReentrant {
        if (phase != Phase.Active) revert Errors.WrongState();
        if (
            block.timestamp
                < uint256(lastTradeAt) + uint256(Params.EXPIRY_DAYS) * Params.SECONDS_PER_DAY
        ) {
            revert Errors.NotExpired();
        }

        phase = Phase.Expired;
        vesting.burnAll();
        health.onExpired();
    }

    function _sell(uint256 tokensIn, uint256 minEthOut, address recipient)
        private
        returns (uint256 ethOut)
    {
        Phase p = phase;
        if (p != Phase.Active && p != Phase.Expired) revert Errors.WrongState();
        if (tokensIn == 0) revert Errors.ZeroAmount();
        if (recipient == address(0)) revert Errors.ZeroAddress();
        if (tokensIn > tokensSold) revert Errors.SlippageExceeded();

        (uint256 grossEth, uint256 netEth, uint256 feeEth) =
            MathLib.quoteCurveSell(ethReserve, tokensSold, tokensIn);
        if (netEth == 0 || netEth < minEthOut || grossEth > ethReserve) {
            revert Errors.SlippageExceeded();
        }

        ethReserve -= grossEth;
        tokensSold -= tokensIn;
        lastTradeAt = uint64(block.timestamp);
        ethOut = netEth;

        SafeTransferLib.safeTransferFrom(address(token), msg.sender, address(this), tokensIn);

        if (feeEth > 0) {
            if (p == Phase.Active) {
                feeSplitter.route{value: feeEth}(address(token));
            } else {
                vault.depositKind{value: feeEth}(3);
            }
        }

        SafeTransferLib.safeTransferETH(recipient, netEth);
        health.recordTrade(msg.sender, grossEth);

        emit Trade(
            address(token), msg.sender, false, grossEth, tokensIn, feeEth, ethReserve, tokensSold, 0
        );
    }

    function _graduate() private {
        phase = Phase.Graduated;
        uint256 raise = ethReserve;
        ethReserve = 0;

        uint256 poolEth = (raise * Params.POOL_SHARE_BPS) / Params.BPS_DENOM;
        uint256 vaultEth = raise - poolEth;

        vault.depositKind{value: vaultEth}(1);
        bool ok = token.transfer(address(pool), Params.POOL_TOKENS);
        if (!ok) revert Errors.WrongState();
        pool.seed{value: poolEth}(Params.POOL_TOKENS);
        vesting.start(uint64(block.timestamp));
        health.onGraduated();
        feeSplitter.releaseBuybackEscrow(address(token));

        emit Graduated(address(token), raise, poolEth, vaultEth, Params.POOL_TOKENS);
    }
}
