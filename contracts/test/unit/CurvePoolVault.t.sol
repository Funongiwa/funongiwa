// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {TestBase} from "../utils/TestBase.sol";
import {Params} from "../../src/Params.sol";
import {Errors} from "../../src/libs/Errors.sol";
import {ILaunchFactory} from "../../src/interfaces/ILaunchFactory.sol";
import {IBondingCurve} from "../../src/interfaces/IBondingCurve.sol";
import {IPool} from "../../src/interfaces/IPool.sol";
import {IFloorVault} from "../../src/interfaces/IFloorVault.sol";
import {IHolderRewards} from "../../src/interfaces/IHolderRewards.sol";
import {ICreatorVesting} from "../../src/interfaces/ICreatorVesting.sol";
import {LaunchToken} from "../../src/LaunchToken.sol";

contract CurvePoolVaultTest is TestBase {
    function test_EarlyFeeDecayAndCapsAndOneBuyPerBlock() public {
        ILaunchFactory.Launch memory l = _launchDefault("EARLY", 200, Params.MIN_SEED);
        IBondingCurve curve = IBondingCurve(l.curve);
        IFloorVault vault = IFloorVault(l.vault);

        // At t=0: fee is 1000 bps (10%); excess (9%) goes straight to vault
        assertEq(curve.currentFeeBps(), 1000);
        uint256 vaultBefore = vault.totalEth();

        address alice = makeAddr("alice");
        vm.deal(alice, 5 ether);

        vm.prank(alice);
        curve.buy{value: 0.05 ether}(1, alice);

        // Excess fee = 9% of 0.05 = 0.0045 ETH + feeSplitter floor share (15%+15% of 1% = 0.00015 ETH)
        assertGt(vault.totalEth(), vaultBefore + 0.0045 ether);

        // Second buy in same block reverts with OneBuyPerBlock
        vm.prank(alice);
        vm.expectRevert(Errors.OneBuyPerBlock.selector);
        curve.buy{value: 0.01 ether}(1, alice);

        // Next block: buying more than 2% early wallet cap reverts
        vm.roll(block.number + 1);
        vm.prank(alice);
        vm.expectRevert(Errors.WalletCapExceeded.selector);
        curve.buy{value: 1 ether}(1, alice);

        // After EARLY_DURATION (300s): fee is 100 bps
        vm.warp(block.timestamp + Params.EARLY_DURATION);
        assertEq(curve.currentFeeBps(), 100);
    }

    function test_CurveSellAndSellWithPermit() public {
        ILaunchFactory.Launch memory l = _launchDefault("PERM1", 0, Params.MIN_SEED);
        IBondingCurve curve = IBondingCurve(l.curve);
        LaunchToken tok = LaunchToken(l.token);

        uint256 pk = 0xA11CE;
        address trader = vm.addr(pk);
        vm.deal(trader, 2 ether);

        vm.warp(block.timestamp + Params.EARLY_DURATION + 1);
        vm.prank(trader);
        uint256 bought = curve.buy{value: 0.04 ether}(1, trader);
        assertEq(tok.balanceOf(trader), bought);

        uint256 half = bought / 2;
        uint256 deadline = block.timestamp + 600;
        (uint8 v, bytes32 r, bytes32 s) = _signPermit(tok, pk, l.curve, half, deadline);

        uint256 balBefore = trader.balance;
        vm.prank(trader);
        uint256 ethOut = curve.sellWithPermit(half, 1, trader, deadline, v, r, s);
        assertGt(ethOut, 0);
        assertEq(trader.balance - balBefore, ethOut);
        assertEq(tok.balanceOf(trader), bought - half);
    }

    function test_PoolTradesRedeemHoldAndDailyCap() public {
        ILaunchFactory.Launch memory l = _launchDefault("POOL1", 300, Params.MIN_SEED);
        _graduateLaunch(l);

        IPool pool = IPool(l.pool);
        IFloorVault vault = IFloorVault(l.vault);
        LaunchToken tok = LaunchToken(l.token);

        uint256 pk = 0xB0B;
        address bob = vm.addr(pk);
        vm.deal(bob, 10 ether);

        // Buy from pool sets lastAcquired -> triggers 1h REDEEM_HOLD
        vm.prank(bob);
        uint256 bought = pool.buy{value: 0.5 ether}(1, bob);
        assertGt(bought, 0);
        assertEq(tok.lastAcquired(bob), uint64(block.timestamp));

        // Immediate redeem reverts with HoldPeriod
        vm.prank(bob);
        vm.expectRevert(Errors.HoldPeriod.selector);
        vault.redeem(bought / 4, 1, bob);

        // Advance past REDEEM_HOLD (1h)
        vm.warp(block.timestamp + Params.REDEEM_HOLD + 1);

        // Redeem small amount succeeds and increases floor price (2% fee kept in vault)
        uint256 floorBefore = vault.floorPrice();
        (uint256 quotedEth, uint256 quotedFee) = vault.quoteRedeem(bought / 4);
        assertGt(quotedEth, 0);
        assertGt(quotedFee, 0);

        uint256 ethBefore = bob.balance;
        vm.prank(bob);
        uint256 redeemed = vault.redeem(bought / 4, quotedEth, bob);
        assertEq(redeemed, quotedEth);
        assertEq(bob.balance - ethBefore, redeemed);
        assertGe(vault.floorPrice(), floorBefore);

        // Sell via permit on pool
        _assertPoolSellWithPermit(tok, pool, pk, bob, bought / 4);

        // Exhausting daily 10% cap reverts with DailyCapReached
        // Buy a huge amount on pool so a holder has enough tokens to exceed 10% of vault
        address whale = makeAddr("whale");
        vm.deal(whale, 50 ether);
        vm.prank(whale);
        uint256 whaleTokens = pool.buy{value: 10 ether}(1, whale);
        vm.warp(block.timestamp + Params.REDEEM_HOLD + 1);

        vm.prank(whale);
        vm.expectRevert(Errors.DailyCapReached.selector);
        vault.redeem(whaleTokens, 1, whale);

        // Next UTC day resets cap
        vm.warp(((block.timestamp / 1 days) + 1) * 1 days + 1);
        assertEq(
            vault.capLeft(), (vault.totalEth() * Params.REDEEM_DAILY_CAP_BPS) / Params.BPS_DENOM
        );
    }

    function _assertPoolSellWithPermit(
        LaunchToken tok,
        IPool pool,
        uint256 pk,
        address bob,
        uint256 sellAmt
    ) private {
        uint256 deadline = block.timestamp + 600;
        (uint8 v, bytes32 r, bytes32 s) = _signPermit(tok, pk, address(pool), sellAmt, deadline);
        vm.prank(bob);
        uint256 sellEth = pool.sellWithPermit(sellAmt, 1, bob, deadline, v, r, s);
        assertGt(sellEth, 0);
    }

    function test_FeeSplitRewardsAndBuyback() public {
        ILaunchFactory.Launch memory l = _launchDefault("REWD1", 500, Params.MIN_SEED);
        address[] memory buyers = _graduateLaunch(l);
        address firstBuyer = buyers[0];

        // Day 0-30: creator share is fixed 1500 bps
        assertEq(splitter.creatorShareBps(l.token), 1500);

        // Generate pool volume so rewards, creator fees, and buyback escrow accumulate
        address trader = makeAddr("poolTrader");
        vm.deal(trader, 20 ether);
        vm.prank(trader);
        IPool(l.pool).buy{value: 5 ether}(1, trader);

        // Holder claims accrued rewards
        uint256 pend = IHolderRewards(l.rewards).pending(firstBuyer);
        assertGt(pend, 0);
        uint256 buyerBalBefore = firstBuyer.balance;
        vm.prank(firstBuyer);
        uint256 claimed = IHolderRewards(l.rewards).claim();
        assertEq(claimed, pend);
        assertEq(firstBuyer.balance - buyerBalBefore, pend);

        // Creator claims fees
        uint256 creatorAcc = splitter.creatorAccrued(l.token);
        assertGt(creatorAcc, 0);
        uint256 creatorBefore = creator.balance;
        vm.prank(creator);
        splitter.claimCreator(l.token);
        assertEq(creator.balance - creatorBefore, creatorAcc);

        // Treasury claims fees
        uint256 treasAcc = splitter.treasuryAccrued(l.token);
        assertGt(treasAcc, 0);
        uint256 treasBefore = treasury.balance;
        splitter.claimTreasury(l.token);
        assertEq(treasury.balance - treasBefore, treasAcc);

        // Buyback executes and burns tokens while enforcing interval
        uint256 supplyBefore = LaunchToken(l.token).totalSupply();
        buyback.execute(l.token);
        assertLt(LaunchToken(l.token).totalSupply(), supplyBefore);

        vm.expectRevert(Errors.BuybackIntervalNotElapsed.selector);
        buyback.execute(l.token);
    }

    function test_VestingAndRetentionOracle() public {
        ILaunchFactory.Launch memory l = _launchDefault("VEST1", 500, Params.MIN_SEED);
        _graduateLaunch(l);

        ICreatorVesting vesting = ICreatorVesting(l.vesting);
        LaunchToken tok = LaunchToken(l.token);

        // Vesting releases linearly after 45 days (half of 90d)
        vm.warp(block.timestamp + 45 days);
        uint256 expectedHalf = vesting.totalAllocation() / 2;
        uint256 rel = vesting.release();
        assertApproxEqAbs(rel, expectedHalf, 1e18);
        assertEq(tok.balanceOf(creator), rel);

        // After day 30: retention oracle scales creator share
        // Stale/unset oracle -> score 0 -> creator floor share = 500 bps
        assertEq(splitter.creatorShareBps(l.token), 500);

        // Publish retention 8000 bps -> 3000 * 0.8 = 2400 bps
        vm.prank(publisher);
        oracle.publish(l.token, 8000, 1);
        assertEq(splitter.creatorShareBps(l.token), 2400);

        // Step > 2000 bps reverts
        vm.prank(publisher);
        vm.expectRevert(Errors.InvalidStep.selector);
        oracle.publish(l.token, 5000, 2);

        // Valid step within 2000 bps succeeds
        vm.prank(publisher);
        oracle.publish(l.token, 10_000, 2);
        assertEq(splitter.creatorShareBps(l.token), 3000);

        // Stale after 14 days returns 0 -> creator share drops back to 500 bps
        vm.warp(block.timestamp + Params.RETENTION_STALE_DAYS * 1 days + 1);
        (uint16 staleScore,) = oracle.scoreOf(l.token);
        assertEq(staleScore, 0);
        assertEq(splitter.creatorShareBps(l.token), 500);
    }
}
