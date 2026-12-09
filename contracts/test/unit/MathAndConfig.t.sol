// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {TestBase} from "../utils/TestBase.sol";
import {Params} from "../../src/Params.sol";
import {MathLib} from "../../src/libs/MathLib.sol";
import {Errors} from "../../src/libs/Errors.sol";
import {ILaunchFactory} from "../../src/interfaces/ILaunchFactory.sol";
import {LaunchToken} from "../../src/LaunchToken.sol";
import {IPool} from "../../src/interfaces/IPool.sol";
import {IFloorVault} from "../../src/interfaces/IFloorVault.sol";

contract MathAndConfigTest is TestBase {
    function test_Section2_CanonicalTestVectors() public pure {
        uint256 unit = Params.GRAD_RAISE / 60;

        // 1. Start price X0 / Y0
        uint256 startPrice = (Params.X0 * Params.WAD) / Params.Y0;
        assertGt(startPrice, 0);

        // 2. Graduation price (X0 + R) / (Y0 - S)
        uint256 gradPrice =
            ((Params.X0 + Params.GRAD_RAISE) * Params.WAD) / (Params.Y0 - Params.CURVE_TOKENS);
        assertGt(gradPrice, startPrice);

        // 3. Net buy of 1/60 GRAD_RAISE at tokensSold = 0 (scale-invariant token output)
        uint256 expectedTokens = Params.Y0 - MathLib.ceilDiv(Params.K, Params.X0 + unit);
        assertEq(expectedTokens, 41_428_571_428_571_428_571_428_571);

        // 4. Buying to completion: ethReserve = ceilDiv(K, Y0 - S) - X0 == GRAD_RAISE
        uint256 requiredRaise =
            MathLib.ceilDiv(Params.K, Params.Y0 - Params.CURVE_TOKENS) - Params.X0;
        assertEq(requiredRaise, Params.GRAD_RAISE);

        // 5. Pool seed price within 1% of curve end price
        uint256 poolEth = (Params.GRAD_RAISE * Params.POOL_SHARE_BPS) / Params.BPS_DENOM;
        assertEq(poolEth, unit * 36);
        uint256 poolPrice = (poolEth * Params.WAD) / Params.POOL_TOKENS;
        uint256 diffBps = ((gradPrice - poolPrice) * Params.BPS_DENOM) / gradPrice;
        assertLt(diffBps, 100);

        // 6. Floor with MIN_SEED at graduation
        uint256 vaultEth =
            Params.MIN_SEED + (Params.GRAD_RAISE * Params.VAULT_SHARE_BPS) / Params.BPS_DENOM;
        assertEq(vaultEth, unit * 25);
        uint256 f = MathLib.floorPrice(vaultEth, Params.CURVE_TOKENS);
        assertGt(f, 0);

        if (Params.GRAD_RAISE == 6 ether) {
            assertEq(startPrice, 2_327_586_206);
            assertEq(gradPrice, 24_166_666_666);
            assertEq(poolPrice, 24_000_000_000);
            assertEq(f, 3_125_000_000);
        }
    }

    function test_ProtocolConfig_RolesAndBounds() public {
        // Guardian can pause, cannot unpause
        vm.prank(guardian);
        config.pauseLaunches();
        assertTrue(config.launchesPaused());

        vm.prank(guardian);
        vm.expectRevert(Errors.Unauthorized.selector);
        config.unpauseLaunches();

        // Timelock can unpause, set maturity factor, set treasury
        vm.startPrank(address(timelock));
        config.unpauseLaunches();
        assertFalse(config.launchesPaused());

        vm.expectRevert(Errors.InvalidParameter.selector);
        config.setMaturityFactor(999);
        vm.expectRevert(Errors.InvalidParameter.selector);
        config.setMaturityFactor(10_001);

        config.setMaturityFactor(5000);
        assertEq(config.maturityFactorBps(), 5000);

        address newTreasury = makeAddr("newTreasury");
        config.setTreasury(newTreasury);
        assertEq(config.treasury(), newTreasury);
        vm.stopPrank();
    }

    function test_FactoryValidationsAndSupply() public {
        // Paused reverts
        vm.prank(guardian);
        config.pauseLaunches();
        vm.prank(creator);
        vm.expectRevert(Errors.LaunchesPaused.selector);
        factory.createLaunch{value: Params.CREATION_FEE + Params.MIN_SEED}(
            ILaunchFactory.CreateParams("Name", "TKN1", "ipfs://x", bytes32(0), 0)
        );
        vm.prank(address(timelock));
        config.unpauseLaunches();

        // Reserved symbol reverts
        vm.prank(creator);
        vm.expectRevert(Errors.ReservedSymbol.selector);
        factory.createLaunch{value: Params.CREATION_FEE + Params.MIN_SEED}(
            ILaunchFactory.CreateParams("Ether", "ETH", "ipfs://x", bytes32(0), 0)
        );

        // Lowercase symbol reverts
        vm.prank(creator);
        vm.expectRevert(Errors.InvalidSymbol.selector);
        factory.createLaunch{value: Params.CREATION_FEE + Params.MIN_SEED}(
            ILaunchFactory.CreateParams("Lower", "abc", "ipfs://x", bytes32(0), 0)
        );

        // Seed too low reverts
        vm.prank(creator);
        vm.expectRevert(Errors.SeedTooLow.selector);
        factory.createLaunch{value: Params.CREATION_FEE + Params.MIN_SEED - 1}(
            ILaunchFactory.CreateParams("LowSeed", "LOW1", "ipfs://x", bytes32(0), 0)
        );

        // Creator alloc > 500 bps reverts
        vm.prank(creator);
        vm.expectRevert(Errors.InvalidParameter.selector);
        factory.createLaunch{value: Params.CREATION_FEE + Params.MIN_SEED}(
            ILaunchFactory.CreateParams("TooHigh", "HIGH", "ipfs://x", bytes32(0), 501)
        );

        // Successful launch with 200 bps creator alloc (unminted 300 bps never exists)
        uint256 treasuryBefore = treasury.balance;
        ILaunchFactory.Launch memory l = _launchDefault("GIWA1", 200, Params.MIN_SEED);

        assertEq(treasury.balance - treasuryBefore, Params.CREATION_FEE);
        assertEq(IFloorVault(l.vault).totalEth(), Params.MIN_SEED);
        LaunchToken tok = LaunchToken(l.token);
        uint256 expectedAlloc = (Params.REF_SUPPLY * 200) / Params.BPS_DENOM;
        assertEq(tok.totalSupply(), Params.CURVE_TOKENS + Params.POOL_TOKENS + expectedAlloc);
        assertEq(tok.balanceOf(l.curve), Params.CURVE_TOKENS + Params.POOL_TOKENS);
        assertEq(tok.balanceOf(l.vesting), expectedAlloc);
        assertTrue(factory.isSymbolTaken("GIWA1"));

        // Cooldown blocks same creator immediately
        vm.prank(creator);
        vm.expectRevert(
            abi.encodeWithSelector(
                Errors.Cooldown.selector, uint64(block.timestamp + Params.LAUNCH_COOLDOWN)
            )
        );
        factory.createLaunch{value: Params.CREATION_FEE + Params.MIN_SEED}(
            ILaunchFactory.CreateParams("Second", "GIWA2", "ipfs://x", bytes32(0), 0)
        );

        // Duplicate symbol blocked even from another creator
        address other = makeAddr("otherCreator");
        vm.deal(other, 1 ether);
        vm.prank(other);
        vm.expectRevert(Errors.SymbolTaken.selector);
        factory.createLaunch{value: Params.CREATION_FEE + Params.MIN_SEED}(
            ILaunchFactory.CreateParams("Dup", "GIWA1", "ipfs://x", bytes32(0), 0)
        );
    }

    function test_GraduationFloorAndPoolExactness() public {
        ILaunchFactory.Launch memory l = _launchDefault("GRAD", 0, Params.MIN_SEED);
        _graduateLaunch(l);

        uint256 expectedPoolEth = (Params.GRAD_RAISE * Params.POOL_SHARE_BPS) / Params.BPS_DENOM;
        uint256 expectedVaultMin =
            Params.MIN_SEED + (Params.GRAD_RAISE * Params.VAULT_SHARE_BPS) / Params.BPS_DENOM;

        (uint256 ethR, uint256 tokR) = IPool(l.pool).reserves();
        assertEq(ethR, expectedPoolEth);
        assertEq(tokR, Params.POOL_TOKENS);
        assertGe(IFloorVault(l.vault).totalEth(), expectedVaultMin);
    }
}
