// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IHolderRewards {
    event RewardsClaimed(address indexed token, address indexed holder, uint256 amount);

    function initialize(address token_, address feeSplitter_) external;
    function notify() external payable;
    function beforeTransfer(address from, address to, uint256 amount) external;
    function claim() external returns (uint256);
    function pending(address account) external view returns (uint256);
    function eligibleSupply() external view returns (uint256);
}
