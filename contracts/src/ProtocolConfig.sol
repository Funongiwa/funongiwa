// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Params} from "./Params.sol";
import {Errors} from "./libs/Errors.sol";
import {IProtocolConfig} from "./interfaces/IProtocolConfig.sol";

/// @title ProtocolConfig
/// @notice Singleton governance-controlled configuration for FunOnGiwa.
/// @dev Holds no funds and has no power over per-token funds or live token parameters.
contract ProtocolConfig is IProtocolConfig {
    address public treasury;
    address public immutable guardian;
    address public immutable timelock;
    uint16 public maturityFactorBps;
    bool public launchesPaused;

    modifier onlyGuardian() {
        if (msg.sender != guardian) revert Errors.Unauthorized();
        _;
    }

    modifier onlyTimelock() {
        if (msg.sender != timelock) revert Errors.Unauthorized();
        _;
    }

    constructor(address treasury_, address guardian_, address timelock_) {
        if (treasury_ == address(0) || guardian_ == address(0) || timelock_ == address(0)) {
            revert Errors.ZeroAddress();
        }
        treasury = treasury_;
        guardian = guardian_;
        timelock = timelock_;
        maturityFactorBps = Params.MATURITY_FACTOR_DEFAULT_BPS;
    }

    /// @inheritdoc IProtocolConfig
    function pauseLaunches() external onlyGuardian {
        launchesPaused = true;
        emit LaunchesPausedSet(true);
    }

    /// @inheritdoc IProtocolConfig
    function unpauseLaunches() external onlyTimelock {
        launchesPaused = false;
        emit LaunchesPausedSet(false);
    }

    /// @inheritdoc IProtocolConfig
    function setMaturityFactor(uint16 newFactorBps) external onlyTimelock {
        if (
            newFactorBps < Params.MATURITY_FACTOR_MIN_BPS
                || newFactorBps > Params.MATURITY_FACTOR_DEFAULT_BPS
        ) {
            revert Errors.InvalidParameter();
        }
        uint16 old = maturityFactorBps;
        maturityFactorBps = newFactorBps;
        emit MaturityFactorUpdated(old, newFactorBps);
    }

    /// @inheritdoc IProtocolConfig
    function setTreasury(address newTreasury) external onlyTimelock {
        if (newTreasury == address(0)) revert Errors.ZeroAddress();
        address old = treasury;
        treasury = newTreasury;
        emit TreasuryUpdated(old, newTreasury);
    }
}
