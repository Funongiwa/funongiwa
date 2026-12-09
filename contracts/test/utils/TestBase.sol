// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {Params} from "../../src/Params.sol";
import {ProtocolConfig} from "../../src/ProtocolConfig.sol";
import {RetentionOracle} from "../../src/RetentionOracle.sol";
import {FeeSplitter} from "../../src/FeeSplitter.sol";
import {LaunchFactory} from "../../src/LaunchFactory.sol";
import {BuybackExecutor} from "../../src/BuybackExecutor.sol";
import {LaunchToken} from "../../src/LaunchToken.sol";
import {BondingCurve} from "../../src/BondingCurve.sol";
import {Pool} from "../../src/Pool.sol";
import {FloorVault} from "../../src/FloorVault.sol";
import {CreatorVesting} from "../../src/CreatorVesting.sol";
import {HolderRewards} from "../../src/HolderRewards.sol";
import {HealthMonitor} from "../../src/HealthMonitor.sol";
import {ILaunchFactory} from "../../src/interfaces/ILaunchFactory.sol";
import {IBondingCurve} from "../../src/interfaces/IBondingCurve.sol";

abstract contract TestBase is Test {
    TimelockController public timelock;
    ProtocolConfig public config;
    RetentionOracle public oracle;
    FeeSplitter public splitter;
    LaunchFactory public factory;
    BuybackExecutor public buyback;

    address public multisig = makeAddr("multisig");
    address public treasury = makeAddr("treasury");
    address public guardian = makeAddr("guardian");
    address public publisher = makeAddr("publisher");
    address public creator = makeAddr("creator");

    function setUp() public virtual {
        vm.warp(1_700_000_000);

        address[] memory proposers = new address[](1);
        proposers[0] = multisig;
        address[] memory executors = new address[](1);
        executors[0] = multisig;

        timelock = new TimelockController(Params.TIMELOCK_DELAY, proposers, executors, address(0));
        config = new ProtocolConfig(treasury, guardian, address(timelock));
        oracle = new RetentionOracle(publisher, address(timelock));
        splitter = new FeeSplitter(address(config), address(oracle));
        factory = new LaunchFactory(address(config), address(splitter));
        buyback = new BuybackExecutor(address(factory), address(splitter));

        LaunchFactory.Implementations memory impls = LaunchFactory.Implementations({
            token: address(new LaunchToken(address(factory))),
            curve: address(new BondingCurve(address(factory))),
            pool: address(new Pool(address(factory))),
            vault: address(new FloorVault(address(factory))),
            vesting: address(new CreatorVesting(address(factory))),
            rewards: address(new HolderRewards(address(factory))),
            health: address(new HealthMonitor(address(factory)))
        });

        splitter.wire(address(factory), address(buyback));
        factory.setImplementations(impls);

        vm.deal(creator, 100 ether);
    }

    function _launchDefault(string memory symbol, uint16 creatorAllocBps, uint256 seedWei)
        internal
        returns (ILaunchFactory.Launch memory)
    {
        vm.prank(creator);
        return factory.createLaunch{value: Params.CREATION_FEE + seedWei}(
            ILaunchFactory.CreateParams({
                name: string.concat("Token ", symbol),
                symbol: symbol,
                metadataURI: "ipfs://bafkreitest",
                metadataHash: keccak256(bytes(symbol)),
                creatorAllocBps: creatorAllocBps
            })
        );
    }

    function _graduateLaunch(ILaunchFactory.Launch memory l)
        internal
        returns (address[] memory buyers)
    {
        // Move past early fee and early cap windows so 5% cap applies (16+ buyers needed for 800M tokens).
        vm.warp(block.timestamp + Params.EARLY_CAP_WINDOW + 1);
        buyers = new address[](20);
        IBondingCurve curve = IBondingCurve(l.curve);

        for (uint256 i = 0; i < 20; ++i) {
            if (curve.phase() == IBondingCurve.Phase.Graduated) break;
            buyers[i] = makeAddr(string.concat("gradBuyer", vm.toString(i)));
            vm.deal(buyers[i], 5 ether);
            vm.roll(block.number + 1);

            // Compute a safe buy amount that stays under the 5% (50M token) wallet cap.
            uint256 remainingTokens = Params.CURVE_TOKENS - curve.tokensSold();
            uint256 targetTokens =
                remainingTokens > 45_000_000 ether ? 45_000_000 ether : remainingTokens;
            // Estimate net ETH needed for targetTokens: K / (y - target) - x
            uint256 x = Params.X0 + curve.ethReserve();
            uint256 y = Params.Y0 - curve.tokensSold();
            uint256 netNeeded = ((Params.K - 1) / (y - targetTokens)) + 1 - x;
            uint256 gross = ((netNeeded * Params.BPS_DENOM) / (Params.BPS_DENOM - Params.FEE_BPS))
                + (Params.GRAD_RAISE / 6000);

            vm.prank(buyers[i]);
            curve.buy{value: gross}(1, buyers[i]);
        }
        assertEq(uint8(curve.phase()), uint8(IBondingCurve.Phase.Graduated), "Must graduate");
    }

    function _signPermit(
        LaunchToken tok,
        uint256 ownerPk,
        address spender,
        uint256 value,
        uint256 deadline
    ) internal view returns (uint8 v, bytes32 r, bytes32 s) {
        address owner = vm.addr(ownerPk);
        bytes32 permitTypehash = keccak256(
            "Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"
        );
        bytes32 structHash = keccak256(
            abi.encode(permitTypehash, owner, spender, value, tok.nonces(owner), deadline)
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", tok.DOMAIN_SEPARATOR(), structHash));
        return vm.sign(ownerPk, digest);
    }
}
