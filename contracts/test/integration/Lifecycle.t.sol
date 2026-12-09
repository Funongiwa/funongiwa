// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {TestBase} from "../utils/TestBase.sol";
import {Params} from "../../src/Params.sol";
import {Errors} from "../../src/libs/Errors.sol";
import {ILaunchFactory} from "../../src/interfaces/ILaunchFactory.sol";
import {IBondingCurve} from "../../src/interfaces/IBondingCurve.sol";
import {IPool} from "../../src/interfaces/IPool.sol";
import {IFloorVault} from "../../src/interfaces/IFloorVault.sol";
import {IHealthMonitor} from "../../src/interfaces/IHealthMonitor.sol";
import {LaunchToken} from "../../src/LaunchToken.sol";

contract LifecycleIntegrationTest is TestBase {
    function test_FullLifecycle_WatchRecoverWindDownFinalizeClaim() public {
        ILaunchFactory.Launch memory l = _launchDefault("LIFE1", 400, Params.SEED_TIER_STANDARD);
        address[] memory buyers = _graduateLaunch(l);

        IHealthMonitor health = IHealthMonitor(l.health);
        IFloorVault vault = IFloorVault(l.vault);
        IPool pool = IPool(l.pool);
        LaunchToken tok = LaunchToken(l.token);

        assertEq(uint8(health.state()), uint8(IHealthMonitor.State.Healthy));

        // Cannot poke during 45-day grace period
        vm.expectRevert(Errors.WrongState.selector);
        health.poke();

        // Advance past 45-day grace with zero activity -> Healthy -> Watch
        vm.warp(block.timestamp + Params.GRACE_DAYS * 1 days + 1);
        health.poke();
        assertEq(uint8(health.state()), uint8(IHealthMonitor.State.Watch));

        // Top-up >= 25% of vault recovers Watch -> Healthy immediately
        uint256 topUpAmt = ((vault.totalEth() * Params.TOPUP_RECOVER_BPS) + Params.BPS_DENOM - 1)
            / Params.BPS_DENOM;
        vm.deal(creator, topUpAmt + 1 ether);
        vm.prank(creator);
        vault.topUp{value: topUpAmt}();
        assertEq(uint8(health.state()), uint8(IHealthMonitor.State.Healthy));

        // Advance 2 hours (past poke cooldown) with still low activity -> Healthy -> Watch
        vm.warp(block.timestamp + 2 hours);
        health.poke();
        assertEq(uint8(health.state()), uint8(IHealthMonitor.State.Watch));

        // Advance WATCH_DAYS (14d) -> Watch -> Warning
        vm.warp(block.timestamp + Params.WATCH_DAYS * 1 days + 1);
        health.poke();
        assertEq(uint8(health.state()), uint8(IHealthMonitor.State.Warning));

        // Advance WARNING_DAYS (14d) -> Warning -> WindDown
        vm.warp(block.timestamp + Params.WARNING_DAYS * 1 days + 1);
        health.poke();
        assertEq(uint8(health.state()), uint8(IHealthMonitor.State.WindDown));

        // Trading in pool is now blocked
        vm.deal(buyers[0], 1 ether);
        vm.prank(buyers[0]);
        vm.expectRevert(Errors.WrongState.selector);
        pool.buy{value: 0.1 ether}(1, buyers[0]);

        // Finalize dissolves pool, pulls vault, burns vesting, transitions to Closed
        uint256 expectedPoolEth;
        (expectedPoolEth,) = pool.reserves();
        uint256 expectedTotalPayout = expectedPoolEth + vault.totalEth();

        health.finalize();
        assertEq(uint8(health.state()), uint8(IHealthMonitor.State.Closed));
        assertEq(tok.balanceOf(l.pool), 0);
        assertEq(tok.balanceOf(l.vesting), 0);
        assertEq(l.health.balance, expectedTotalPayout);
        assertGt(health.payoutPerToken(), 0);

        // Every holder claims pro-rata payout; total distributed matches payout pool
        uint256 totalClaimed;
        for (uint256 i = 0; i < buyers.length; ++i) {
            if (buyers[i] == address(0)) continue;
            uint256 bal = tok.balanceOf(buyers[i]);
            if (bal == 0) continue;
            vm.prank(buyers[i]);
            uint256 ethPaid = health.claim(bal);
            assertGt(ethPaid, 0);
            assertEq(tok.balanceOf(buyers[i]), 0);
            totalClaimed += ethPaid;
        }
        assertLe(totalClaimed, expectedTotalPayout);
        assertApproxEqAbs(totalClaimed, expectedTotalPayout, 1e9);

        // Closed claims NEVER expire (sweep reverts)
        vm.warp(block.timestamp + 365 days);
        vm.expectRevert(Errors.WrongState.selector);
        health.sweepExpiredUnclaimed();
    }

    function test_PreBondExpiry_SellOnlyClaimAndSweep() public {
        ILaunchFactory.Launch memory l = _launchDefault("EXP1", 300, Params.MIN_SEED);
        IBondingCurve curve = IBondingCurve(l.curve);
        IHealthMonitor health = IHealthMonitor(l.health);
        LaunchToken tok = LaunchToken(l.token);

        address alice = makeAddr("alice");
        address bob = makeAddr("bob");
        vm.deal(alice, 2 ether);
        vm.deal(bob, 2 ether);

        uint256 unit = Params.GRAD_RAISE / 60;
        vm.warp(block.timestamp + Params.EARLY_CAP_WINDOW + 1);
        vm.prank(alice);
        uint256 aliceTokens = curve.buy{value: unit}(1, alice);
        vm.roll(block.number + 1);
        vm.prank(bob);
        uint256 bobTokens = curve.buy{value: unit}(1, bob);

        // Cannot expire before 14 days
        vm.expectRevert(Errors.NotExpired.selector);
        curve.expire();

        // Advance 14 days without trades -> expire()
        vm.warp(block.timestamp + Params.EXPIRY_DAYS * 1 days + 1);
        curve.expire();

        assertEq(uint8(curve.phase()), uint8(IBondingCurve.Phase.Expired));
        assertEq(uint8(health.state()), uint8(IHealthMonitor.State.Expired));
        assertEq(tok.balanceOf(l.vesting), 0);

        // Buys are blocked in Expired
        vm.prank(alice);
        vm.expectRevert(Errors.WrongState.selector);
        curve.buy{value: 0.1 ether}(1, alice);

        // Alice chooses to sell back to curve (sell-only works)
        vm.startPrank(alice);
        tok.approve(l.curve, aliceTokens);
        uint256 soldEth = curve.sell(aliceTokens, 1, alice);
        vm.stopPrank();
        assertGt(soldEth, 0);

        // Bob chooses to claim vault share via HealthMonitor
        uint256 bobBefore = bob.balance;
        vm.prank(bob);
        uint256 claimedEth = health.claim(bobTokens);
        assertGt(claimedEth, 0);
        assertEq(bob.balance - bobBefore, claimedEth);

        // Unclaimed expired balance cannot be swept before 180 days
        vm.expectRevert(Errors.SweepNotReady.selector);
        health.sweepExpiredUnclaimed();

        // After 180 days, treasury sweeps unclaimed expired vault ETH
        vm.warp(block.timestamp + Params.EXPIRED_UNCLAIMED_DAYS * 1 days + 1);
        uint256 treasBefore = treasury.balance;
        uint256 swept = health.sweepExpiredUnclaimed();
        assertGt(swept, 0);
        assertEq(treasury.balance - treasBefore, swept);
    }

    function test_HealthRecoveryViaThreeHealthyDays() public {
        ILaunchFactory.Launch memory l = _launchDefault("REC1", 0, Params.MIN_SEED);
        _graduateLaunch(l);

        IHealthMonitor health = IHealthMonitor(l.health);
        IPool pool = IPool(l.pool);

        // Enter Watch after grace period
        vm.warp(block.timestamp + Params.GRACE_DAYS * 1 days + 1);
        health.poke();
        assertEq(uint8(health.state()), uint8(IHealthMonitor.State.Watch));

        // Simulate 3 consecutive healthy days with >= 3 distinct traders/day and >= 1% TVL volume/day
        uint256 unit = Params.GRAD_RAISE / 60;
        for (uint256 day = 0; day < 3; ++day) {
            vm.warp(((block.timestamp / 1 days) + 1) * 1 days + 2 hours);
            for (uint256 t = 0; t < 25; ++t) {
                address trader =
                    makeAddr(string.concat("recT", vm.toString(day), "_", vm.toString(t)));
                vm.deal(trader, unit * 2);
                vm.prank(trader);
                pool.buy{value: unit / 2}(1, trader);
            }
            health.poke();
        }
        assertEq(uint8(health.state()), uint8(IHealthMonitor.State.Healthy));
    }
}
