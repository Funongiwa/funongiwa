// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IBondingCurve {
    enum Phase {
        Active,
        Graduated,
        Expired
    }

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

    event Graduated(
        address indexed token, uint256 raise, uint256 poolEth, uint256 vaultEth, uint256 poolTokens
    );

    function initialize(
        address token_,
        address pool_,
        address vault_,
        address vesting_,
        address health_,
        address feeSplitter_
    ) external;

    function phase() external view returns (Phase);
    function tokensSold() external view returns (uint256);
    function ethReserve() external view returns (uint256);
    function lastTradeAt() external view returns (uint64);
    function createdAt() external view returns (uint64);
    function lastBuyBlock(address account) external view returns (uint256);

    function buy(uint256 minTokensOut, address recipient)
        external
        payable
        returns (uint256 tokensOut);
    function sell(uint256 tokensIn, uint256 minEthOut, address recipient)
        external
        returns (uint256 ethOut);
    function sellWithPermit(
        uint256 tokensIn,
        uint256 minEthOut,
        address recipient,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external returns (uint256 ethOut);

    function quoteBuy(uint256 grossEth)
        external
        view
        returns (uint256 tokensOut, uint256 feeEth, uint256 grossUsed, bool completes);
    function quoteSell(uint256 tokensIn) external view returns (uint256 netEth, uint256 feeEth);
    function currentFeeBps() external view returns (uint16);
    function expire() external;
}
