// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {Params} from "../src/Params.sol";
import {ProtocolConfig} from "../src/ProtocolConfig.sol";
import {RetentionOracle} from "../src/RetentionOracle.sol";
import {FeeSplitter} from "../src/FeeSplitter.sol";
import {LaunchFactory} from "../src/LaunchFactory.sol";
import {BuybackExecutor} from "../src/BuybackExecutor.sol";
import {LaunchToken} from "../src/LaunchToken.sol";
import {BondingCurve} from "../src/BondingCurve.sol";
import {Pool} from "../src/Pool.sol";
import {FloorVault} from "../src/FloorVault.sol";
import {CreatorVesting} from "../src/CreatorVesting.sol";
import {HolderRewards} from "../src/HolderRewards.sol";
import {HealthMonitor} from "../src/HealthMonitor.sol";

/// @title Deploy
/// @notice Deploys the complete FunOnGiwa protocol and writes `packages/config/src/deployments/<chainId>.json`.
contract Deploy is Script {
    struct DeployedAddresses {
        address timelock;
        address protocolConfig;
        address retentionOracle;
        address feeSplitter;
        address factory;
        address buybackExecutor;
        address tokenImpl;
        address curveImpl;
        address poolImpl;
        address vaultImpl;
        address vestingImpl;
        address rewardsImpl;
        address healthImpl;
    }

    function run() external returns (DeployedAddresses memory d) {
        uint256 deployerKey = vm.envOr(
            "DEPLOYER_PRIVATE_KEY",
            uint256(0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80)
        );
        address deployer = vm.addr(deployerKey);

        address multisig = vm.envOr("MULTISIG_ADDRESS", deployer);
        address treasury = vm.envOr("TREASURY_ADDRESS", multisig);
        address guardian = vm.envOr("GUARDIAN_ADDRESS", multisig);
        address publisher = vm.envOr("RETENTION_PUBLISHER_ADDRESS", deployer);

        uint256 startBlock = block.number;
        vm.startBroadcast(deployerKey);

        d = _deployCore(multisig, treasury, guardian, publisher);
        _deployImplsAndWire(d);

        vm.stopBroadcast();

        _writeDeploymentJson(d, startBlock);
        console2.log("FunOnGiwa deployed on chain", block.chainid);
        console2.log("LaunchFactory:", d.factory);
    }

    function _deployCore(address multisig, address treasury, address guardian, address publisher)
        private
        returns (DeployedAddresses memory d)
    {
        address[] memory proposers = new address[](1);
        proposers[0] = multisig;
        address[] memory executors = new address[](1);
        executors[0] = multisig;

        d.timelock = address(
            new TimelockController(Params.TIMELOCK_DELAY, proposers, executors, address(0))
        );
        d.protocolConfig = address(new ProtocolConfig(treasury, guardian, d.timelock));
        d.retentionOracle = address(new RetentionOracle(publisher, d.timelock));
        d.feeSplitter = address(new FeeSplitter(d.protocolConfig, d.retentionOracle));
        d.factory = address(new LaunchFactory(d.protocolConfig, d.feeSplitter));
        d.buybackExecutor = address(new BuybackExecutor(d.factory, d.feeSplitter));
    }

    function _deployImplsAndWire(DeployedAddresses memory d) private {
        d.tokenImpl = address(new LaunchToken(d.factory));
        d.curveImpl = address(new BondingCurve(d.factory));
        d.poolImpl = address(new Pool(d.factory));
        d.vaultImpl = address(new FloorVault(d.factory));
        d.vestingImpl = address(new CreatorVesting(d.factory));
        d.rewardsImpl = address(new HolderRewards(d.factory));
        d.healthImpl = address(new HealthMonitor(d.factory));

        FeeSplitter(d.feeSplitter).wire(d.factory, d.buybackExecutor);
        LaunchFactory(d.factory)
            .setImplementations(
                LaunchFactory.Implementations({
                    token: d.tokenImpl,
                    curve: d.curveImpl,
                    pool: d.poolImpl,
                    vault: d.vaultImpl,
                    vesting: d.vestingImpl,
                    rewards: d.rewardsImpl,
                    health: d.healthImpl
                })
            );
    }

    function _writeDeploymentJson(DeployedAddresses memory d, uint256 deployedAtBlock) private {
        string memory root = "root";
        vm.serializeUint(root, "chainId", block.chainid);
        vm.serializeString(root, "paramsVersion", Params.PARAMS_VERSION);
        vm.serializeUint(root, "deployedAtBlock", deployedAtBlock);
        vm.serializeAddress(root, "protocolConfig", d.protocolConfig);
        vm.serializeAddress(root, "timelock", d.timelock);
        vm.serializeAddress(root, "factory", d.factory);
        vm.serializeAddress(root, "feeSplitter", d.feeSplitter);
        vm.serializeAddress(root, "buybackExecutor", d.buybackExecutor);
        vm.serializeAddress(root, "retentionOracle", d.retentionOracle);

        string memory implKey = "impl";
        vm.serializeAddress(implKey, "token", d.tokenImpl);
        vm.serializeAddress(implKey, "curve", d.curveImpl);
        vm.serializeAddress(implKey, "pool", d.poolImpl);
        vm.serializeAddress(implKey, "vault", d.vaultImpl);
        vm.serializeAddress(implKey, "vesting", d.vestingImpl);
        vm.serializeAddress(implKey, "rewards", d.rewardsImpl);
        string memory implJson = vm.serializeAddress(implKey, "health", d.healthImpl);

        string memory outJson = vm.serializeString(root, "implementations", implJson);
        string memory path = string.concat(
            vm.projectRoot(),
            "/../packages/config/src/deployments/",
            vm.toString(block.chainid),
            ".json"
        );
        vm.writeJson(outJson, path);
    }
}
