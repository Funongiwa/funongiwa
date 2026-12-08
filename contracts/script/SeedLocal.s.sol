// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {Params} from "../src/Params.sol";
import {ILaunchFactory} from "../src/interfaces/ILaunchFactory.sol";
import {IBondingCurve} from "../src/interfaces/IBondingCurve.sol";

/// @title SeedLocal
/// @notice Seeds local Anvil with sample pre-bond and active launches for development & E2E checks.
contract SeedLocal is Script {
    function run() external {
        string memory path = string.concat(
            vm.projectRoot(),
            "/../packages/config/src/deployments/",
            vm.toString(block.chainid),
            ".json"
        );
        string memory raw = vm.readFile(path);
        ILaunchFactory factory = ILaunchFactory(vm.parseJsonAddress(raw, ".factory"));

        uint256 creatorKey = vm.envOr(
            "DEPLOYER_PRIVATE_KEY",
            uint256(0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80)
        );
        uint256 buyerKey =
            uint256(0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d);

        vm.startBroadcast(creatorKey);
        ILaunchFactory.Launch memory l = factory.createLaunch{
            value: Params.CREATION_FEE + Params.SEED_TIER_STANDARD
        }(
            ILaunchFactory.CreateParams({
                name: "Giwa Roof Tile",
                symbol: "TILE",
                metadataURI: "ipfs://bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku",
                metadataHash: keccak256("TILE-v1"),
                creatorAllocBps: 300
            })
        );
        vm.stopBroadcast();

        vm.startBroadcast(buyerKey);
        // 0.04 ETH stays within the 2% early-window wallet cap at launch.
        IBondingCurve(l.curve).buy{value: 0.04 ether}(1, vm.addr(buyerKey));
        vm.stopBroadcast();

        console2.log("Seeded token TILE at:", l.token);
        console2.log("Curve:", l.curve);
    }
}
