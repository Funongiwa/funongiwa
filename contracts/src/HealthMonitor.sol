// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {Params} from "./Params.sol";
import {Errors} from "./libs/Errors.sol";
import {IHealthMonitor} from "./interfaces/IHealthMonitor.sol";
import {ILaunchToken} from "./interfaces/ILaunchToken.sol";
import {IPool} from "./interfaces/IPool.sol";
import {IFloorVault} from "./interfaces/IFloorVault.sol";
import {ICreatorVesting} from "./interfaces/ICreatorVesting.sol";
import {IProtocolConfig} from "./interfaces/IProtocolConfig.sol";

/// @title HealthMonitor
/// @notice Tracks post-bond trading activity, drives lifecycle state transitions, and pays wind-down/expiry claims.
contract HealthMonitor is ReentrancyGuard, IHealthMonitor {
    address private constant DEAD = 0x000000000000000000000000000000000000dEaD;

    address public immutable factory;

    bool private _initialized;
    ILaunchToken public token;
    address public curve;
    IPool public pool;
    IFloorVault public vault;
    ICreatorVesting public vesting;
    IProtocolConfig public config;

    State private _state;
    uint64 public graduatedAt;
    uint64 public stateSince;
    uint64 public lastPokeAt;
    uint64 public expiredAt;

    uint64 public lastHealthyDay;
    uint64 public healthyStreakDays;

    uint256 public payoutPerToken;

    mapping(uint64 => uint256) public dayVolume;
    mapping(uint64 => uint256) public dayTraders;
    mapping(uint64 => mapping(address => bool)) private _dayTraderSeen;

    constructor(address factory_) {
        if (factory_ == address(0)) revert Errors.ZeroAddress();
        factory = factory_;
        _initialized = true;
    }

    receive() external payable {
        if (msg.sender != address(pool) && msg.sender != address(vault)) {
            revert Errors.Unauthorized();
        }
    }

    /// @inheritdoc IHealthMonitor
    function initialize(
        address token_,
        address curve_,
        address pool_,
        address vault_,
        address vesting_,
        address config_
    ) external {
        if (msg.sender != factory) revert Errors.Unauthorized();
        if (_initialized) revert Errors.AlreadyInitialized();
        if (
            token_ == address(0) || curve_ == address(0) || pool_ == address(0)
                || vault_ == address(0) || vesting_ == address(0) || config_ == address(0)
        ) {
            revert Errors.ZeroAddress();
        }
        _initialized = true;
        token = ILaunchToken(token_);
        curve = curve_;
        pool = IPool(pool_);
        vault = IFloorVault(vault_);
        vesting = ICreatorVesting(vesting_);
        config = IProtocolConfig(config_);
        _state = State.PreBond;
        stateSince = uint64(block.timestamp);
    }

    /// @inheritdoc IHealthMonitor
    function recordTrade(address trader, uint256 ethGross) external {
        if (msg.sender != curve && msg.sender != address(pool)) revert Errors.Unauthorized();
        uint64 day = uint64(block.timestamp / Params.SECONDS_PER_DAY);
        dayVolume[day] += ethGross;
        if (trader != address(0) && !_dayTraderSeen[day][trader]) {
            _dayTraderSeen[day][trader] = true;
            dayTraders[day] += 1;
        }
    }

    /// @inheritdoc IHealthMonitor
    function onGraduated() external {
        if (msg.sender != curve) revert Errors.Unauthorized();
        if (_state != State.PreBond) revert Errors.WrongState();
        graduatedAt = uint64(block.timestamp);
        _transition(State.Healthy);
    }

    /// @inheritdoc IHealthMonitor
    function onExpired() external nonReentrant {
        if (msg.sender != curve) revert Errors.Unauthorized();
        if (_state != State.PreBond) revert Errors.WrongState();

        expiredAt = uint64(block.timestamp);
        vault.transferAllToHealth();

        uint256 outstanding = _outstandingTokens();
        uint256 payoutEth = address(this).balance;
        payoutPerToken = outstanding > 0 ? (payoutEth * Params.WAD) / outstanding : 0;

        _transition(State.Expired);
        emit Expired(address(token), payoutPerToken);
    }

    /// @inheritdoc IHealthMonitor
    function recover() external {
        if (msg.sender != address(vault)) revert Errors.Unauthorized();
        if (_state != State.Watch && _state != State.Warning) revert Errors.WrongState();
        healthyStreakDays = 0;
        lastHealthyDay = 0;
        _transition(State.Healthy);
    }

    /// @inheritdoc IHealthMonitor
    function poke() external {
        if (_state != State.Healthy && _state != State.Watch && _state != State.Warning) {
            revert Errors.WrongState();
        }
        if (
            block.timestamp
                < uint256(graduatedAt) + uint256(Params.GRACE_DAYS) * Params.SECONDS_PER_DAY
        ) {
            revert Errors.WrongState();
        }
        if (lastPokeAt != 0 && block.timestamp < uint256(lastPokeAt) + Params.POKE_COOLDOWN) {
            revert Errors.PokeCooldown();
        }
        lastPokeAt = uint64(block.timestamp);

        (uint256 sumVol, uint256 sumTraders, uint256 tvl) = _windowSums();
        uint256 maturity = config.maturityFactorBps();

        // low = avgVol7 < tvl * LOW_VOLUME_BPS * maturityFactor / 1e8 AND avgTraders7 < LOW_TRADERS
        bool lowVol = sumVol * 1e8
            < tvl * uint256(Params.LOW_VOLUME_BPS) * maturity * Params.HEALTH_WINDOW_DAYS;
        bool lowTraders = sumTraders < Params.LOW_TRADERS * Params.HEALTH_WINDOW_DAYS;
        bool isLow = lowVol && lowTraders;

        if (isLow) {
            healthyStreakDays = 0;
            if (_state == State.Healthy) {
                _transition(State.Watch);
            } else if (
                _state == State.Watch
                    && block.timestamp
                        >= uint256(stateSince) + uint256(Params.WATCH_DAYS) * Params.SECONDS_PER_DAY
            ) {
                _transition(State.Warning);
            } else if (
                _state == State.Warning
                    && block.timestamp
                        >= uint256(stateSince) + uint256(Params.WARNING_DAYS)
                            * Params.SECONDS_PER_DAY
            ) {
                _transition(State.WindDown);
            }
        } else if (_state == State.Watch || _state == State.Warning) {
            uint64 today = uint64(block.timestamp / Params.SECONDS_PER_DAY);
            if (lastHealthyDay != today) {
                if (lastHealthyDay != 0 && today == lastHealthyDay + 1) {
                    healthyStreakDays += 1;
                } else {
                    healthyStreakDays = 1;
                }
                lastHealthyDay = today;
            }
            if (healthyStreakDays >= Params.RECOVERY_DAYS) {
                healthyStreakDays = 0;
                _transition(State.Healthy);
            }
        }
    }

    /// @inheritdoc IHealthMonitor
    function finalize() external nonReentrant {
        if (_state != State.WindDown) revert Errors.WrongState();

        pool.dissolve();
        vault.transferAllToHealth();
        vesting.burnAll();

        uint256 outstanding = _outstandingTokens();
        uint256 payoutEth = address(this).balance;
        payoutPerToken = outstanding > 0 ? (payoutEth * Params.WAD) / outstanding : 0;

        _transition(State.Closed);
        emit WindDownFinalized(address(token), payoutEth, payoutPerToken);
    }

    /// @inheritdoc IHealthMonitor
    function claim(uint256 tokens) external nonReentrant returns (uint256 eth) {
        if (_state != State.Closed && _state != State.Expired) revert Errors.WrongState();
        if (tokens == 0) revert Errors.ZeroAmount();

        eth = (tokens * payoutPerToken) / Params.WAD;
        uint256 bal = address(this).balance;
        if (eth > bal) {
            eth = bal;
        }
        if (eth == 0) revert Errors.NothingToClaim();

        token.burnFor(msg.sender, tokens);
        SafeTransferLib.safeTransferETH(msg.sender, eth);
        emit PayoutClaimed(address(token), msg.sender, tokens, eth);
    }

    /// @inheritdoc IHealthMonitor
    function sweepExpiredUnclaimed() external nonReentrant returns (uint256 eth) {
        if (_state != State.Expired) revert Errors.WrongState();
        if (
            block.timestamp
                < uint256(expiredAt) + uint256(Params.EXPIRED_UNCLAIMED_DAYS)
                    * Params.SECONDS_PER_DAY
        ) {
            revert Errors.SweepNotReady();
        }
        // Pull any post-expiry curve sell fees sitting in vault as well.
        vault.transferAllToHealth();
        eth = address(this).balance;
        if (eth == 0) revert Errors.NothingToClaim();
        SafeTransferLib.safeTransferETH(config.treasury(), eth);
    }

    /// @inheritdoc IHealthMonitor
    function state() external view returns (State) {
        return _state;
    }

    /// @inheritdoc IHealthMonitor
    function metrics()
        external
        view
        returns (uint256 avgVol7, uint256 avgTraders7, uint256 tvl, uint64 sinceTs)
    {
        (uint256 sumVol, uint256 sumTraders, uint256 currentTvl) = _windowSums();
        avgVol7 = sumVol / Params.HEALTH_WINDOW_DAYS;
        avgTraders7 = sumTraders / Params.HEALTH_WINDOW_DAYS;
        tvl = currentTvl;
        sinceTs = stateSince;
    }

    function _windowSums() private view returns (uint256 sumVol, uint256 sumTraders, uint256 tvl) {
        uint64 today = uint64(block.timestamp / Params.SECONDS_PER_DAY);
        for (uint64 i = 0; i < Params.HEALTH_WINDOW_DAYS; ++i) {
            if (today >= i) {
                uint64 d = today - i;
                sumVol += dayVolume[d];
                sumTraders += dayTraders[d];
            }
        }
        (uint256 poolEth,) = pool.reserves();
        tvl = poolEth + vault.totalEth();
    }

    function _outstandingTokens() private view returns (uint256) {
        uint256 excluded = token.balanceOf(curve) + token.balanceOf(address(pool))
            + token.balanceOf(address(vault)) + token.balanceOf(address(vesting))
            + token.balanceOf(address(this)) + token.balanceOf(DEAD);
        uint256 supply = token.totalSupply();
        return supply > excluded ? supply - excluded : 0;
    }

    function _transition(State next) private {
        State prev = _state;
        _state = next;
        stateSince = uint64(block.timestamp);
        emit StateChanged(address(token), uint8(prev), uint8(next), uint64(block.timestamp));
    }
}
