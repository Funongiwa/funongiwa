// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

interface IProtocolConfig {
    event LaunchesPausedSet(bool paused);
    event MaturityFactorUpdated(uint16 oldFactorBps, uint16 newFactorBps);
    event TreasuryUpdated(address indexed oldTreasury, address indexed newTreasury);

    function treasury() external view returns (address);
    function guardian() external view returns (address);
    function timelock() external view returns (address);
    function maturityFactorBps() external view returns (uint16);
    function launchesPaused() external view returns (bool);

    function pauseLaunches() external;
    function unpauseLaunches() external;
    function setMaturityFactor(uint16 newFactorBps) external;
    function setTreasury(address newTreasury) external;
}
