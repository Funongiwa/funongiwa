// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {LibClone} from "solady/utils/LibClone.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {Params} from "./Params.sol";
import {Errors} from "./libs/Errors.sol";
import {ILaunchFactory} from "./interfaces/ILaunchFactory.sol";
import {IProtocolConfig} from "./interfaces/IProtocolConfig.sol";
import {ILaunchToken} from "./interfaces/ILaunchToken.sol";
import {IBondingCurve} from "./interfaces/IBondingCurve.sol";
import {IPool} from "./interfaces/IPool.sol";
import {IFloorVault} from "./interfaces/IFloorVault.sol";
import {ICreatorVesting} from "./interfaces/ICreatorVesting.sol";
import {IHolderRewards} from "./interfaces/IHolderRewards.sol";
import {IHealthMonitor} from "./interfaces/IHealthMonitor.sol";

/// @title LaunchFactory
/// @notice Deploys and wires minimal-clone token launch suites for FunOnGiwa.
contract LaunchFactory is ReentrancyGuard, ILaunchFactory {
    struct Implementations {
        address token;
        address curve;
        address pool;
        address vault;
        address vesting;
        address rewards;
        address health;
    }

    address public immutable deployer;
    IProtocolConfig public immutable config;
    address public immutable feeSplitter;

    Implementations public impls;
    bool public implsSet;

    address[] private _allLaunches;
    mapping(address => Launch) private _launches;
    mapping(bytes32 => bool) private _symbolUsed;
    mapping(bytes32 => bool) private _reservedSymbols;
    mapping(address => uint64) public lastLaunchAt;

    constructor(address config_, address feeSplitter_) {
        if (config_ == address(0) || feeSplitter_ == address(0)) revert Errors.ZeroAddress();
        deployer = msg.sender;
        config = IProtocolConfig(config_);
        feeSplitter = feeSplitter_;

        // Reserved symbols cannot be claimed by launches.
        _reservedSymbols[keccak256("ETH")] = true;
        _reservedSymbols[keccak256("WETH")] = true;
        _reservedSymbols[keccak256("GIWA")] = true;
        _reservedSymbols[keccak256("USDC")] = true;
        _reservedSymbols[keccak256("USDT")] = true;
        _reservedSymbols[keccak256("DAI")] = true;
        _reservedSymbols[keccak256("WBTC")] = true;
        _reservedSymbols[keccak256("BTC")] = true;
        _reservedSymbols[keccak256("FUN")] = true;
        _reservedSymbols[keccak256("FOG")] = true;
    }

    /// @notice One-time immutable registration of implementation addresses during deployment.
    function setImplementations(Implementations calldata impls_) external {
        if (msg.sender != deployer) revert Errors.Unauthorized();
        if (implsSet) revert Errors.AlreadyInitialized();
        if (
            impls_.token == address(0) || impls_.curve == address(0) || impls_.pool == address(0)
                || impls_.vault == address(0) || impls_.vesting == address(0)
                || impls_.rewards == address(0) || impls_.health == address(0)
        ) {
            revert Errors.ZeroAddress();
        }
        implsSet = true;
        impls = impls_;
    }

    /// @inheritdoc ILaunchFactory
    function createLaunch(CreateParams calldata p)
        external
        payable
        nonReentrant
        returns (Launch memory launch)
    {
        if (!implsSet) revert Errors.WrongState();
        if (config.launchesPaused()) revert Errors.LaunchesPaused();

        _validateParams(p);

        uint64 prevLaunch = lastLaunchAt[msg.sender];
        if (prevLaunch != 0 && block.timestamp < uint256(prevLaunch) + Params.LAUNCH_COOLDOWN) {
            revert Errors.Cooldown(uint64(uint256(prevLaunch) + Params.LAUNCH_COOLDOWN));
        }

        if (msg.value < Params.CREATION_FEE + Params.MIN_SEED) revert Errors.SeedTooLow();
        uint256 seedAmount = msg.value - Params.CREATION_FEE;
        if (seedAmount > type(uint96).max) revert Errors.InvalidParameter();

        bytes32 symHash = keccak256(bytes(p.symbol));
        _symbolUsed[symHash] = true;
        lastLaunchAt[msg.sender] = uint64(block.timestamp);

        launch = _deployAndWire(p, uint96(seedAmount));
        _launches[launch.token] = launch;
        _allLaunches.push(launch.token);

        SafeTransferLib.safeTransferETH(config.treasury(), Params.CREATION_FEE);
        IFloorVault(launch.vault).depositKind{value: seedAmount}(0);

        _emitLaunched(launch, p, uint96(seedAmount));
    }

    function _emitLaunched(Launch memory launch, CreateParams calldata p, uint96 seedWei) private {
        emit Launched(
            launch.token,
            launch.creator,
            launch.curve,
            launch.pool,
            launch.vault,
            p.name,
            p.symbol,
            p.metadataURI,
            seedWei,
            p.creatorAllocBps
        );
    }

    /// @inheritdoc ILaunchFactory
    function launchOf(address token) external view returns (Launch memory) {
        return _launches[token];
    }

    /// @inheritdoc ILaunchFactory
    function launchAt(uint256 index) external view returns (address) {
        return _allLaunches[index];
    }

    /// @inheritdoc ILaunchFactory
    function launchCount() external view returns (uint256) {
        return _allLaunches.length;
    }

    /// @inheritdoc ILaunchFactory
    function isSymbolTaken(string calldata symbol) external view returns (bool) {
        bytes32 h = keccak256(bytes(symbol));
        return _symbolUsed[h] || _reservedSymbols[h];
    }

    function _validateParams(CreateParams calldata p) private view {
        uint256 nameLen = bytes(p.name).length;
        if (nameLen < Params.NAME_MIN_BYTES || nameLen > Params.NAME_MAX_BYTES) {
            revert Errors.InvalidName();
        }

        bytes memory sym = bytes(p.symbol);
        if (sym.length < Params.SYMBOL_MIN_CHARS || sym.length > Params.SYMBOL_MAX_CHARS) {
            revert Errors.InvalidSymbol();
        }
        for (uint256 i = 0; i < sym.length; ++i) {
            bytes1 c = sym[i];
            bool isUpper = c >= 0x41 && c <= 0x5A; // A-Z
            bool isDigit = c >= 0x30 && c <= 0x39; // 0-9
            if (!isUpper && !isDigit) revert Errors.InvalidSymbol();
        }

        bytes32 symHash = keccak256(sym);
        if (_reservedSymbols[symHash]) revert Errors.ReservedSymbol();
        if (_symbolUsed[symHash]) revert Errors.SymbolTaken();

        if (p.creatorAllocBps > Params.CREATOR_MAX_ALLOC_BPS) revert Errors.InvalidParameter();
    }

    function _deployAndWire(CreateParams calldata p, uint96 seedWei)
        private
        returns (Launch memory l)
    {
        Implementations memory m = impls;
        l.token = LibClone.clone(m.token);
        l.curve = LibClone.clone(m.curve);
        l.pool = LibClone.clone(m.pool);
        l.vault = LibClone.clone(m.vault);
        l.vesting = LibClone.clone(m.vesting);
        l.rewards = LibClone.clone(m.rewards);
        l.health = LibClone.clone(m.health);
        l.creator = msg.sender;
        l.createdAt = uint64(block.timestamp);
        l.seedWei = seedWei;

        uint256 creatorAlloc = (Params.REF_SUPPLY * uint256(p.creatorAllocBps)) / Params.BPS_DENOM;

        // Initialize rewards before token so mint transfer hooks resolve cleanly.
        IHolderRewards(l.rewards).initialize(l.token, feeSplitter);
        ILaunchToken(l.token)
            .initialize(
                p.name,
                p.symbol,
                l.curve,
                l.pool,
                l.vault,
                l.vesting,
                l.rewards,
                l.health,
                creatorAlloc
            );
        IBondingCurve(l.curve)
            .initialize(l.token, l.pool, l.vault, l.vesting, l.health, feeSplitter);
        IPool(l.pool).initialize(l.token, l.curve, l.health, feeSplitter);
        IFloorVault(l.vault).initialize(l.token, l.curve, l.pool, l.vesting, l.health, feeSplitter);
        ICreatorVesting(l.vesting).initialize(l.token, msg.sender, l.curve, l.health, creatorAlloc);
        IHealthMonitor(l.health)
            .initialize(l.token, l.curve, l.pool, l.vault, l.vesting, address(config));
    }
}
