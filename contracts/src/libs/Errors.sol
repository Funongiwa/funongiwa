// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title Errors
/// @notice Shared custom errors across FunOnGiwa contracts.
/// @dev Error names match `packages/sdk/src/errors.ts` and UI i18n keys.
library Errors {
    // Spec user-facing errors (Section 12.10)
    error WalletCapExceeded();
    error OneBuyPerBlock();
    error SlippageExceeded();
    error DailyCapReached();
    error HoldPeriod();
    error WrongState();
    error LaunchesPaused();
    error SymbolTaken();
    error SeedTooLow();
    error Cooldown(uint64 readyAt);

    // Guard and validation errors
    error Unauthorized();
    error AlreadyInitialized();
    error ZeroAddress();
    error ZeroAmount();
    error InvalidParameter();
    error InvalidName();
    error InvalidSymbol();
    error ReservedSymbol();
    error NotExpired();
    error BuybackIntervalNotElapsed();
    error BuybackEscrowTooSmall();
    error PriceImpactTooHigh();
    error PokeCooldown();
    error NothingToClaim();
    error InvalidStep();
    error InvalidEpoch();
    error SweepNotReady();
}
