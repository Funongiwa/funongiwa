import {
  BaseError,
  ContractFunctionRevertedError,
  decodeErrorResult,
  type Abi,
  type Hex,
} from 'viem';

export type ErrorI18nKey =
  | 'error.WalletCapExceeded'
  | 'error.OneBuyPerBlock'
  | 'error.SlippageExceeded'
  | 'error.DailyCapReached'
  | 'error.HoldPeriod'
  | 'error.WrongState'
  | 'error.LaunchesPaused'
  | 'error.SymbolTaken'
  | 'error.SeedTooLow'
  | 'error.Cooldown'
  | 'error.generic';

export const CONTRACT_ERROR_TO_I18N: Readonly<Record<string, ErrorI18nKey>> = {
  WalletCapExceeded: 'error.WalletCapExceeded',
  OneBuyPerBlock: 'error.OneBuyPerBlock',
  SlippageExceeded: 'error.SlippageExceeded',
  DailyCapReached: 'error.DailyCapReached',
  HoldPeriod: 'error.HoldPeriod',
  WrongState: 'error.WrongState',
  LaunchesPaused: 'error.LaunchesPaused',
  SymbolTaken: 'error.SymbolTaken',
  SeedTooLow: 'error.SeedTooLow',
  Cooldown: 'error.Cooldown',
};

export interface DecodedContractError {
  errorName: string | null;
  i18nKey: ErrorI18nKey;
  args?: readonly unknown[];
}

export function mapContractErrorName(errorName: string | null | undefined): ErrorI18nKey {
  if (!errorName) return 'error.generic';
  return CONTRACT_ERROR_TO_I18N[errorName] ?? 'error.generic';
}

export function decodeContractError(err: unknown, abis: readonly Abi[] = []): DecodedContractError {
  if (err instanceof BaseError) {
    const revertError = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revertError instanceof ContractFunctionRevertedError) {
      const name = revertError.data?.errorName ?? null;
      if (name) {
        return {
          errorName: name,
          i18nKey: mapContractErrorName(name),
          args: revertError.data?.args,
        };
      }
      const rawData = revertError.raw;
      if (rawData && rawData !== '0x') {
        const decoded = tryDecodeRawData(rawData, abis);
        if (decoded) return decoded;
      }
    }
  }

  if (typeof err === 'object' && err !== null && 'errorName' in err) {
    const name = String((err as { errorName?: unknown }).errorName ?? '');
    if (name) {
      return { errorName: name, i18nKey: mapContractErrorName(name) };
    }
  }

  if (typeof err === 'object' && err !== null && 'data' in err) {
    const raw = (err as { data?: unknown }).data;
    if (typeof raw === 'string' && raw.startsWith('0x') && raw.length >= 10) {
      const decoded = tryDecodeRawData(raw as Hex, abis);
      if (decoded) return decoded;
    }
  }

  return { errorName: null, i18nKey: 'error.generic' };
}

function tryDecodeRawData(data: Hex, abis: readonly Abi[]): DecodedContractError | null {
  for (const abi of abis) {
    try {
      const decoded = decodeErrorResult({ abi, data });
      return {
        errorName: decoded.errorName,
        i18nKey: mapContractErrorName(decoded.errorName),
        args: decoded.args,
      };
    } catch {
      // try next ABI
    }
  }
  return null;
}
