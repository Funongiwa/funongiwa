import { describe, expect, it } from 'vitest';
import { decodeContractError, mapContractErrorName } from '../src/errors.js';

describe('@funongiwa/sdk error map', () => {
  it('maps every spec custom error to its i18n key', () => {
    expect(mapContractErrorName('WalletCapExceeded')).toBe('error.WalletCapExceeded');
    expect(mapContractErrorName('OneBuyPerBlock')).toBe('error.OneBuyPerBlock');
    expect(mapContractErrorName('SlippageExceeded')).toBe('error.SlippageExceeded');
    expect(mapContractErrorName('DailyCapReached')).toBe('error.DailyCapReached');
    expect(mapContractErrorName('HoldPeriod')).toBe('error.HoldPeriod');
    expect(mapContractErrorName('WrongState')).toBe('error.WrongState');
    expect(mapContractErrorName('LaunchesPaused')).toBe('error.LaunchesPaused');
    expect(mapContractErrorName('SymbolTaken')).toBe('error.SymbolTaken');
    expect(mapContractErrorName('SeedTooLow')).toBe('error.SeedTooLow');
    expect(mapContractErrorName('Cooldown')).toBe('error.Cooldown');
    expect(mapContractErrorName('UnknownError')).toBe('error.generic');
  });

  it('decodes object errors safely with fallback', () => {
    expect(decodeContractError({ errorName: 'SlippageExceeded' })).toEqual({
      errorName: 'SlippageExceeded',
      i18nKey: 'error.SlippageExceeded',
    });
    expect(decodeContractError(new Error('boom'))).toEqual({
      errorName: null,
      i18nKey: 'error.generic',
    });
  });
});
