// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IFeeSplitter {
    event FeeRouted(
        address indexed token,
        uint256 total,
        uint256 creator,
        uint256 holders,
        uint256 floor,
        uint256 buyback,
        uint256 treasury
    );
    event CreatorClaimed(address indexed token, address indexed creator, uint256 amount);
    event TreasuryClaimed(address indexed token, address indexed treasury, uint256 amount);

    function route(address token) external payable;
    function claimCreator(address token) external;
    function claimTreasury(address token) external;
    function releaseBuybackEscrow(address token) external;
    function withdrawBuyback(address token, uint256 amount) external;

    function creatorShareBps(address token) external view returns (uint16);
    function buybackEscrow(address token) external view returns (uint256);
    function buybackReleased(address token) external view returns (bool);
    function creatorAccrued(address token) external view returns (uint256);
    function treasuryAccrued(address token) external view returns (uint256);
}
