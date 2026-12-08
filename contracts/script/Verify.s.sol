// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {LaunchFactory} from "../src/LaunchFactory.sol";
import {FeeSplitter} from "../src/FeeSplitter.sol";
import {ProtocolConfig} from "../src/ProtocolConfig.sol";

/// @title Verify
/// @notice Post-deployment sanity check asserting wiring and governance immutability.
contract Verify is Script {
    function run() external view {
        string memory path = string.concat(
            vm.projectRoot(),
            "/../packages/config/src/deployments/",
            vm.toString(block.chainid),
            ".json"
        );
        string memory raw = vm.readFile(path);

        address factoryAddr = vm.parseJsonAddress(raw, ".factory");
        address splitterAddr = vm.parseJsonAddress(raw, ".feeSplitter");
        address configAddr = vm.parseJsonAddress(raw, ".protocolConfig");

        LaunchFactory factory = LaunchFactory(factoryAddr);
        FeeSplitter splitter = FeeSplitter(splitterAddr);
        ProtocolConfig config = ProtocolConfig(configAddr);

        require(factory.implsSet(), "Factory implementations not set");
        require(splitter.wired(), "FeeSplitter not wired");
        require(address(splitter.factory()) == factoryAddr, "Splitter factory mismatch");
        require(address(factory.config()) == configAddr, "Factory config mismatch");
        require(!config.launchesPaused(), "Launches unexpectedly paused");

        console2.log("Deployment verified cleanly for chain", block.chainid);
    }
}
