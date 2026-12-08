// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface ILaunchFactory {
    struct CreateParams {
        string name;
        string symbol;
        string metadataURI;
        bytes32 metadataHash;
        uint16 creatorAllocBps;
    }

    struct Launch {
        address token;
        address curve;
        address pool;
        address vault;
        address vesting;
        address rewards;
        address health;
        address creator;
        uint64 createdAt;
        uint96 seedWei;
    }

    event Launched(
        address indexed token,
        address indexed creator,
        address curve,
        address pool,
        address vault,
        string name,
        string symbol,
        string metadataURI,
        uint96 seedWei,
        uint16 creatorAllocBps
    );

    function createLaunch(CreateParams calldata p) external payable returns (Launch memory);
    function launchOf(address token) external view returns (Launch memory);
    function launchAt(uint256 index) external view returns (address);
    function launchCount() external view returns (uint256);
    function isSymbolTaken(string calldata symbol) external view returns (bool);
    function lastLaunchAt(address creator) external view returns (uint64);
}
