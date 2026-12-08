// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface ILaunchToken {
    function initialize(
        string calldata name_,
        string calldata symbol_,
        address curve_,
        address pool_,
        address vault_,
        address vesting_,
        address rewards_,
        address health_,
        uint256 creatorAlloc_
    ) external;

    function name() external view returns (string memory);
    function symbol() external view returns (string memory);
    function decimals() external view returns (uint8);
    function totalSupply() external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    function burn(uint256 amount) external;
    function burnFor(address holder, uint256 amount) external;
    function lastAcquired(address account) external view returns (uint64);
    function isExcluded(address account) external view returns (bool);
}
