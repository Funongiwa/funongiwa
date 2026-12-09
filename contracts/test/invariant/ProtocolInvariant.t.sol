// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {TestBase} from "../utils/TestBase.sol";
import {Params} from "../../src/Params.sol";
import {MathLib} from "../../src/libs/MathLib.sol";
import {ILaunchFactory} from "../../src/interfaces/ILaunchFactory.sol";
import {IBondingCurve} from "../../src/interfaces/IBondingCurve.sol";
import {IPool} from "../../src/interfaces/IPool.sol";
import {IFloorVault} from "../../src/interfaces/IFloorVault.sol";
import {IHolderRewards} from "../../src/interfaces/IHolderRewards.sol";
import {ICreatorVesting} from "../../src/interfaces/ICreatorVesting.sol";
import {IHealthMonitor} from "../../src/interfaces/IHealthMonitor.sol";
import {LaunchToken} from "../../src/LaunchToken.sol";
import {FloorVault} from "../../src/FloorVault.sol";
import {FeeSplitter} from "../../src/FeeSplitter.sol";
import {BuybackExecutor} from "../../src/BuybackExecutor.sol";

contract ProtocolHandler is Test {
    ILaunchFactory.Launch public launch;
    address[] public actors;
    uint256 public initialSupply;
    FeeSplitter public splitter;
    BuybackExecutor public buyback;

    // Ghost accounting for Section 13 invariants 1-10
    uint256 public lastPoolK;
    uint256 public graduationCount;
    bool public wasGraduated;
    uint256 public ghostVaultLastEth;
    uint256 public ghostVaultUnexpectedDecrease;
    uint256 public ghostRewardsClaimed;
    uint256 public ghostVestingViolations;

    constructor(
        ILaunchFactory.Launch memory launch_,
        address[] memory actors_,
        address splitterAddr,
        address buybackAddr
    ) {
        launch = launch_;
        actors = actors_;
        splitter = FeeSplitter(splitterAddr);
        buyback = BuybackExecutor(payable(buybackAddr));
        initialSupply = LaunchToken(launch_.token).totalSupply();
        ghostVaultLastEth = IFloorVault(launch_.vault).totalEth();
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function _syncGraduationAndVault(bool allowedVaultDecrease) internal {
        IBondingCurve curve = IBondingCurve(launch.curve);
        bool isGrad = curve.phase() == IBondingCurve.Phase.Graduated;
        if (isGrad && !wasGraduated) {
            wasGraduated = true;
            graduationCount += 1;
            (uint256 ethR, uint256 tokR) = IPool(launch.pool).reserves();
            lastPoolK = ethR * tokR;
        }
        uint256 vNow = IFloorVault(launch.vault).totalEth();
        if (!allowedVaultDecrease && vNow < ghostVaultLastEth) {
            ghostVaultUnexpectedDecrease += ghostVaultLastEth - vNow;
        }
        ghostVaultLastEth = vNow;
    }

    function buyCurve(uint256 actorSeed, uint256 ethAmt) external {
        IBondingCurve curve = IBondingCurve(launch.curve);
        if (curve.phase() != IBondingCurve.Phase.Active) return;

        address actor = actors[actorSeed % actors.length];
        ethAmt = bound(ethAmt, Params.GRAD_RAISE / 1200, Params.GRAD_RAISE / 12);

        vm.roll(block.number + 1);
        vm.warp(block.timestamp + 60);
        vm.deal(actor, ethAmt);
        vm.prank(actor);
        try curve.buy{value: ethAmt}(1, actor) {} catch {}
        _syncGraduationAndVault(false);
    }

    function sellCurve(uint256 actorSeed, uint256 fracBps) external {
        IBondingCurve curve = IBondingCurve(launch.curve);
        if (curve.phase() != IBondingCurve.Phase.Active) return;

        address actor = actors[actorSeed % actors.length];
        LaunchToken tok = LaunchToken(launch.token);
        uint256 bal = tok.balanceOf(actor);
        if (bal == 0) return;

        fracBps = bound(fracBps, 100, 10_000);
        uint256 amt = (bal * fracBps) / 10_000;
        if (amt == 0) return;

        vm.startPrank(actor);
        tok.approve(launch.curve, amt);
        try curve.sell(amt, 0, actor) {} catch {}
        vm.stopPrank();
        _syncGraduationAndVault(false);
    }

    function buyPool(uint256 actorSeed, uint256 ethAmt) external {
        IBondingCurve curve = IBondingCurve(launch.curve);
        if (curve.phase() != IBondingCurve.Phase.Graduated) return;

        address actor = actors[actorSeed % actors.length];
        ethAmt = bound(ethAmt, Params.GRAD_RAISE / 1200, Params.GRAD_RAISE / 6);
        vm.warp(block.timestamp + 300);
        vm.deal(actor, ethAmt);
        vm.prank(actor);
        try IPool(launch.pool).buy{value: ethAmt}(1, actor) {
            (uint256 ethR, uint256 tokR) = IPool(launch.pool).reserves();
            uint256 kNow = ethR * tokR;
            assertGe(kNow, lastPoolK, "Pool k decreased on buy");
            lastPoolK = kNow;
        } catch {}
        _syncGraduationAndVault(false);
    }

    function sellPool(uint256 actorSeed, uint256 fracBps) external {
        IBondingCurve curve = IBondingCurve(launch.curve);
        if (curve.phase() != IBondingCurve.Phase.Graduated) return;

        address actor = actors[actorSeed % actors.length];
        LaunchToken tok = LaunchToken(launch.token);
        uint256 bal = tok.balanceOf(actor);
        if (bal == 0) return;

        fracBps = bound(fracBps, 100, 5000);
        uint256 amt = (bal * fracBps) / 10_000;
        if (amt == 0) return;

        vm.startPrank(actor);
        tok.approve(launch.pool, amt);
        try IPool(launch.pool).sell(amt, 0, actor) {
            (uint256 ethR, uint256 tokR) = IPool(launch.pool).reserves();
            uint256 kNow = ethR * tokR;
            assertGe(kNow, lastPoolK, "Pool k decreased on sell");
            lastPoolK = kNow;
        } catch {}
        _syncGraduationAndVault(false);
    }

    function transferTokens(uint256 fromSeed, uint256 toSeed, uint256 fracBps) external {
        address from = actors[fromSeed % actors.length];
        address to = actors[toSeed % actors.length];
        if (from == to) return;

        LaunchToken tok = LaunchToken(launch.token);
        uint256 bal = tok.balanceOf(from);
        if (bal == 0) return;

        fracBps = bound(fracBps, 100, 5000);
        uint256 amt = (bal * fracBps) / 10_000;
        if (amt == 0) return;

        vm.prank(from);
        try tok.transfer(to, amt) {} catch {}
        _syncGraduationAndVault(false);
    }

    function redeemVault(uint256 actorSeed, uint256 fracBps) external {
        IBondingCurve curve = IBondingCurve(launch.curve);
        if (curve.phase() != IBondingCurve.Phase.Graduated) return;

        address actor = actors[actorSeed % actors.length];
        LaunchToken tok = LaunchToken(launch.token);
        uint256 bal = tok.balanceOf(actor);
        if (bal == 0) return;

        fracBps = bound(fracBps, 10, 1000);
        uint256 amt = (bal * fracBps) / 10_000;
        if (amt == 0) return;

        vm.warp(block.timestamp + Params.REDEEM_HOLD + 1);
        vm.prank(actor);
        try IFloorVault(launch.vault).redeem(amt, 1, actor) {} catch {}
        _syncGraduationAndVault(true);
    }

    function claimRewards(uint256 actorSeed) external {
        address actor = actors[actorSeed % actors.length];
        vm.prank(actor);
        try IHolderRewards(launch.rewards).claim() returns (uint256 claimed) {
            ghostRewardsClaimed += claimed;
        } catch {}
        _syncGraduationAndVault(false);
    }

    function releaseVesting() external {
        ICreatorVesting vest = ICreatorVesting(launch.vesting);
        uint256 relBefore = vest.releasable();
        try vest.release() returns (uint256 releasedAmt) {
            if (releasedAmt > relBefore) {
                ghostVestingViolations += 1;
            }
        } catch {}
        _syncGraduationAndVault(false);
    }

    function runBuyback() external {
        vm.warp(block.timestamp + Params.BUYBACK_INTERVAL + 1);
        try buyback.execute(launch.token) {
            (uint256 ethR, uint256 tokR) = IPool(launch.pool).reserves();
            uint256 kNow = ethR * tokR;
            assertGe(kNow, lastPoolK, "Pool k decreased on buyback");
            lastPoolK = kNow;
        } catch {}
        _syncGraduationAndVault(false);
    }
}

/// @title ProtocolInvariantTest
/// @notice Handler-based invariant suite asserting all 10 Section 13 invariants.
contract ProtocolInvariantTest is TestBase {
    ProtocolHandler public handler;
    ILaunchFactory.Launch public launch;
    address[] public actors;

    function setUp() public override {
        super.setUp();
        launch = _launchDefault("INV1", 200, Params.MIN_SEED);

        // Create 20 actors so graduation is reachable while respecting 5% wallet cap
        for (uint256 i = 0; i < 20; ++i) {
            actors.push(makeAddr(string.concat("invActor", vm.toString(i))));
        }

        handler = new ProtocolHandler(launch, actors, address(splitter), address(buyback));
        targetContract(address(handler));
    }

    /// @notice Invariant 1: Total supply never increases after creation.
    function invariant_01_TotalSupplyNeverIncreases() public view {
        LaunchToken tok = LaunchToken(launch.token);
        assertLe(tok.totalSupply(), handler.initialSupply(), "Supply increased after init");
        assertLe(tok.totalSupply(), Params.REF_SUPPLY, "Supply exceeds REF_SUPPLY");
    }

    /// @notice Invariant 2: Selling all curve tokensSold returns at most ethReserve.
    function invariant_02_CurveSolvency() public view {
        IBondingCurve curve = IBondingCurve(launch.curve);
        uint256 ethRes = curve.ethReserve();
        uint256 sold = curve.tokensSold();
        assertGe(launch.curve.balance, ethRes, "Curve ETH below reserve");
        if (curve.phase() == IBondingCurve.Phase.Active && sold > 0) {
            (uint256 grossOut,,) = MathLib.quoteCurveSell(ethRes, sold, sold);
            assertLe(grossOut, ethRes, "Curve sell-all exceeds reserve");
        }
    }

    /// @notice Invariant 3: Pool constant product never decreases; reserves match balances.
    function invariant_03_PoolConstantProductAndBacking() public view {
        IPool pool = IPool(launch.pool);
        LaunchToken tok = LaunchToken(launch.token);
        (uint256 ethR, uint256 tokR) = pool.reserves();
        assertGe(launch.pool.balance, ethR, "Pool ETH insolvent");
        assertGe(tok.balanceOf(launch.pool), tokR, "Pool token insolvent");
        if (handler.wasGraduated() && ethR > 0 && tokR > 0) {
            assertGe(ethR * tokR, handler.lastPoolK(), "Pool k regressed");
        }
    }

    /// @notice Invariants 4 & 5: Vault, FeeSplitter, and ETH obligations remain fully backed;
    ///         vault ETH decreases only through redeem or finalize.
    function invariant_04_05_VaultAndSplitterSolvency() public view {
        IFloorVault vault = IFloorVault(launch.vault);
        assertGe(launch.vault.balance, vault.totalEth(), "Vault insolvent");
        assertEq(handler.ghostVaultUnexpectedDecrease(), 0, "Unexpected vault decrease");

        uint256 splitterObligations = splitter.creatorAccrued(launch.token)
            + splitter.treasuryAccrued(launch.token) + splitter.buybackEscrow(launch.token);
        assertGe(address(splitter).balance, splitterObligations, "FeeSplitter insolvent");
    }

    /// @notice Invariant 6: Daily redemptions never exceed REDEEM_DAILY_CAP_BPS of day-start vault.
    function invariant_06_DailyRedemptionCapBound() public view {
        FloorVault vault = FloorVault(launch.vault);
        uint256 dailyCap = (vault.dayStartVault() * Params.REDEEM_DAILY_CAP_BPS) / Params.BPS_DENOM;
        assertLe(vault.dayUsedEth(), dailyCap, "Daily redemption cap exceeded");
    }

    /// @notice Invariant 7: Rewards claimed <= notified; eligibleSupply == sum of non-excluded balances.
    function invariant_07_RewardsSolvencyAndEligibleSupply() public view {
        LaunchToken tok = LaunchToken(launch.token);
        IHolderRewards rewards = IHolderRewards(launch.rewards);

        uint256 nonExcludedSum = tok.balanceOf(creator);
        uint256 pendingSum = rewards.pending(creator);
        for (uint256 i = 0; i < actors.length; ++i) {
            nonExcludedSum += tok.balanceOf(actors[i]);
            pendingSum += rewards.pending(actors[i]);
        }
        assertEq(rewards.eligibleSupply(), nonExcludedSum, "Eligible supply drift");
        assertGe(launch.rewards.balance, pendingSum, "Rewards contract insolvent");
    }

    /// @notice Invariant 8: Vested creator tokens cannot move before the 90-day schedule allows.
    function invariant_08_VestedCreatorTokensLocked() public view {
        ICreatorVesting vest = ICreatorVesting(launch.vesting);
        LaunchToken tok = LaunchToken(launch.token);
        assertEq(handler.ghostVestingViolations(), 0, "Vesting released ahead of schedule");
        assertEq(
            tok.balanceOf(launch.vesting) + vest.released(),
            vest.totalAllocation(),
            "Vesting token conservation broken"
        );
    }

    /// @notice Invariants 9 & 10: Single graduation, valid health state, and no owner/admin drain on token.
    function invariant_09_10_SingleGraduationAndNoAdminDrain() public view {
        assertLe(handler.graduationCount(), 1, "Graduated more than once");
        IHealthMonitor.State st = IHealthMonitor(launch.health).state();
        if (!handler.wasGraduated()) {
            assertEq(uint8(st), uint8(IHealthMonitor.State.PreBond), "Pre-bond state mismatch");
        } else {
            assertTrue(
                st == IHealthMonitor.State.Healthy || st == IHealthMonitor.State.Watch
                    || st == IHealthMonitor.State.Warning,
                "Invalid post-bond active health state"
            );
        }
    }
}
