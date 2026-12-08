// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Params} from "./Params.sol";
import {Errors} from "./libs/Errors.sol";
import {IRetentionOracle} from "./interfaces/IRetentionOracle.sol";

/// @title RetentionOracle
/// @notice Publishes bounded weekly holder-retention scores for graduated tokens.
contract RetentionOracle is IRetentionOracle {
    struct ScoreRecord {
        uint16 scoreBps;
        uint32 epoch;
        uint64 updatedAt;
    }

    address public immutable timelock;
    address public publisher;

    mapping(address => ScoreRecord) private _records;

    modifier onlyPublisher() {
        if (msg.sender != publisher) revert Errors.Unauthorized();
        _;
    }

    modifier onlyTimelock() {
        if (msg.sender != timelock) revert Errors.Unauthorized();
        _;
    }

    constructor(address publisher_, address timelock_) {
        if (publisher_ == address(0) || timelock_ == address(0)) revert Errors.ZeroAddress();
        publisher = publisher_;
        timelock = timelock_;
    }

    /// @inheritdoc IRetentionOracle
    function publish(address token, uint16 scoreBps, uint32 epoch) external onlyPublisher {
        if (token == address(0)) revert Errors.ZeroAddress();
        if (scoreBps > Params.BPS_DENOM) revert Errors.InvalidParameter();

        ScoreRecord storage rec = _records[token];
        if (epoch <= rec.epoch) revert Errors.InvalidEpoch();

        if (rec.updatedAt != 0) {
            uint16 prev = rec.scoreBps;
            uint16 diff = scoreBps > prev ? scoreBps - prev : prev - scoreBps;
            if (diff > Params.RETENTION_MAX_STEP_BPS) revert Errors.InvalidStep();
        }

        rec.scoreBps = scoreBps;
        rec.epoch = epoch;
        rec.updatedAt = uint64(block.timestamp);

        emit RetentionPublished(token, scoreBps, epoch);
    }

    /// @inheritdoc IRetentionOracle
    function scoreOf(address token) external view returns (uint16 scoreBps, uint64 updatedAt) {
        ScoreRecord storage rec = _records[token];
        updatedAt = rec.updatedAt;
        if (
            updatedAt == 0
                || block.timestamp
                    > uint256(updatedAt) + uint256(Params.RETENTION_STALE_DAYS)
                        * Params.SECONDS_PER_DAY
        ) {
            return (0, updatedAt);
        }
        return (rec.scoreBps, updatedAt);
    }

    /// @inheritdoc IRetentionOracle
    function setPublisher(address newPublisher) external onlyTimelock {
        if (newPublisher == address(0)) revert Errors.ZeroAddress();
        address old = publisher;
        publisher = newPublisher;
        emit PublisherUpdated(old, newPublisher);
    }
}
