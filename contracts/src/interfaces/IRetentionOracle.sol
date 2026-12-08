// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IRetentionOracle {
    event RetentionPublished(address indexed token, uint16 scoreBps, uint32 epoch);
    event PublisherUpdated(address indexed oldPublisher, address indexed newPublisher);

    function publish(address token, uint16 scoreBps, uint32 epoch) external;
    function scoreOf(address token) external view returns (uint16 scoreBps, uint64 updatedAt);
    function publisher() external view returns (address);
    function setPublisher(address newPublisher) external;
}
