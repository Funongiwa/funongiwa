import { PARAMS } from '@funongiwa/config';

const BPS_DENOM = BigInt(PARAMS.BPS_DENOM);

export function ceilDiv(a: bigint, b: bigint): bigint {
  if (b <= 0n) throw new RangeError('ceilDiv: divisor must be positive');
  if (a === 0n) return 0n;
  return (a + b - 1n) / b;
}

export function curveFeeBps(elapsedSeconds: number): number {
  if (elapsedSeconds < 0) {
    return PARAMS.EARLY_FEE_START_BPS;
  }
  if (elapsedSeconds >= PARAMS.EARLY_DURATION) {
    return PARAMS.FEE_BPS;
  }
  const remaining = PARAMS.EARLY_DURATION - elapsedSeconds;
  const decay = Math.floor(
    ((PARAMS.EARLY_FEE_START_BPS - PARAMS.FEE_BPS) * remaining) / PARAMS.EARLY_DURATION,
  );
  return PARAMS.FEE_BPS + decay;
}

export function curveWalletCap(elapsedSeconds: number): bigint {
  const capBps =
    elapsedSeconds < PARAMS.EARLY_CAP_WINDOW
      ? BigInt(PARAMS.WALLET_CAP_EARLY_BPS)
      : BigInt(PARAMS.WALLET_CAP_BPS);
  return (PARAMS.REF_SUPPLY * capBps) / BPS_DENOM;
}

export function curveSpotPriceWei(ethReserve: bigint, tokensSold: bigint): bigint {
  const x = PARAMS.X0 + ethReserve;
  const y = PARAMS.Y0 - tokensSold;
  return (x * PARAMS.WAD) / y;
}

export interface CurveBuyQuote {
  tokensOut: bigint;
  feeEth: bigint;
  baseFeeEth: bigint;
  excessFeeEth: bigint;
  grossUsed: bigint;
  netEthUsed: bigint;
  refundEth: bigint;
  completes: boolean;
}

export function quoteCurveBuy(
  ethReserve: bigint,
  tokensSold: bigint,
  grossEth: bigint,
  elapsedSeconds: number,
): CurveBuyQuote {
  if (grossEth <= 0n || tokensSold >= PARAMS.CURVE_TOKENS) {
    return {
      tokensOut: 0n,
      feeEth: 0n,
      baseFeeEth: 0n,
      excessFeeEth: 0n,
      grossUsed: 0n,
      netEthUsed: 0n,
      refundEth: grossEth,
      completes: tokensSold >= PARAMS.CURVE_TOKENS,
    };
  }

  const feeBps = BigInt(curveFeeBps(elapsedSeconds));
  const grossFee = ceilDiv(grossEth * feeBps, BPS_DENOM);
  const net = grossEth - grossFee;

  const x = PARAMS.X0 + ethReserve;
  const y = PARAMS.Y0 - tokensSold;

  const newY = ceilDiv(PARAMS.K, x + net);
  const rawTokensOut = y > newY ? y - newY : 0n;

  if (tokensSold + rawTokensOut >= PARAMS.CURVE_TOKENS) {
    const tokensOut = PARAMS.CURVE_TOKENS - tokensSold;
    const targetEthReserve = ceilDiv(PARAMS.K, PARAMS.Y0 - PARAMS.CURVE_TOKENS) - PARAMS.X0;
    const netNeeded = targetEthReserve > ethReserve ? targetEthReserve - ethReserve : 0n;
    let grossUsed = ceilDiv(netNeeded * BPS_DENOM, BPS_DENOM - feeBps);
    if (grossUsed > grossEth) {
      grossUsed = grossEth;
    }
    const feeEth = grossUsed > netNeeded ? grossUsed - netNeeded : 0n;
    const rawBaseFee = ceilDiv(grossUsed * BigInt(PARAMS.FEE_BPS), BPS_DENOM);
    const baseFeeEth = rawBaseFee > feeEth ? feeEth : rawBaseFee;
    const excessFeeEth = feeEth - baseFeeEth;
    const refundEth = grossEth - grossUsed;
    return {
      tokensOut,
      feeEth,
      baseFeeEth,
      excessFeeEth,
      grossUsed,
      netEthUsed: netNeeded,
      refundEth,
      completes: true,
    };
  }

  const baseFeeEth = ceilDiv(grossEth * BigInt(PARAMS.FEE_BPS), BPS_DENOM);
  const excessFeeEth = grossFee > baseFeeEth ? grossFee - baseFeeEth : 0n;

  return {
    tokensOut: rawTokensOut,
    feeEth: grossFee,
    baseFeeEth,
    excessFeeEth,
    grossUsed: grossEth,
    netEthUsed: net,
    refundEth: 0n,
    completes: false,
  };
}

export interface CurveSellQuote {
  grossEth: bigint;
  netEth: bigint;
  feeEth: bigint;
}

export function quoteCurveSell(
  ethReserve: bigint,
  tokensSold: bigint,
  tokensIn: bigint,
): CurveSellQuote {
  if (tokensIn <= 0n || ethReserve <= 0n || tokensSold <= 0n) {
    return { grossEth: 0n, netEth: 0n, feeEth: 0n };
  }
  const effectiveIn = tokensIn > tokensSold ? tokensSold : tokensIn;
  const x = PARAMS.X0 + ethReserve;
  const y = PARAMS.Y0 - tokensSold;
  const newX = ceilDiv(PARAMS.K, y + effectiveIn);
  const grossEth = x > newX ? x - newX : 0n;
  const clampedGross = grossEth > ethReserve ? ethReserve : grossEth;
  const feeEth = ceilDiv(clampedGross * BigInt(PARAMS.FEE_BPS), BPS_DENOM);
  const netEth = clampedGross > feeEth ? clampedGross - feeEth : 0n;
  return { grossEth: clampedGross, netEth, feeEth };
}
