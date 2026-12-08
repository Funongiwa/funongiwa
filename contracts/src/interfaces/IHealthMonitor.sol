// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IHealthMonitor {
    enum State {
        PreBond,
        Healthy,
        Watch,
        Warning,
        WindDown,
        Closed,
        Expired
    }

    event StateChanged(address indexed token, uint8 from, uint8 to, uint64 at);
    event WindDownFinalized(address indexed token, uint256 payoutEth, uint256 payoutPerToken);
    event PayoutClaimed(address indexed token, address indexed holder, uint256 tokens, uint256 eth);
    event Expired(address indexed token, uint256 payoutPerToken);

    function initialize(
        address token_,
        address curve_,
        address pool_,
        address vault_,
        address vesting_,
        address config_
    ) external;

    function recordTrade(address trader, uint256 ethGross) external;
    function onGraduated() external;
    function onExpired() external;
    function recover() external;
    function poke() external;
    function finalize() external;
    function claim(uint256 tokens) external returns (uint256 eth);
    function sweepExpiredUnclaimed() external returns (uint256 eth);

    function state() external view returns (State);
    function metrics()
        external
        view
        returns (uint256 avgVol7, uint256 avgTraders7, uint256 tvl, uint64 sinceTs);
    function payoutPerToken() external view returns (uint256);
    function graduatedAt() external view returns (uint64);
    function lastPokeAt() external view returns (uint64);
}
