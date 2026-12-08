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
        // 1. Start price X0 / Y0 ≈ 2.3276e-9 ETH per token
        uint256 startPrice = (Params.X0 * Params.WAD) / Params.Y0;
        assertEq(startPrice, 2_327_586_206);

        // 2. Graduation price (X0 + R) / (Y0 - S) ≈ 2.4167e-8 ETH per token
        uint256 gradPrice =
            ((Params.X0 + Params.GRAD_RAISE) * Params.WAD) / (Params.Y0 - Params.CURVE_TOKENS);
        assertEq(gradPrice, 24_166_666_666);

        // 3. Net buy of 0.1 ETH at tokensSold = 0
        uint256 netDx = 0.1 ether;
        uint256 expectedTokens = Params.Y0 - MathLib.ceilDiv(Params.K, Params.X0 + netDx);
        assertEq(expectedTokens, 41_428_571_428_571_428_571_428_571);

        // 4. Buying to completion: ethReserve = ceilDiv(K, Y0 - S) - X0 == 6e18
        uint256 requiredRaise =
            MathLib.ceilDiv(Params.K, Params.Y0 - Params.CURVE_TOKENS) - Params.X0;
        assertEq(requiredRaise, Params.GRAD_RAISE);

        // 5. Pool seed price: 3.6e18 / 1.5e26 = 2.4e-8 within 1% of curve end price
        uint256 poolEth = (Params.GRAD_RAISE * Params.POOL_SHARE_BPS) / Params.BPS_DENOM;
        assertEq(poolEth, 3.6 ether);
        uint256 poolPrice = (poolEth * Params.WAD) / Params.POOL_TOKENS;
        assertEq(poolPrice, 24_000_000_000);
        uint256 diffBps = ((gradPrice - poolPrice) * Params.BPS_DENOM) / gradPrice;
        assertLt(diffBps, 100);

        // 6. Floor with 0.1 ETH seed at graduation: vault 2.5e18, circulating 8e26, F = 3.125e-9
        uint256 vaultEth =
            Params.MIN_SEED + (Params.GRAD_RAISE * Params.VAULT_SHARE_BPS) / Params.BPS_DENOM;
        assertEq(vaultEth, 2.5 ether);
        uint256 f = MathLib.floorPrice(vaultEth, Params.CURVE_TOKENS);
        assertEq(f, 3_125_000_000);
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

        (uint256 ethR, uint256 tokR) = IPool(l.pool).reserves();
        assertEq(ethR, 3.6 ether);
        assertEq(tokR, Params.POOL_TOKENS);
        assertGe(IFloorVault(l.vault).totalEth(), 2.5 ether); // 0.1 seed + 2.4 grad + fee shares
    }
}
