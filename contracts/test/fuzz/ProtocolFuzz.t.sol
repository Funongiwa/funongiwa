// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {TestBase} from "../utils/TestBase.sol";
import {Params} from "../../src/Params.sol";
import {MathLib} from "../../src/libs/MathLib.sol";
import {ILaunchFactory} from "../../src/interfaces/ILaunchFactory.sol";
import {IBondingCurve} from "../../src/interfaces/IBondingCurve.sol";
import {IPool} from "../../src/interfaces/IPool.sol";
import {LaunchToken} from "../../src/LaunchToken.sol";

contract ProtocolFuzzTest is TestBase {
    address internal alice = makeAddr("alice");

    function testFuzz_CurveBuyConservationAndNoRoundTripProfit(
        uint256 ethReserve,
        uint256 grossEth,
        uint256 elapsed
    ) public pure {
        ethReserve = bound(ethReserve, 0, Params.GRAD_RAISE - 1);
        grossEth = bound(grossEth, Params.GRAD_RAISE / 6_000_000, Params.GRAD_RAISE * 4);
        elapsed = bound(elapsed, 0, Params.EARLY_CAP_WINDOW * 2);

        // Derive consistent tokensSold for ethReserve
        uint256 x = Params.X0 + ethReserve;
        uint256 y = MathLib.ceilDiv(Params.K, x);
        uint256 tokensSold = Params.Y0 > y ? Params.Y0 - y : 0;
        if (tokensSold >= Params.CURVE_TOKENS) return;

        MathLib.CurveBuyResult memory r =
            MathLib.quoteCurveBuy(ethReserve, tokensSold, grossEth, elapsed);

        // Exact ETH conservation
        assertEq(r.netEthUsed + r.feeEth + r.refundEth, grossEth, "ETH conservation");
        assertEq(r.baseFeeEth + r.excessFeeEth, r.feeEth, "Fee conservation");
        assertLe(tokensSold + r.tokensOut, Params.CURVE_TOKENS, "Never oversells curve");
        assertLe(ethReserve + r.netEthUsed, Params.GRAD_RAISE, "Never exceeds raise");

        if (r.completes) {
            assertEq(tokensSold + r.tokensOut, Params.CURVE_TOKENS, "Exact completion tokens");
            assertEq(ethReserve + r.netEthUsed, Params.GRAD_RAISE, "Exact completion raise");
        }

        // Immediate sell of bought tokens must never return more than grossUsed or netEthUsed
        if (r.tokensOut > 0 && !r.completes) {
            (uint256 sellGross, uint256 sellNet,) = MathLib.quoteCurveSell(
                ethReserve + r.netEthUsed, tokensSold + r.tokensOut, r.tokensOut
            );
            assertLe(sellGross, r.netEthUsed, "No gross round-trip arbitrage");
            assertLt(sellNet, r.grossUsed, "No net round-trip arbitrage");
        }
    }

    function testFuzz_PoolConstantProductMonotonicAndNoArb(
        uint256 ethR,
        uint256 tokR,
        uint256 ethIn
    ) public pure {
        ethR = bound(ethR, 0.1 ether, 1000 ether);
        tokR = bound(tokR, 1e20, Params.REF_SUPPLY);
        ethIn = bound(ethIn, 1e12, 50 ether);

        (uint256 tokensOut, uint256 feeEth, uint256 netEth) =
            MathLib.quotePoolBuy(ethR, tokR, ethIn);
        assertEq(feeEth + netEth, ethIn);
        if (tokensOut == 0 || tokensOut >= tokR) return;

        uint256 ethAfter = ethR + netEth;
        uint256 tokAfter = tokR - tokensOut;
        // k = ethR * tokR never decreases
        assertGe(ethAfter * tokAfter, ethR * tokR, "Pool k decreased on buy");

        // Immediate sell returns strictly less ETH than ethIn
        (uint256 grossSell, uint256 netSell,) = MathLib.quotePoolSell(ethAfter, tokAfter, tokensOut);
        assertLe(grossSell, netEth, "Pool sell gross exceeds buy net");
        assertLt(netSell, ethIn, "Pool round-trip profit");
    }

    function testFuzz_FloorRedeemNeverLowersFloorPrice(
        uint256 vaultEth,
        uint256 circulating,
        uint256 redeemTokens
    ) public pure {
        vaultEth = bound(vaultEth, 0.1 ether, 1000 ether);
        circulating = bound(circulating, Params.FLOOR_MIN_DENOM + 1e24, Params.REF_SUPPLY);
        redeemTokens = bound(redeemTokens, 1e18, circulating - Params.FLOOR_MIN_DENOM);

        uint256 floorBefore = MathLib.floorPrice(vaultEth, circulating);
        (uint256 ethOut,) = MathLib.quoteRedeem(vaultEth, circulating, redeemTokens);
        if (ethOut == 0) return;

        uint256 floorAfter = MathLib.floorPrice(vaultEth - ethOut, circulating - redeemTokens);
        assertGe(floorAfter, floorBefore, "Redemption lowered floor price");
    }

    function testFuzz_CreatorShareAlwaysInBounds(uint256 elapsed, uint16 retentionBps) public pure {
        retentionBps = uint16(bound(retentionBps, 0, Params.BPS_DENOM));
        uint16 share = MathLib.creatorShareBps(elapsed, retentionBps);
        assertGe(share, Params.CREATOR_MIN_BPS);
        assertLe(share, Params.FEE_SPLIT_CREATOR_MAX_BPS);
    }

    function testFuzz_CurveQuoteEqualsExecution(uint256 buyEth, uint256 sellFracBps) public {
        buyEth = bound(buyEth, Params.GRAD_RAISE / 1200, Params.GRAD_RAISE / 75);
        sellFracBps = bound(sellFracBps, 100, 10_000);

        ILaunchFactory.Launch memory l = _launchDefault("QEX1", 0, Params.MIN_SEED);
        vm.warp(block.timestamp + Params.EARLY_CAP_WINDOW + 1);

        IBondingCurve curve = IBondingCurve(l.curve);
        (uint256 quotedOut,,,) = curve.quoteBuy(buyEth);

        vm.deal(alice, buyEth);
        vm.prank(alice);
        uint256 actualOut = curve.buy{value: buyEth}(1, alice);
        assertEq(actualOut, quotedOut, "Curve buy quote != execution");

        uint256 sellAmt = (actualOut * sellFracBps) / Params.BPS_DENOM;
        if (sellAmt == 0) return;
        (uint256 quotedSellNet,) = curve.quoteSell(sellAmt);

        vm.startPrank(alice);
        LaunchToken(l.token).approve(l.curve, sellAmt);
        uint256 actualSellNet = curve.sell(sellAmt, 0, alice);
        vm.stopPrank();
        assertEq(actualSellNet, quotedSellNet, "Curve sell quote != execution");
    }

    function testFuzz_PoolQuoteEqualsExecutionAndFeeSums(uint256 buyEth, uint256 sellFracBps)
        public
    {
        buyEth = bound(buyEth, Params.GRAD_RAISE / 1200, Params.GRAD_RAISE / 6);
        sellFracBps = bound(sellFracBps, 100, 10_000);

        ILaunchFactory.Launch memory l = _launchDefault("QEX2", 0, Params.MIN_SEED);
        _graduateLaunch(l);

        IPool pool = IPool(l.pool);
        (uint256 quotedOut, uint256 feeBefore) = pool.quoteBuy(buyEth);

        uint256 totalBefore = splitter.creatorAccrued(l.token) + splitter.treasuryAccrued(l.token)
            + splitter.buybackEscrow(l.token) + l.vault.balance + l.rewards.balance;

        vm.deal(alice, buyEth);
        vm.prank(alice);
        uint256 actualOut = pool.buy{value: buyEth}(1, alice);
        assertEq(actualOut, quotedOut, "Pool buy quote != execution");

        uint256 totalAfter = splitter.creatorAccrued(l.token) + splitter.treasuryAccrued(l.token)
            + splitter.buybackEscrow(l.token) + l.vault.balance + l.rewards.balance;
        assertEq(totalAfter - totalBefore, feeBefore, "Fee split did not sum to exact fee");

        uint256 sellAmt = (actualOut * sellFracBps) / Params.BPS_DENOM;
        if (sellAmt == 0) return;
        (uint256 quotedSellNet,) = pool.quoteSell(sellAmt);

        vm.startPrank(alice);
        LaunchToken(l.token).approve(l.pool, sellAmt);
        uint256 actualSellNet = pool.sell(sellAmt, 0, alice);
        vm.stopPrank();
        assertEq(actualSellNet, quotedSellNet, "Pool sell quote != execution");
    }
}
