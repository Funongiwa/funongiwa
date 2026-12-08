// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface ICreatorVesting {
    event VestingStarted(address indexed token, uint64 start);
    event VestingReleased(address indexed token, uint256 amount);

    function initialize(
        address token_,
        address creator_,
        address curve_,
        address health_,
        uint256 totalAllocation_
    ) external;

    function start(uint64 startTime) external;
    function release() external returns (uint256);
    function burnAll() external;
    function releasable() external view returns (uint256);
    function startTime() external view returns (uint64);
    function totalAllocation() external view returns (uint256);
    function released() external view returns (uint256);
}
