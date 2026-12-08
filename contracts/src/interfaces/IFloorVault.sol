// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IFloorVault {
    event Redeemed(
        address indexed token,
        address indexed holder,
        uint256 tokens,
        uint256 ethOut,
        uint256 feeKept,
        uint256 floorPriceAfter
    );

    event VaultDeposit(address indexed token, address indexed from, uint256 amount, uint8 kind);

    function initialize(
        address token_,
        address curve_,
        address pool_,
        address vesting_,
        address health_,
        address feeSplitter_
    ) external;

    function deposit() external payable;
    function depositKind(uint8 kind) external payable;
    function topUp() external payable;
    function transferAllToHealth() external returns (uint256 amount);

    function totalEth() external view returns (uint256);
    function circulating() external view returns (uint256);
    function floorPrice() external view returns (uint256);
    function capLeft() external view returns (uint256);
    function quoteRedeem(uint256 tokens) external view returns (uint256 ethOut, uint256 feeEth);
    function redeem(uint256 tokens, uint256 minEthOut, address recipient) external returns (uint256);
}
