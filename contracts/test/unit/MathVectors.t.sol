// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Params} from "../../src/Params.sol";
import {MathLib} from "../../src/libs/MathLib.sol";

/// @title MathVectorsTest
/// @notice Verifies every Section 2 canonical vector and exports bit-exact Solidity
///         outputs to `packages/sdk/fixtures/vectors.json` for TypeScript parity tests.
contract MathVectorsTest is Test {
    string internal constant FIXTURE_PATH = "../packages/sdk/fixtures/vectors.json";

    function test_Section2_CanonicalVectorsAndExportFixtures() public {
        string memory root = "root";
        (uint256 poolEth, uint256 gradVaultEth) = _serializeCanonical(root);
        _serializeCurveQuotes(root);
        string memory json = _serializePoolFloorAndCreator(root, poolEth, gradVaultEth);
        vm.writeJson(json, string.concat(vm.projectRoot(), "/", FIXTURE_PATH));
    }

    function _serializeCanonical(string memory root)
        internal
        returns (uint256 poolEth, uint256 gradVaultEth)
    {
        uint256 startPrice = (Params.X0 * Params.WAD) / Params.Y0;
        assertEq(startPrice, 2_327_586_206);

        uint256 gradPrice =
            ((Params.X0 + Params.GRAD_RAISE) * Params.WAD) / (Params.Y0 - Params.CURVE_TOKENS);
        assertEq(gradPrice, 24_166_666_666);

        uint256 netBuy01Tokens = Params.Y0 - MathLib.ceilDiv(Params.K, Params.X0 + 0.1 ether);
        assertEq(netBuy01Tokens, 41_428_571_428_571_428_571_428_571);

        uint256 requiredRaise =
            MathLib.ceilDiv(Params.K, Params.Y0 - Params.CURVE_TOKENS) - Params.X0;
        assertEq(requiredRaise, Params.GRAD_RAISE);

        poolEth = (Params.GRAD_RAISE * Params.POOL_SHARE_BPS) / Params.BPS_DENOM;
        assertEq(poolEth, 3.6 ether);
        uint256 poolPrice = (poolEth * Params.WAD) / Params.POOL_TOKENS;
        assertEq(poolPrice, 24_000_000_000);

        gradVaultEth =
            Params.MIN_SEED + (Params.GRAD_RAISE * Params.VAULT_SHARE_BPS) / Params.BPS_DENOM;
        assertEq(gradVaultEth, 2.5 ether);
        uint256 gradFloorPrice = MathLib.floorPrice(gradVaultEth, Params.CURVE_TOKENS);
        assertEq(gradFloorPrice, 3_125_000_000);

        vm.serializeString(root, "startPriceWei", vm.toString(startPrice));
        vm.serializeString(root, "gradPriceWei", vm.toString(gradPrice));
        vm.serializeString(root, "netBuy01Tokens", vm.toString(netBuy01Tokens));
        vm.serializeString(root, "requiredRaiseWei", vm.toString(requiredRaise));
        vm.serializeString(root, "poolSeedEthWei", vm.toString(poolEth));
        vm.serializeString(root, "poolSeedPriceWei", vm.toString(poolPrice));
        vm.serializeString(root, "gradVaultEthWei", vm.toString(gradVaultEth));
        vm.serializeString(root, "gradFloorPriceWei", vm.toString(gradFloorPrice));
    }

    function _serializeCurveQuotes(string memory root) internal {
        MathLib.CurveBuyResult memory buyEarly = MathLib.quoteCurveBuy(0, 0, 0.25 ether, 60);
        vm.serializeString(root, "buyEarlyTokensOut", vm.toString(buyEarly.tokensOut));
        vm.serializeString(root, "buyEarlyFeeEth", vm.toString(buyEarly.feeEth));
        vm.serializeString(root, "buyEarlyBaseFeeEth", vm.toString(buyEarly.baseFeeEth));
        vm.serializeString(root, "buyEarlyExcessFeeEth", vm.toString(buyEarly.excessFeeEth));
        vm.serializeString(root, "buyEarlyNetEthUsed", vm.toString(buyEarly.netEthUsed));

        MathLib.CurveBuyResult memory buyPostEarly =
            MathLib.quoteCurveBuy(1.5 ether, 300_000_000 * Params.WAD, 0.5 ether, 600);
        vm.serializeString(root, "buyPostEarlyTokensOut", vm.toString(buyPostEarly.tokensOut));
        vm.serializeString(root, "buyPostEarlyFeeEth", vm.toString(buyPostEarly.feeEth));
        vm.serializeString(root, "buyPostEarlyNetEthUsed", vm.toString(buyPostEarly.netEthUsed));

        (uint256 sellGross, uint256 sellNet, uint256 sellFee) = MathLib.quoteCurveSell(
            buyPostEarly.netEthUsed + 1.5 ether,
            300_000_000 * Params.WAD + buyPostEarly.tokensOut,
            50_000_000 * Params.WAD
        );
        vm.serializeString(root, "curveSellGrossEth", vm.toString(sellGross));
        vm.serializeString(root, "curveSellNetEth", vm.toString(sellNet));
        vm.serializeString(root, "curveSellFeeEth", vm.toString(sellFee));

        MathLib.CurveBuyResult memory buyCompleting =
            MathLib.quoteCurveBuy(0, 0, 10 ether, Params.EARLY_DURATION);
        vm.serializeString(root, "buyCompletingTokensOut", vm.toString(buyCompleting.tokensOut));
        vm.serializeString(root, "buyCompletingNetEthUsed", vm.toString(buyCompleting.netEthUsed));
        vm.serializeString(root, "buyCompletingFeeEth", vm.toString(buyCompleting.feeEth));
        vm.serializeString(root, "buyCompletingRefundEth", vm.toString(buyCompleting.refundEth));
    }

    function _serializePoolFloorAndCreator(
        string memory root,
        uint256 poolEth,
        uint256 gradVaultEth
    ) internal returns (string memory json) {
        (uint256 poolBuyOut, uint256 poolBuyFee, uint256 poolBuyNet) =
            MathLib.quotePoolBuy(poolEth, Params.POOL_TOKENS, 0.4 ether);
        vm.serializeString(root, "poolBuyTokensOut", vm.toString(poolBuyOut));
        vm.serializeString(root, "poolBuyFeeEth", vm.toString(poolBuyFee));
        vm.serializeString(root, "poolBuyNetEth", vm.toString(poolBuyNet));

        (uint256 poolSellGross, uint256 poolSellNet, uint256 poolSellFee) =
            MathLib.quotePoolSell(poolEth + poolBuyNet, Params.POOL_TOKENS - poolBuyOut, poolBuyOut);
        vm.serializeString(root, "poolSellGrossEth", vm.toString(poolSellGross));
        vm.serializeString(root, "poolSellNetEth", vm.toString(poolSellNet));
        vm.serializeString(root, "poolSellFeeEth", vm.toString(poolSellFee));

        (uint256 redeemOut, uint256 redeemFee) =
            MathLib.quoteRedeem(gradVaultEth, Params.CURVE_TOKENS, 80_000_000 * Params.WAD);
        vm.serializeString(root, "redeemEthOut", vm.toString(redeemOut));
        vm.serializeString(root, "redeemFeeEth", vm.toString(redeemFee));
        vm.serializeString(
            root,
            "smallCircFloorPriceWei",
            vm.toString(MathLib.floorPrice(gradVaultEth, 1_000_000 * Params.WAD))
        );

        vm.serializeString(
            root, "creatorShareDay10", vm.toString(uint256(MathLib.creatorShareBps(10 days, 9000)))
        );
        vm.serializeString(
            root,
            "creatorShareDay40Low",
            vm.toString(uint256(MathLib.creatorShareBps(40 days, 1000)))
        );
        vm.serializeString(
            root,
            "creatorShareDay40Mid",
            vm.toString(uint256(MathLib.creatorShareBps(40 days, 6000)))
        );
        json = vm.serializeString(
            root,
            "creatorShareDay40Max",
            vm.toString(uint256(MathLib.creatorShareBps(40 days, 10_000)))
        );
    }
}
