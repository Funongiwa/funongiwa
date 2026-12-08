// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Params} from "./Params.sol";
import {Errors} from "./libs/Errors.sol";
import {IBuybackExecutor} from "./interfaces/IBuybackExecutor.sol";
import {ILaunchFactory} from "./interfaces/ILaunchFactory.sol";
import {IFeeSplitter} from "./interfaces/IFeeSplitter.sol";
import {IPool} from "./interfaces/IPool.sol";
import {ILaunchToken} from "./interfaces/ILaunchToken.sol";
import {IHealthMonitor} from "./interfaces/IHealthMonitor.sol";

/// @title BuybackExecutor
/// @notice Permissionless executor that spends escrowed buyback ETH in the official pool and burns bought tokens.
contract BuybackExecutor is ReentrancyGuard, IBuybackExecutor {
    ILaunchFactory public immutable factory;
    IFeeSplitter public immutable feeSplitter;

    mapping(address => uint64) public lastBuybackAt;

    constructor(address factory_, address feeSplitter_) {
        if (factory_ == address(0) || feeSplitter_ == address(0)) revert Errors.ZeroAddress();
        factory = ILaunchFactory(factory_);
        feeSplitter = IFeeSplitter(feeSplitter_);
    }

    receive() external payable {
        if (msg.sender != address(feeSplitter)) revert Errors.Unauthorized();
    }

    /// @inheritdoc IBuybackExecutor
    function execute(address token) external nonReentrant {
        ILaunchFactory.Launch memory l = factory.launchOf(token);
        if (l.token == address(0)) revert Errors.ZeroAddress();
        if (!feeSplitter.buybackReleased(token)) revert Errors.WrongState();

        IHealthMonitor.State st = IHealthMonitor(l.health).state();
        if (
            st != IHealthMonitor.State.Healthy && st != IHealthMonitor.State.Watch
                && st != IHealthMonitor.State.Warning
        ) {
            revert Errors.WrongState();
        }

        uint64 prev = lastBuybackAt[token];
        if (prev != 0 && block.timestamp < uint256(prev) + Params.BUYBACK_INTERVAL) {
            revert Errors.BuybackIntervalNotElapsed();
        }

        uint256 escrow = feeSplitter.buybackEscrow(token);
        if (escrow < Params.BUYBACK_MIN_ESCROW) revert Errors.BuybackEscrowTooSmall();

        IPool pool = IPool(l.pool);
        (uint256 ethBefore, uint256 tokBefore) = pool.reserves();
        if (ethBefore == 0 || tokBefore == 0) revert Errors.WrongState();

        uint256 spend = (escrow * Params.BUYBACK_MAX_BPS) / Params.BPS_DENOM;
        // Clamp spend so spot price impact stays within 2% (sqrt(1.02)-1 ~= 0.995% of ethR).
        uint256 impactCap = (ethBefore * 99) / Params.BPS_DENOM;
        if (spend > impactCap) {
            spend = impactCap;
        }
        if (spend == 0) revert Errors.BuybackEscrowTooSmall();

        lastBuybackAt[token] = uint64(block.timestamp);

        feeSplitter.withdrawBuyback(token, spend);
        uint256 tokensOut = pool.buy{value: spend}(1, address(this));

        (uint256 ethAfter, uint256 tokAfter) = pool.reserves();
        // Verify exact price impact <= BUYBACK_MAX_IMPACT_BPS (200 bps = 2%):
        // (ethAfter / tokAfter) <= (ethBefore / tokBefore) * (10000 + 200) / 10000
        if (
            ethAfter * tokBefore * Params.BPS_DENOM
                > ethBefore * tokAfter * (Params.BPS_DENOM + Params.BUYBACK_MAX_IMPACT_BPS)
        ) {
            revert Errors.PriceImpactTooHigh();
        }

        ILaunchToken(token).burn(tokensOut);
        emit BuybackExecuted(token, spend, tokensOut);
    }
}
