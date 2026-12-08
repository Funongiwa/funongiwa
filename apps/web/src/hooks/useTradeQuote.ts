'use client';

import { useMemo } from 'react';
import { parseUnits } from 'viem';
import { useAccount, useReadContracts } from 'wagmi';
import { PARAMS } from '@funongiwa/config';
import { bondingCurveAbi, floorVaultAbi, poolAbi } from '@funongiwa/sdk/abi';
import {
  curveFeeBps,
  poolPriceImpactBps,
  quoteCurveBuy,
  quoteCurveSell,
  quoteFloorRedeem,
  quotePoolBuy,
  quotePoolSell,
} from '@funongiwa/sdk/math';
import type { TokenDetail } from '@funongiwa/sdk/types';
import { formatEth, formatTokenCompact, type SellVenue, type TradeSide } from '@funongiwa/ui';

export function useTradeQuote(
  token: TokenDetail,
  side: TradeSide,
  sellVenue: SellVenue,
  amountStr: string,
) {
  const parsedAmount = useMemo(() => {
    try {
      if (!amountStr || Number(amountStr) <= 0) return 0n;
      return parseUnits(amountStr, 18);
    } catch {
      return 0n;
    }
  }, [amountStr]);

  const { isConnected } = useAccount();
  const isGraduated = token.phase === 'graduated';

  const { data: onChain } = useReadContracts({
    contracts:
      parsedAmount > 0n && isConnected
        ? isGraduated
          ? [
              {
                address: token.contracts.pool as `0x${string}`,
                abi: poolAbi,
                functionName: side === 'buy' ? 'quoteBuy' : 'quoteSell',
                args: [parsedAmount],
              },
              {
                address: token.contracts.vault as `0x${string}`,
                abi: floorVaultAbi,
                functionName: 'quoteRedeem',
                args: [parsedAmount],
              },
              {
                address: token.contracts.vault as `0x${string}`,
                abi: floorVaultAbi,
                functionName: 'capLeft',
              },
            ]
          : [
              {
                address: token.contracts.curve as `0x${string}`,
                abi: bondingCurveAbi,
                functionName: side === 'buy' ? 'quoteBuy' : 'quoteSell',
                args: [parsedAmount],
              },
            ]
        : [],
    query: {
      enabled: parsedAmount > 0n && isConnected,
      staleTime: 2000,
      retry: false,
    },
  });

  return useMemo(() => {
    if (parsedAmount === 0n) {
      return {
        parsedAmount,
        expectedOutRaw: 0n,
        expectedOutFormatted: '0',
        marketQuoteEth: '0',
        floorQuoteEth: '0',
        floorCapLeftEth: formatEth(token.floor.dailyCapLeftWei),
        priceImpactBps: 0,
        feeSummary: '1%',
      };
    }

    if (!isGraduated) {
      const ethRes = BigInt(token.ethReserve);
      const sold = BigInt(token.tokensSold);
      if (side === 'buy') {
        const elapsed = Math.max(0, Math.floor(Date.now() / 1000) - token.createdAt);
        const activeFeeBps = curveFeeBps(elapsed);
        const chainOut =
          onChain?.[0]?.status === 'success'
            ? (onChain[0].result as readonly [bigint, bigint, bigint, boolean])[0]
            : null;
        const sim = quoteCurveBuy(ethRes, sold, parsedAmount, elapsed);
        const out = chainOut ?? sim.tokensOut;
        return {
          parsedAmount,
          expectedOutRaw: out,
          expectedOutFormatted: formatTokenCompact(out),
          marketQuoteEth: '0',
          floorQuoteEth: '0',
          floorCapLeftEth: '0',
          priceImpactBps: Number((parsedAmount * 10000n) / (PARAMS.X0 + ethRes + parsedAmount)),
          feeSummary:
            activeFeeBps > PARAMS.FEE_BPS ? `${(activeFeeBps / 100).toFixed(1)}% early` : '1% base',
        };
      } else {
        const chainOut =
          onChain?.[0]?.status === 'success'
            ? (onChain[0].result as readonly [bigint, bigint])[0]
            : null;
        const sim = quoteCurveSell(ethRes, sold, parsedAmount);
        const out = chainOut ?? sim.netEth;
        return {
          parsedAmount,
          expectedOutRaw: out,
          expectedOutFormatted: formatEth(out),
          marketQuoteEth: formatEth(out),
          floorQuoteEth: '0',
          floorCapLeftEth: '0',
          priceImpactBps: Number((parsedAmount * 10000n) / (PARAMS.Y0 - sold + parsedAmount)),
          feeSummary: '1%',
        };
      }
    }

    const poolEth = BigInt(token.poolEth);
    const poolTok = BigInt(token.poolToken);
    const vaultEth = BigInt(token.vaultEth);
    const circ = BigInt(token.circulatingSupply);

    if (side === 'buy') {
      const chainOut =
        onChain?.[0]?.status === 'success'
          ? (onChain[0].result as readonly [bigint, bigint])[0]
          : null;
      const sim = quotePoolBuy(poolEth, poolTok, parsedAmount);
      const out = chainOut ?? sim.tokensOut;
      return {
        parsedAmount,
        expectedOutRaw: out,
        expectedOutFormatted: formatTokenCompact(out),
        marketQuoteEth: '0',
        floorQuoteEth: '0',
        floorCapLeftEth: formatEth(token.floor.dailyCapLeftWei),
        priceImpactBps: poolPriceImpactBps(poolEth, poolTok, true, parsedAmount),
        feeSummary: '1%',
      };
    }

    const marketChain =
      onChain?.[0]?.status === 'success'
        ? (onChain[0].result as readonly [bigint, bigint])[0]
        : null;
    const floorChain =
      onChain?.[1]?.status === 'success'
        ? (onChain[1].result as readonly [bigint, bigint])[0]
        : null;
    const capChain = onChain?.[2]?.status === 'success' ? (onChain[2].result as bigint) : null;

    const marketOut = marketChain ?? quotePoolSell(poolEth, poolTok, parsedAmount).netEth;
    const floorOut = floorChain ?? quoteFloorRedeem(vaultEth, circ, parsedAmount).ethOut;
    const activeOut = sellVenue === 'floor' ? floorOut : marketOut;

    return {
      parsedAmount,
      expectedOutRaw: activeOut,
      expectedOutFormatted: formatEth(activeOut),
      marketQuoteEth: formatEth(marketOut),
      floorQuoteEth: formatEth(floorOut),
      floorCapLeftEth: formatEth(capChain ?? BigInt(token.floor.dailyCapLeftWei)),
      priceImpactBps:
        sellVenue === 'floor' ? 0 : poolPriceImpactBps(poolEth, poolTok, false, parsedAmount),
      feeSummary: sellVenue === 'floor' ? '2% stays in vault' : '1%',
    };
  }, [parsedAmount, isGraduated, side, sellVenue, onChain, token]);
}
