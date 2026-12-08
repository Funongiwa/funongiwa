import { PARAMS } from '@funongiwa/config';
import { ceilDiv } from './curve.js';

const BPS_DENOM = BigInt(PARAMS.BPS_DENOM);

export interface PoolBuyQuote {
  tokensOut: bigint;
  feeEth: bigint;
  netEth: bigint;
}

export interface PoolSellQuote {
  grossEth: bigint;
  netEth: bigint;
  feeEth: bigint;
}

export function poolSpotPriceWei(ethReserve: bigint, tokenReserve: bigint): bigint {
  if (tokenReserve <= 0n) return 0n;
  return (ethReserve * PARAMS.WAD) / tokenReserve;
}

export function quotePoolBuy(
  ethReserve: bigint,
  tokenReserve: bigint,
  ethIn: bigint,
): PoolBuyQuote {
  if (ethIn <= 0n || ethReserve <= 0n || tokenReserve <= 0n) {
    return { tokensOut: 0n, feeEth: 0n, netEth: 0n };
  }
  const feeEth = ceilDiv(ethIn * BigInt(PARAMS.FEE_BPS), BPS_DENOM);
  const netEth = ethIn > feeEth ? ethIn - feeEth : 0n;
  const tokensOut = (tokenReserve * netEth) / (ethReserve + netEth);
  return { tokensOut, feeEth, netEth };
}

export function quotePoolSell(
  ethReserve: bigint,
  tokenReserve: bigint,
  tokensIn: bigint,
): PoolSellQuote {
  if (tokensIn <= 0n || ethReserve <= 0n || tokenReserve <= 0n) {
    return { grossEth: 0n, netEth: 0n, feeEth: 0n };
  }
  const grossEth = (ethReserve * tokensIn) / (tokenReserve + tokensIn);
  const feeEth = ceilDiv(grossEth * BigInt(PARAMS.FEE_BPS), BPS_DENOM);
  const netEth = grossEth > feeEth ? grossEth - feeEth : 0n;
  return { grossEth, netEth, feeEth };
}

export function poolPriceImpactBps(
  ethReserve: bigint,
  tokenReserve: bigint,
  isBuy: boolean,
  amountIn: bigint,
): number {
  if (ethReserve <= 0n || tokenReserve <= 0n || amountIn <= 0n) return 0;
  const spotBefore = poolSpotPriceWei(ethReserve, tokenReserve);
  if (spotBefore === 0n) return 0;

  if (isBuy) {
    const q = quotePoolBuy(ethReserve, tokenReserve, amountIn);
    if (q.tokensOut === 0n) return 0;
    const spotAfter = poolSpotPriceWei(ethReserve + q.netEth, tokenReserve - q.tokensOut);
    if (spotAfter <= spotBefore) return 0;
    return Number(((spotAfter - spotBefore) * BPS_DENOM) / spotBefore);
  } else {
    const q = quotePoolSell(ethReserve, tokenReserve, amountIn);
    if (q.grossEth === 0n) return 0;
    const spotAfter = poolSpotPriceWei(ethReserve - q.grossEth, tokenReserve + amountIn);
    if (spotBefore <= spotAfter) return 0;
    return Number(((spotBefore - spotAfter) * BPS_DENOM) / spotBefore);
  }
}
