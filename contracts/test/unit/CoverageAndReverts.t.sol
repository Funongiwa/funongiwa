// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {TestBase} from "../utils/TestBase.sol";
import {Params} from "../../src/Params.sol";
import {Errors} from "../../src/libs/Errors.sol";
import {MathLib} from "../../src/libs/MathLib.sol";
import {ILaunchFactory} from "../../src/interfaces/ILaunchFactory.sol";
import {IBondingCurve} from "../../src/interfaces/IBondingCurve.sol";
import {IPool} from "../../src/interfaces/IPool.sol";
import {IFloorVault} from "../../src/interfaces/IFloorVault.sol";
import {ICreatorVesting} from "../../src/interfaces/ICreatorVesting.sol";
import {IHealthMonitor} from "../../src/interfaces/IHealthMonitor.sol";
import {LaunchToken} from "../../src/LaunchToken.sol";
import {BondingCurve} from "../../src/BondingCurve.sol";
import {Pool} from "../../src/Pool.sol";
import {FloorVault} from "../../src/FloorVault.sol";
import {CreatorVesting} from "../../src/CreatorVesting.sol";
import {HealthMonitor} from "../../src/HealthMonitor.sol";
import {LaunchFactory} from "../../src/LaunchFactory.sol";
import {RetentionOracle} from "../../src/RetentionOracle.sol";
import {BuybackExecutor} from "../../src/BuybackExecutor.sol";

/// @title CoverageAndRevertsTest
/// @notice Unit tests covering view helpers, boundary conditions, and custom error reverts
///         across all core contracts to meet the Section 13 >=95% line coverage gate.
contract CoverageAndRevertsTest is TestBase {
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    function setUp() public override {
        super.setUp();
        vm.deal(alice, 50 ether);
        vm.deal(bob, 50 ether);
    }

    function test_MathLib_ZeroAndEdgeInputs() public pure {
        assertEq(MathLib.ceilDiv(0, 100), 0);
        assertEq(MathLib.floorPrice(0, 1e24), 0);

        MathLib.CurveBuyResult memory zeroBuy = MathLib.quoteCurveBuy(0, 0, 0, 0);
        assertEq(zeroBuy.tokensOut, 0);
        assertEq(zeroBuy.refundEth, 0);

        MathLib.CurveBuyResult memory doneBuy =
            MathLib.quoteCurveBuy(Params.GRAD_RAISE, Params.CURVE_TOKENS, 1 ether, 600);
        assertTrue(doneBuy.completes);
        assertEq(doneBuy.refundEth, 1 ether);

        (uint256 g, uint256 n, uint256 f) = MathLib.quoteCurveSell(0, 0, 1e18);
        assertEq(g + n + f, 0);

        (uint256 pOut, uint256 pFee, uint256 pNet) = MathLib.quotePoolBuy(0, 0, 1 ether);
        assertEq(pOut + pFee + pNet, 0);

        (uint256 psG, uint256 psN, uint256 psF) = MathLib.quotePoolSell(0, 0, 1e18);
        assertEq(psG + psN + psF, 0);

        (uint256 rOut, uint256 rFee) = MathLib.quoteRedeem(0, 1e24, 1e18);
        assertEq(rOut + rFee, 0);

        assertEq(MathLib.creatorShareBps(40 days, 10_000), Params.FEE_SPLIT_CREATOR_MAX_BPS);
        assertEq(MathLib.creatorShareBps(40 days, 100), Params.CREATOR_MIN_BPS);
    }

    function test_RetentionOracle_FullAuthAndValidation() public {
        address dummyToken = makeAddr("retTok");

        // Unauthorized publish
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        oracle.publish(dummyToken, 5000, 1);

        // Zero address, score > 10000, non-monotonic epoch
        vm.startPrank(publisher);
        vm.expectRevert(Errors.ZeroAddress.selector);
        oracle.publish(address(0), 5000, 1);

        vm.expectRevert(Errors.InvalidParameter.selector);
        oracle.publish(dummyToken, 10_001, 1);

        oracle.publish(dummyToken, 5000, 2);
        vm.expectRevert(Errors.InvalidEpoch.selector);
        oracle.publish(dummyToken, 5500, 2);
        vm.stopPrank();

        // Publisher rotation (timelock only, non-zero)
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        oracle.setPublisher(alice);

        vm.startPrank(address(timelock));
        vm.expectRevert(Errors.ZeroAddress.selector);
        oracle.setPublisher(address(0));

        address nextPub = makeAddr("nextPub");
        oracle.setPublisher(nextPub);
        assertEq(oracle.publisher(), nextPub);
        vm.stopPrank();

        vm.prank(nextPub);
        oracle.publish(dummyToken, 6000, 3);
        (uint16 score,) = oracle.scoreOf(dummyToken);
        assertEq(score, 6000);
    }

    function test_LaunchToken_MetadataBurnAndGuards() public {
        ILaunchFactory.Launch memory l = _launchDefault("META", 100, Params.MIN_SEED);
        LaunchToken tok = LaunchToken(l.token);

        assertEq(tok.name(), "Token META");
        assertEq(tok.symbol(), "META");
        assertEq(tok.decimals(), 18);

        // Implementation and initialized clone cannot be re-initialized
        vm.expectRevert(Errors.Unauthorized.selector);
        tok.initialize("X", "X", l.curve, l.pool, l.vault, l.vesting, l.rewards, l.health, 0);

        vm.prank(address(factory));
        vm.expectRevert(Errors.AlreadyInitialized.selector);
        tok.initialize("X", "X", l.curve, l.pool, l.vault, l.vesting, l.rewards, l.health, 0);

        // Burn zero reverts
        vm.prank(alice);
        vm.expectRevert(Errors.ZeroAmount.selector);
        tok.burn(0);

        // Unauthorized burnFor reverts
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        tok.burnFor(alice, 100);

        // Authorized vault calling burnFor(0) reverts ZeroAmount
        vm.prank(l.vault);
        vm.expectRevert(Errors.ZeroAmount.selector);
        tok.burnFor(alice, 0);

        // Direct user burn works
        vm.warp(block.timestamp + Params.EARLY_CAP_WINDOW + 1);
        vm.prank(alice);
        uint256 out = IBondingCurve(l.curve).buy{value: Params.GRAD_RAISE / 120}(1, alice);
        uint256 supBefore = tok.totalSupply();
        vm.prank(alice);
        tok.burn(out / 2);
        assertEq(tok.totalSupply(), supBefore - out / 2);
    }

    function test_BondingCurve_QuotesAndReverts() public {
        ILaunchFactory.Launch memory l = _launchDefault("CRVG", 100, Params.MIN_SEED);
        BondingCurve curve = BondingCurve(l.curve);

        uint256 unit = Params.GRAD_RAISE / 60;

        // View helpers
        assertEq(curve.currentFeeBps(), Params.EARLY_FEE_START_BPS);
        (uint256 qOut, uint256 qFee, uint256 qGross, bool qComp) = curve.quoteBuy(unit / 2);
        assertGt(qOut, 0);
        assertGt(qFee, 0);
        assertEq(qGross, unit / 2);
        assertFalse(qComp);

        // Buy reverts: zero amount, zero recipient, slippage
        vm.prank(alice);
        vm.expectRevert(Errors.ZeroAmount.selector);
        curve.buy{value: 0}(1, alice);

        vm.prank(alice);
        vm.expectRevert(Errors.ZeroAddress.selector);
        curve.buy{value: unit / 5}(1, address(0));

        vm.prank(alice);
        vm.expectRevert(Errors.SlippageExceeded.selector);
        curve.buy{value: unit / 5}(type(uint256).max, alice);

        // Buy then quoteSell & sell reverts
        vm.warp(block.timestamp + Params.EARLY_CAP_WINDOW + 1);
        vm.prank(alice);
        uint256 bought = curve.buy{value: unit / 2}(1, alice);

        (uint256 sellNet, uint256 sellFee) = curve.quoteSell(bought / 2);
        assertGt(sellNet, 0);
        assertGt(sellFee, 0);

        vm.prank(alice);
        vm.expectRevert(Errors.ZeroAmount.selector);
        curve.sell(0, 1, alice);

        vm.prank(alice);
        vm.expectRevert(Errors.ZeroAddress.selector);
        curve.sell(bought / 2, 1, address(0));

        vm.prank(alice);
        vm.expectRevert(Errors.SlippageExceeded.selector);
        curve.sell(bought + 1, 1, alice);

        // Cannot expire before EXPIRY_DAYS
        vm.expectRevert(Errors.NotExpired.selector);
        curve.expire();

        // Re-initialize blocked
        vm.prank(address(factory));
        vm.expectRevert(Errors.AlreadyInitialized.selector);
        curve.initialize(l.token, l.pool, l.vault, l.vesting, l.health, address(splitter));
    }

    function test_Pool_QuotesAndReverts() public {
        ILaunchFactory.Launch memory l = _launchDefault("PLGV", 0, Params.MIN_SEED);
        Pool pool = Pool(l.pool);

        // Pre-bond trade reverts WrongState
        vm.prank(alice);
        vm.expectRevert(Errors.WrongState.selector);
        pool.buy{value: 0.05 ether}(1, alice);

        // Unauthorized seed / dissolve
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        pool.seed{value: 0.05 ether}(1e18);

        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        pool.dissolve();

        // Graduate then exercise quotes & error branches
        _graduateLaunch(l);
        uint256 unit = Params.GRAD_RAISE / 60;

        (uint256 buyOut, uint256 buyFee) = pool.quoteBuy(unit);
        assertGt(buyOut, 0);
        assertGt(buyFee, 0);

        vm.prank(alice);
        vm.expectRevert(Errors.ZeroAmount.selector);
        pool.buy{value: 0}(1, alice);

        vm.prank(alice);
        vm.expectRevert(Errors.ZeroAddress.selector);
        pool.buy{value: unit}(1, address(0));

        vm.prank(alice);
        vm.expectRevert(Errors.SlippageExceeded.selector);
        pool.buy{value: unit}(type(uint256).max, alice);

        vm.prank(alice);
        uint256 bought = pool.buy{value: unit}(buyOut, alice);
        assertEq(bought, buyOut);

        (uint256 sellNet, uint256 sellFee) = pool.quoteSell(bought / 2);
        assertGt(sellNet, 0);
        assertGt(sellFee, 0);

        vm.startPrank(alice);
        LaunchToken(l.token).approve(l.pool, bought);
        vm.expectRevert(Errors.ZeroAmount.selector);
        pool.sell(0, 1, alice);

        vm.expectRevert(Errors.ZeroAddress.selector);
        pool.sell(bought / 2, 1, address(0));

        vm.expectRevert(Errors.SlippageExceeded.selector);
        pool.sell(bought / 2, type(uint256).max, alice);
        vm.stopPrank();
    }

    function test_FloorVault_CapLeftDepositsAndReverts() public {
        ILaunchFactory.Launch memory l = _launchDefault("FVGV", 0, Params.MIN_SEED);
        FloorVault vault = FloorVault(l.vault);

        // Cap left view before graduation
        assertEq(
            vault.capLeft(), (Params.MIN_SEED * Params.REDEEM_DAILY_CAP_BPS) / Params.BPS_DENOM
        );

        // Unauthorized deposit / depositKind / transferAllToHealth
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        vault.deposit{value: 0.01 ether}();

        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        vault.depositKind{value: 0.01 ether}(0);

        vm.deal(address(factory), 0.1 ether);
        vm.prank(address(factory));
        vm.expectRevert(Errors.InvalidParameter.selector);
        vault.depositKind{value: 0.01 ether}(5);

        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        vault.transferAllToHealth();

        // topUp zero reverts
        vm.prank(alice);
        vm.expectRevert(Errors.ZeroAmount.selector);
        vault.topUp{value: 0}();

        // Pre-bond redeem reverts WrongState
        vm.prank(alice);
        vm.expectRevert(Errors.WrongState.selector);
        vault.redeem(1e18, 1, alice);

        // Authorized deposit() routes via _defaultDepositKind
        uint256 unit = Params.GRAD_RAISE / 60;
        vm.deal(l.curve, unit);
        vm.prank(l.curve);
        vault.deposit{value: unit / 5}();
        assertEq(vault.totalEth(), Params.MIN_SEED + unit / 5);

        // Graduate then test redeem validation + capLeft decrement
        _graduateLaunch(l);
        vm.prank(alice);
        uint256 bought = IPool(l.pool).buy{value: unit}(1, alice);
        vm.warp(block.timestamp + Params.REDEEM_HOLD + 1);

        uint256 capBefore = vault.capLeft();
        assertGt(capBefore, 0);

        vm.prank(alice);
        vm.expectRevert(Errors.ZeroAmount.selector);
        vault.redeem(0, 1, alice);

        vm.prank(alice);
        vm.expectRevert(Errors.ZeroAddress.selector);
        vault.redeem(1e18, 1, address(0));

        vm.prank(alice);
        vm.expectRevert(Errors.SlippageExceeded.selector);
        vault.redeem(bought, type(uint256).max, alice);

        vm.prank(alice);
        uint256 out = vault.redeem(bought / 4, 1, alice);
        assertEq(vault.capLeft(), capBefore - out);
    }

    function test_BuybackExecutor_And_Vesting_And_Factory_EdgeReverts() public {
        ILaunchFactory.Launch memory l = _launchDefault("EDGE", 100, Params.MIN_SEED);

        // Factory enumeration views & double setImplementations guard
        assertGt(factory.launchCount(), 0);
        assertEq(factory.launchAt(factory.launchCount() - 1), l.token);

        vm.expectRevert(Errors.AlreadyInitialized.selector);
        factory.setImplementations(
            LaunchFactory.Implementations(
                l.token, l.curve, l.pool, l.vault, l.vesting, l.rewards, l.health
            )
        );

        // Invalid factory params (empty name, bad symbol char, symbol too long)
        address fresh = makeAddr("freshCreator");
        vm.deal(fresh, 2 ether);
        vm.startPrank(fresh);
        vm.expectRevert(Errors.InvalidName.selector);
        factory.createLaunch{value: Params.CREATION_FEE + Params.MIN_SEED}(
            ILaunchFactory.CreateParams("", "OK1", "ipfs://x", bytes32(0), 0)
        );
        vm.expectRevert(Errors.InvalidSymbol.selector);
        factory.createLaunch{value: Params.CREATION_FEE + Params.MIN_SEED}(
            ILaunchFactory.CreateParams("TooLong", "ABCDEFGHIJK", "ipfs://x", bytes32(0), 0)
        );
        vm.stopPrank();

        // CreatorVesting guards
        CreatorVesting vest = CreatorVesting(l.vesting);
        assertEq(vest.releasable(), 0);
        vm.expectRevert(Errors.NothingToClaim.selector);
        vest.release();
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        vest.start(uint64(block.timestamp));
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        vest.burnAll();

        // BuybackExecutor guards: receive unauthorized, unknown token, pre-bond WrongState
        vm.prank(alice);
        (bool sent,) = payable(address(buyback)).call{value: 0.01 ether}("");
        assertFalse(sent);

        vm.expectRevert(Errors.ZeroAddress.selector);
        buyback.execute(makeAddr("unknownToken"));

        vm.expectRevert(Errors.WrongState.selector);
        buyback.execute(l.token);

        // HealthMonitor guards: unauthorized callbacks, poke before graduation, finalize too early
        HealthMonitor hm = HealthMonitor(payable(l.health));
        (,,, uint64 sinceTs) = hm.metrics();
        assertGt(sinceTs, 0);
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        hm.onGraduated();
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        hm.onExpired();
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        hm.recover();
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        hm.recordTrade(alice, 1 ether);
        vm.expectRevert(Errors.WrongState.selector);
        hm.poke();
        vm.expectRevert(Errors.WrongState.selector);
        hm.finalize();
        vm.expectRevert(Errors.WrongState.selector);
        hm.claim(1e18);
        vm.expectRevert(Errors.WrongState.selector);
        hm.sweepExpiredUnclaimed();

        // Graduate and test Buyback interval & escrow reverts
        _graduateLaunch(l);
        vm.prank(alice);
        IPool(l.pool).buy{value: Params.GRAD_RAISE / 3}(1, alice);

        buyback.execute(l.token);
        vm.expectRevert(Errors.BuybackIntervalNotElapsed.selector);
        buyback.execute(l.token);

        // ProtocolConfig zero-address and unauthorized guards
        vm.prank(alice);
        vm.expectRevert(Errors.Unauthorized.selector);
        config.pauseLaunches();
        vm.prank(address(timelock));
        vm.expectRevert(Errors.ZeroAddress.selector);
        config.setTreasury(address(0));
    }
}
