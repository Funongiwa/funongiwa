// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IBuybackExecutor {
    event BuybackExecuted(address indexed token, uint256 ethSpent, uint256 tokensBurned);

    function execute(address token) external;
    function lastBuybackAt(address token) external view returns (uint64);
}
