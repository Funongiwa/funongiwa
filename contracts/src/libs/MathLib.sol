// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Params} from "../Params.sol";

/// @title MathLib
/// @notice Pure integer math matching Section 2 of the FunOnGiwa specification.
/// @dev All rounding is performed in the protocol's favour.
library MathLib {
    struct CurveBuyResult {
        uint256 tokensOut;
        uint256 feeEth;
        uint256 baseFeeEth;
        uint256 excessFeeEth;
        uint256 grossUsed;
        uint256 netEthUsed;
        uint256 refundEth;
        bool completes;
    }

    /// @notice Ceiling division of `a` by `b`.
    function ceilDiv(uint256 a, uint256 b) internal pure returns (uint256) {
        if (a == 0) return 0;
        return ((a - 1) / b) + 1;
    }

    /// @notice Curve fee in bps given seconds elapsed since launch creation.
    function curveFeeBps(uint256 elapsed) internal pure returns (uint16) {
        if (elapsed >= Params.EARLY_DURATION) {
            return Params.FEE_BPS;
        }
        uint256 remaining = Params.EARLY_DURATION - elapsed;
        uint256 decay = (uint256(Params.EARLY_FEE_START_BPS - Params.FEE_BPS) * remaining)
            / Params.EARLY_DURATION;
        return uint16(Params.FEE_BPS + decay);
    }

    /// @notice Maximum token balance per wallet during bonding curve phase.
    function curveWalletCap(uint256 elapsed) internal pure returns (uint256) {
        uint256 capBps =
            elapsed < Params.EARLY_CAP_WINDOW ? Params.WALLET_CAP_EARLY_BPS : Params.WALLET_CAP_BPS;
        return (Params.REF_SUPPLY * capBps) / Params.BPS_DENOM;
    }

    /// @notice Quotes a buy on the virtual constant-product bonding curve.
    function quoteCurveBuy(
        uint256 ethReserve,
        uint256 tokensSold,
        uint256 grossEth,
        uint256 elapsed
    ) internal pure returns (CurveBuyResult memory r) {
        if (grossEth == 0 || tokensSold >= Params.CURVE_TOKENS) {
            r.refundEth = grossEth;
            r.completes = tokensSold >= Params.CURVE_TOKENS;
            return r;
        }

        uint256 feeBps = curveFeeBps(elapsed);
        uint256 grossFee = ceilDiv(grossEth * feeBps, Params.BPS_DENOM);
        uint256 net = grossEth - grossFee;

        uint256 x = Params.X0 + ethReserve;
        uint256 y = Params.Y0 - tokensSold;
        uint256 newY = ceilDiv(Params.K, x + net);
        uint256 rawTokensOut = y > newY ? y - newY : 0;

        if (tokensSold + rawTokensOut >= Params.CURVE_TOKENS) {
            return _quoteCurveBuyCompleting(ethReserve, tokensSold, grossEth, feeBps);
        }

        uint256 baseFee = ceilDiv(grossEth * Params.FEE_BPS, Params.BPS_DENOM);
        r.tokensOut = rawTokensOut;
        r.feeEth = grossFee;
        r.baseFeeEth = baseFee;
        r.excessFeeEth = grossFee > baseFee ? grossFee - baseFee : 0;
        r.grossUsed = grossEth;
        r.netEthUsed = net;
        r.refundEth = 0;
        r.completes = false;
    }

    function _quoteCurveBuyCompleting(
        uint256 ethReserve,
        uint256 tokensSold,
        uint256 grossEth,
        uint256 feeBps
    ) private pure returns (CurveBuyResult memory r) {
        r.completes = true;
        r.tokensOut = Params.CURVE_TOKENS - tokensSold;
        uint256 targetReserve = ceilDiv(Params.K, Params.Y0 - Params.CURVE_TOKENS) - Params.X0;
        uint256 netNeeded = targetReserve > ethReserve ? targetReserve - ethReserve : 0;
        uint256 grossUsed = ceilDiv(netNeeded * Params.BPS_DENOM, Params.BPS_DENOM - feeBps);
        if (grossUsed > grossEth) {
            grossUsed = grossEth;
        }
        uint256 feeEth = grossUsed > netNeeded ? grossUsed - netNeeded : 0;
        uint256 rawBaseFee = ceilDiv(grossUsed * Params.FEE_BPS, Params.BPS_DENOM);
        uint256 baseFeeEth = rawBaseFee > feeEth ? feeEth : rawBaseFee;

        r.grossUsed = grossUsed;
        r.netEthUsed = netNeeded;
        r.feeEth = feeEth;
        r.baseFeeEth = baseFeeEth;
        r.excessFeeEth = feeEth - baseFeeEth;
        r.refundEth = grossEth - grossUsed;
    }

    /// @notice Quotes a sell on the bonding curve.
    function quoteCurveSell(uint256 ethReserve, uint256 tokensSold, uint256 tokensIn)
        internal
        pure
        returns (uint256 grossEth, uint256 netEth, uint256 feeEth)
    {
        if (tokensIn == 0 || ethReserve == 0 || tokensSold == 0) {
            return (0, 0, 0);
        }
        uint256 effectiveIn = tokensIn > tokensSold ? tokensSold : tokensIn;
        uint256 x = Params.X0 + ethReserve;
        uint256 y = Params.Y0 - tokensSold;
        uint256 newX = ceilDiv(Params.K, y + effectiveIn);
        grossEth = x > newX ? x - newX : 0;
        if (grossEth > ethReserve) {
            grossEth = ethReserve;
        }
        feeEth = ceilDiv(grossEth * Params.FEE_BPS, Params.BPS_DENOM);
        netEth = grossEth > feeEth ? grossEth - feeEth : 0;
    }

    /// @notice Quotes a buy on the constant-product official pool.
    function quotePoolBuy(uint256 ethR, uint256 tokenR, uint256 ethIn)
        internal
        pure
        returns (uint256 tokensOut, uint256 feeEth, uint256 netEth)
    {
        if (ethIn == 0 || ethR == 0 || tokenR == 0) {
            return (0, 0, 0);
        }
        feeEth = ceilDiv(ethIn * Params.FEE_BPS, Params.BPS_DENOM);
        netEth = ethIn > feeEth ? ethIn - feeEth : 0;
        tokensOut = (tokenR * netEth) / (ethR + netEth);
    }

    /// @notice Quotes a sell on the constant-product official pool.
    function quotePoolSell(uint256 ethR, uint256 tokenR, uint256 tokensIn)
        internal
        pure
        returns (uint256 grossEth, uint256 netEth, uint256 feeEth)
    {
        if (tokensIn == 0 || ethR == 0 || tokenR == 0) {
            return (0, 0, 0);
        }
        grossEth = (ethR * tokensIn) / (tokenR + tokensIn);
        feeEth = ceilDiv(grossEth * Params.FEE_BPS, Params.BPS_DENOM);
        netEth = grossEth > feeEth ? grossEth - feeEth : 0;
    }

    /// @notice Floor denominator clamped at `FLOOR_MIN_DENOM`.
    function floorDenom(uint256 circulating) internal pure returns (uint256) {
        return circulating > Params.FLOOR_MIN_DENOM ? circulating : Params.FLOOR_MIN_DENOM;
    }

    /// @notice Floor price in wei per whole token (1e18).
    function floorPrice(uint256 vaultEth, uint256 circulating) internal pure returns (uint256) {
        if (vaultEth == 0) return 0;
        return (vaultEth * Params.WAD) / floorDenom(circulating);
    }

    /// @notice Quotes a floor vault redemption.
    function quoteRedeem(uint256 vaultEth, uint256 circulating, uint256 tokens)
        internal
        pure
        returns (uint256 ethOut, uint256 feeEth)
    {
        if (vaultEth == 0 || tokens == 0) return (0, 0);
        uint256 gross = (tokens * vaultEth) / floorDenom(circulating);
        ethOut = (gross * (Params.BPS_DENOM - Params.REDEEM_FEE_BPS)) / Params.BPS_DENOM;
        feeEth = gross - ethOut;
    }

    /// @notice Creator fee share (in bps of total trade fee).
    function creatorShareBps(uint256 elapsedSinceGrad, uint16 retentionBps)
        internal
        pure
        returns (uint16)
    {
        if (elapsedSinceGrad < uint256(Params.CREATOR_FIXED_DAYS) * Params.SECONDS_PER_DAY) {
            return Params.CREATOR_FIXED_BPS;
        }
        uint256 raw = (uint256(Params.FEE_SPLIT_CREATOR_MAX_BPS) * retentionBps) / Params.BPS_DENOM;
        if (raw < Params.CREATOR_MIN_BPS) return Params.CREATOR_MIN_BPS;
        if (raw > Params.FEE_SPLIT_CREATOR_MAX_BPS) return Params.FEE_SPLIT_CREATOR_MAX_BPS;
        return uint16(raw);
    }
}
