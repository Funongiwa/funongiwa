// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {Params} from "./Params.sol";
import {Errors} from "./libs/Errors.sol";
import {MathLib} from "./libs/MathLib.sol";
import {IFeeSplitter} from "./interfaces/IFeeSplitter.sol";
import {ILaunchFactory} from "./interfaces/ILaunchFactory.sol";
import {IProtocolConfig} from "./interfaces/IProtocolConfig.sol";
import {IRetentionOracle} from "./interfaces/IRetentionOracle.sol";
import {IHolderRewards} from "./interfaces/IHolderRewards.sol";
import {IFloorVault} from "./interfaces/IFloorVault.sol";

/// @title FeeSplitter
/// @notice Singleton trade-fee router splitting fees across creator, holders, floor, buyback, and treasury.
contract FeeSplitter is ReentrancyGuard, IFeeSplitter {
    address public immutable deployer;
    IProtocolConfig public immutable config;
    IRetentionOracle public immutable retentionOracle;

    ILaunchFactory public factory;
    address public buybackExecutor;
    bool public wired;

    mapping(address => uint256) public creatorAccrued;
    mapping(address => uint256) public treasuryAccrued;
    mapping(address => uint256) public buybackEscrow;
    mapping(address => bool) public buybackReleased;
    mapping(address => uint64) public graduatedAt;

    constructor(address config_, address retentionOracle_) {
        if (config_ == address(0) || retentionOracle_ == address(0)) revert Errors.ZeroAddress();
        deployer = msg.sender;
        config = IProtocolConfig(config_);
        retentionOracle = IRetentionOracle(retentionOracle_);
    }

    /// @notice One-time immutable wiring of factory and buybackExecutor during deployment.
    function wire(address factory_, address buybackExecutor_) external {
        if (msg.sender != deployer) revert Errors.Unauthorized();
        if (wired) revert Errors.AlreadyInitialized();
        if (factory_ == address(0) || buybackExecutor_ == address(0)) revert Errors.ZeroAddress();
        wired = true;
        factory = ILaunchFactory(factory_);
        buybackExecutor = buybackExecutor_;
    }

    /// @inheritdoc IFeeSplitter
    function creatorShareBps(address token) public view returns (uint16) {
        uint64 grad = graduatedAt[token];
        if (grad == 0) {
            return Params.CREATOR_FIXED_BPS;
        }
        uint256 elapsed = block.timestamp - grad;
        (uint16 retentionBps,) = retentionOracle.scoreOf(token);
        return MathLib.creatorShareBps(elapsed, retentionBps);
    }

    /// @inheritdoc IFeeSplitter
    function route(address token) external payable nonReentrant {
        if (!wired) revert Errors.WrongState();
        ILaunchFactory.Launch memory l = factory.launchOf(token);
        if (l.token == address(0)) revert Errors.ZeroAddress();
        if (msg.sender != l.curve && msg.sender != l.pool) revert Errors.Unauthorized();
        if (msg.value == 0) return;

        uint256 total = msg.value;
        uint256 creatorMaxAmt = (total * Params.FEE_SPLIT_CREATOR_MAX_BPS) / Params.BPS_DENOM;
        uint16 cBps = creatorShareBps(token);
        uint256 creatorAmt = (total * cBps) / Params.BPS_DENOM;
        uint256 unearnedCreator = creatorMaxAmt > creatorAmt ? creatorMaxAmt - creatorAmt : 0;

        uint256 holdersAmt = (total * Params.FEE_SPLIT_HOLDERS_BPS) / Params.BPS_DENOM;
        uint256 baseFloorAmt = (total * Params.FEE_SPLIT_FLOOR_BPS) / Params.BPS_DENOM;
        uint256 buybackAmt = (total * Params.FEE_SPLIT_BUYBACK_BPS) / Params.BPS_DENOM;
        uint256 treasuryAmt =
            total - creatorAmt - unearnedCreator - holdersAmt - baseFloorAmt - buybackAmt;

        if (holdersAmt > 0 && IHolderRewards(l.rewards).eligibleSupply() == 0) {
            treasuryAmt += holdersAmt;
            holdersAmt = 0;
        }

        creatorAccrued[token] += creatorAmt;
        treasuryAccrued[token] += treasuryAmt;
        buybackEscrow[token] += buybackAmt;

        if (holdersAmt > 0) {
            IHolderRewards(l.rewards).notify{value: holdersAmt}();
        }
        if (baseFloorAmt > 0) {
            IFloorVault(l.vault).depositKind{value: baseFloorAmt}(3);
        }
        if (unearnedCreator > 0) {
            IFloorVault(l.vault).depositKind{value: unearnedCreator}(4);
        }

        emit FeeRouted(
            token,
            total,
            creatorAmt,
            holdersAmt,
            baseFloorAmt + unearnedCreator,
            buybackAmt,
            treasuryAmt
        );
    }

    /// @inheritdoc IFeeSplitter
    function releaseBuybackEscrow(address token) external {
        if (!wired) revert Errors.WrongState();
        ILaunchFactory.Launch memory l = factory.launchOf(token);
        if (msg.sender != l.curve) revert Errors.Unauthorized();
        if (buybackReleased[token]) revert Errors.WrongState();
        buybackReleased[token] = true;
        graduatedAt[token] = uint64(block.timestamp);
    }

    /// @inheritdoc IFeeSplitter
    function withdrawBuyback(address token, uint256 amount) external nonReentrant {
        if (msg.sender != buybackExecutor) revert Errors.Unauthorized();
        if (!buybackReleased[token]) revert Errors.WrongState();
        if (amount == 0 || amount > buybackEscrow[token]) revert Errors.InvalidParameter();

        buybackEscrow[token] -= amount;
        SafeTransferLib.safeTransferETH(buybackExecutor, amount);
    }

    /// @inheritdoc IFeeSplitter
    function claimCreator(address token) external nonReentrant {
        if (!wired) revert Errors.WrongState();
        ILaunchFactory.Launch memory l = factory.launchOf(token);
        if (msg.sender != l.creator) revert Errors.Unauthorized();

        uint256 amount = creatorAccrued[token];
        if (amount == 0) revert Errors.NothingToClaim();
        creatorAccrued[token] = 0;

        SafeTransferLib.safeTransferETH(l.creator, amount);
        emit CreatorClaimed(token, l.creator, amount);
    }

    /// @inheritdoc IFeeSplitter
    function claimTreasury(address token) external nonReentrant {
        uint256 amount = treasuryAccrued[token];
        if (amount == 0) revert Errors.NothingToClaim();
        treasuryAccrued[token] = 0;

        address treasury_ = config.treasury();
        SafeTransferLib.safeTransferETH(treasury_, amount);
        emit TreasuryClaimed(token, treasury_, amount);
    }
}
