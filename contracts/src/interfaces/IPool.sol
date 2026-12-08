// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IPool {
    event Trade(
        address indexed token,
        address indexed trader,
        bool isBuy,
        uint256 ethGross,
        uint256 tokenAmount,
        uint256 feeEth,
        uint256 ethReserve,
        uint256 tokensSold,
        uint8 venue
    );

    function initialize(address token_, address curve_, address health_, address feeSplitter_)
        external;

    function seed(uint256 tokenAmount) external payable;
    function buy(uint256 minTokensOut, address recipient) external payable returns (uint256);
    function sell(uint256 tokensIn, uint256 minEthOut, address recipient) external returns (uint256);
    function sellWithPermit(
        uint256 tokensIn,
        uint256 minEthOut,
        address recipient,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external returns (uint256);

    function quoteBuy(uint256 ethIn) external view returns (uint256 tokensOut, uint256 feeEth);
    function quoteSell(uint256 tokensIn) external view returns (uint256 netEth, uint256 feeEth);
    function reserves() external view returns (uint256 ethR, uint256 tokenR);
    function dissolve() external;
}
