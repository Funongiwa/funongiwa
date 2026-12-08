import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PARAMS } from '@funongiwa/config';
import {
  ceilDiv,
  creatorShareBps,
  curveFeeBps,
  curveSpotPriceWei,
  estimatedGraduationFloorRatioBps,
  floorPriceWei,
  getSeedTier,
  poolPriceImpactBps,
  poolSpotPriceWei,
  quoteCurveBuy,
  quoteCurveSell,
  quoteFloorRedeem,
  quotePoolBuy,
  quotePoolSell,
} from '../src/math/index.js';

describe('Section 2 canonical test vectors', () => {
  it('matches start price X0 / Y0 ≈ 2.3276e-9 ETH per token', () => {
    const startPrice = curveSpotPriceWei(0n, 0n);
    // 2.7e18 * 1e18 / 1.16e27 = 2_327_586_206n wei per token (2.3276e-9 ETH)
    expect(startPrice).toBe(2_327_586_206n);
  });

  it('matches graduation price (X0 + R) / (Y0 - S) ≈ 2.4167e-8 ETH per token', () => {
    const gradPrice = curveSpotPriceWei(PARAMS.GRAD_RAISE, PARAMS.CURVE_TOKENS);
    // 8.7e18 * 1e18 / 3.6e26 = 24_166_666_666n wei per token (2.4167e-8 ETH)
    expect(gradPrice).toBe(24_166_666_666n);
  });

  it('matches net buy of 0.1 ETH at tokensSold = 0', () => {
    const netDx = 100_000_000_000_000_000n; // 0.1 ETH
    const expectedTokens = PARAMS.Y0 - ceilDiv(PARAMS.K, PARAMS.X0 + netDx);
    // ~41,428,571 tokens
    expect(expectedTokens).toBe(41_428_571_428_571_428_571_428_571n);

    // After early fee period (elapsed = 300s, fee = 1% = 100 bps):
    // Find grossEth that yields netDx = 0.1 ETH
    const grossEth = ceilDiv(netDx * 10000n, 9900n);
    const quote = quoteCurveBuy(0n, 0n, grossEth, PARAMS.EARLY_DURATION);
    expect(quote.netEthUsed).toBe(netDx);
    expect(quote.tokensOut).toBe(expectedTokens);
    expect(quote.completes).toBe(false);
    expect(quote.excessFeeEth).toBe(0n);
  });

  it('matches buying to completion: ethReserve = ceilDiv(K, Y0 - S) - X0 == 6e18', () => {
    const requiredNet = ceilDiv(PARAMS.K, PARAMS.Y0 - PARAMS.CURVE_TOKENS) - PARAMS.X0;
    expect(requiredNet).toBe(PARAMS.GRAD_RAISE);

    // Send 10 ETH after early fee window -> clamps to exact completion and refunds excess
    const tenEth = 10_000_000_000_000_000_000n;
    const quote = quoteCurveBuy(0n, 0n, tenEth, PARAMS.EARLY_DURATION);
    expect(quote.completes).toBe(true);
    expect(quote.tokensOut).toBe(PARAMS.CURVE_TOKENS);
    expect(quote.netEthUsed).toBe(PARAMS.GRAD_RAISE);
    expect(quote.netEthUsed + quote.feeEth + quote.refundEth).toBe(tenEth);
    expect(quote.baseFeeEth + quote.excessFeeEth).toBe(quote.feeEth);
  });

  it('matches pool seed price 2.4e-8 within 1% of curve end price', () => {
    const poolEth = (PARAMS.GRAD_RAISE * BigInt(PARAMS.POOL_SHARE_BPS)) / 10000n;
    expect(poolEth).toBe(3_600_000_000_000_000_000n); // 3.6e18
    const poolPrice = poolSpotPriceWei(poolEth, PARAMS.POOL_TOKENS);
    expect(poolPrice).toBe(24_000_000_000n); // 2.4e-8 ETH per token
    const curveEndPrice = curveSpotPriceWei(PARAMS.GRAD_RAISE, PARAMS.CURVE_TOKENS);
    const diffBps = ((curveEndPrice - poolPrice) * 10000n) / curveEndPrice;
    expect(diffBps).toBeLessThan(100n); // within 1%
  });

  it('matches floor at graduation with 0.1 ETH seed: F = 3.125e-9 (~13% of 2.4e-8)', () => {
    const vaultEth =
      PARAMS.MIN_SEED + (PARAMS.GRAD_RAISE * BigInt(PARAMS.VAULT_SHARE_BPS)) / 10000n;
    expect(vaultEth).toBe(2_500_000_000_000_000_000n); // 2.5e18
    const floor = floorPriceWei(vaultEth, PARAMS.CURVE_TOKENS);
    expect(floor).toBe(3_125_000_000n); // 3.125e-9 ETH per token

    const ratioBps = estimatedGraduationFloorRatioBps(PARAMS.MIN_SEED);
    expect(ratioBps).toBe(1302); // 13.02%
  });
});

describe('Early fee, curve sell, pool math, floor redeem, creator share', () => {
  it('decays early fee linearly from 1000 bps to 100 bps over 300s', () => {
    expect(curveFeeBps(0)).toBe(1000);
    expect(curveFeeBps(150)).toBe(550);
    expect(curveFeeBps(300)).toBe(100);
    expect(curveFeeBps(999)).toBe(100);
  });

  it('rounds curve buy -> sell in protocol favour (no round-trip profit)', () => {
    const buy = quoteCurveBuy(0n, 0n, 1_000_000_000_000_000_000n, PARAMS.EARLY_DURATION);
    const sell = quoteCurveSell(buy.netEthUsed, buy.tokensOut, buy.tokensOut);
    expect(sell.grossEth).toBeLessThanOrEqual(buy.netEthUsed);
    expect(sell.netEth).toBeLessThan(buy.grossUsed);
  });

  it('computes pool buy, sell, and price impact accurately', () => {
    const ethR = 3_600_000_000_000_000_000n;
    const tokR = PARAMS.POOL_TOKENS;
    const buy = quotePoolBuy(ethR, tokR, 100_000_000_000_000_000n);
    expect(buy.feeEth).toBe(1_000_000_000_000_000n);
    expect(buy.tokensOut).toBeGreaterThan(0n);

    const sell = quotePoolSell(ethR + buy.netEth, tokR - buy.tokensOut, buy.tokensOut);
    expect(sell.netEth).toBeLessThan(100_000_000_000_000_000n);

    const impactBps = poolPriceImpactBps(ethR, tokR, true, 36_000_000_000_000_000n);
    expect(impactBps).toBeGreaterThan(0);
    expect(impactBps).toBeLessThan(250);
  });

  it('enforces FLOOR_MIN_DENOM and 2% redeem fee staying in vault', () => {
    const vaultEth = 2_500_000_000_000_000_000n;
    // Circulating below FLOOR_MIN_DENOM clamps denominator to FLOOR_MIN_DENOM (5e25)
    const smallCircFloor = floorPriceWei(vaultEth, 1_000_000_000_000_000_000_000n);
    const minDenomFloor = floorPriceWei(vaultEth, PARAMS.FLOOR_MIN_DENOM);
    expect(smallCircFloor).toBe(minDenomFloor);

    const q = quoteFloorRedeem(vaultEth, PARAMS.CURVE_TOKENS, 80_000_000_000_000_000_000_000_000n);
    // 10% of 8e26 -> gross 0.25 ETH, 2% fee = 0.005 ETH, net = 0.245 ETH
    expect(q.grossEth).toBe(250_000_000_000_000_000n);
    expect(q.feeEth).toBe(5_000_000_000_000_000n);
    expect(q.ethOut).toBe(245_000_000_000_000_000n);
  });

  it('computes creator fee share and seed tiers per Section 2', () => {
    expect(creatorShareBps(0, 0)).toBe(1500);
    expect(creatorShareBps(29 * 86400, 10000)).toBe(1500);
    expect(creatorShareBps(30 * 86400, 0)).toBe(500);
    expect(creatorShareBps(30 * 86400, 5000)).toBe(1500);
    expect(creatorShareBps(30 * 86400, 10000)).toBe(3000);

    expect(getSeedTier(PARAMS.MIN_SEED)).toBe('starter');
    expect(getSeedTier(PARAMS.SEED_TIER_STANDARD)).toBe('standard');
    expect(getSeedTier(PARAMS.SEED_TIER_DEEP)).toBe('deep');
  });

  it('matches Solidity-generated packages/sdk/fixtures/vectors.json bit for bit', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const fixturePath = resolve(here, '../fixtures/vectors.json');
    const v = JSON.parse(readFileSync(fixturePath, 'utf8')) as Record<string, string>;

    expect(curveSpotPriceWei(0n, 0n)).toBe(BigInt(v['startPriceWei']!));
    expect(curveSpotPriceWei(PARAMS.GRAD_RAISE, PARAMS.CURVE_TOKENS)).toBe(
      BigInt(v['gradPriceWei']!),
    );
    expect(PARAMS.Y0 - ceilDiv(PARAMS.K, PARAMS.X0 + 100_000_000_000_000_000n)).toBe(
      BigInt(v['netBuy01Tokens']!),
    );
    expect(ceilDiv(PARAMS.K, PARAMS.Y0 - PARAMS.CURVE_TOKENS) - PARAMS.X0).toBe(
      BigInt(v['requiredRaiseWei']!),
    );

    const poolEth = BigInt(v['poolSeedEthWei']!);
    expect(poolSpotPriceWei(poolEth, PARAMS.POOL_TOKENS)).toBe(BigInt(v['poolSeedPriceWei']!));
    const gradVaultEth = BigInt(v['gradVaultEthWei']!);
    expect(floorPriceWei(gradVaultEth, PARAMS.CURVE_TOKENS)).toBe(BigInt(v['gradFloorPriceWei']!));

    const buyEarly = quoteCurveBuy(0n, 0n, 250_000_000_000_000_000n, 60);
    expect(buyEarly.tokensOut).toBe(BigInt(v['buyEarlyTokensOut']!));
    expect(buyEarly.feeEth).toBe(BigInt(v['buyEarlyFeeEth']!));
    expect(buyEarly.baseFeeEth).toBe(BigInt(v['buyEarlyBaseFeeEth']!));
    expect(buyEarly.excessFeeEth).toBe(BigInt(v['buyEarlyExcessFeeEth']!));
    expect(buyEarly.netEthUsed).toBe(BigInt(v['buyEarlyNetEthUsed']!));

    const buyPostEarly = quoteCurveBuy(
      1_500_000_000_000_000_000n,
      300_000_000n * PARAMS.WAD,
      500_000_000_000_000_000n,
      600,
    );
    expect(buyPostEarly.tokensOut).toBe(BigInt(v['buyPostEarlyTokensOut']!));
    expect(buyPostEarly.feeEth).toBe(BigInt(v['buyPostEarlyFeeEth']!));
    expect(buyPostEarly.netEthUsed).toBe(BigInt(v['buyPostEarlyNetEthUsed']!));

    const buyCompleting = quoteCurveBuy(0n, 0n, 10_000_000_000_000_000_000n, PARAMS.EARLY_DURATION);
    expect(buyCompleting.tokensOut).toBe(BigInt(v['buyCompletingTokensOut']!));
    expect(buyCompleting.netEthUsed).toBe(BigInt(v['buyCompletingNetEthUsed']!));
    expect(buyCompleting.feeEth).toBe(BigInt(v['buyCompletingFeeEth']!));
    expect(buyCompleting.refundEth).toBe(BigInt(v['buyCompletingRefundEth']!));

    const sell = quoteCurveSell(
      buyPostEarly.netEthUsed + 1_500_000_000_000_000_000n,
      300_000_000n * PARAMS.WAD + buyPostEarly.tokensOut,
      50_000_000n * PARAMS.WAD,
    );
    expect(sell.grossEth).toBe(BigInt(v['curveSellGrossEth']!));
    expect(sell.netEth).toBe(BigInt(v['curveSellNetEth']!));
    expect(sell.feeEth).toBe(BigInt(v['curveSellFeeEth']!));

    const poolBuy = quotePoolBuy(poolEth, PARAMS.POOL_TOKENS, 400_000_000_000_000_000n);
    expect(poolBuy.tokensOut).toBe(BigInt(v['poolBuyTokensOut']!));
    expect(poolBuy.feeEth).toBe(BigInt(v['poolBuyFeeEth']!));
    expect(poolBuy.netEth).toBe(BigInt(v['poolBuyNetEth']!));

    const poolSell = quotePoolSell(
      poolEth + poolBuy.netEth,
      PARAMS.POOL_TOKENS - poolBuy.tokensOut,
      poolBuy.tokensOut,
    );
    expect(poolSell.grossEth).toBe(BigInt(v['poolSellGrossEth']!));
    expect(poolSell.netEth).toBe(BigInt(v['poolSellNetEth']!));
    expect(poolSell.feeEth).toBe(BigInt(v['poolSellFeeEth']!));

    const redeem = quoteFloorRedeem(gradVaultEth, PARAMS.CURVE_TOKENS, 80_000_000n * PARAMS.WAD);
    expect(redeem.ethOut).toBe(BigInt(v['redeemEthOut']!));
    expect(redeem.feeEth).toBe(BigInt(v['redeemFeeEth']!));
    expect(floorPriceWei(gradVaultEth, 1_000_000n * PARAMS.WAD)).toBe(
      BigInt(v['smallCircFloorPriceWei']!),
    );

    expect(creatorShareBps(10 * 86400, 9000)).toBe(Number(v['creatorShareDay10']));
    expect(creatorShareBps(40 * 86400, 1000)).toBe(Number(v['creatorShareDay40Low']));
    expect(creatorShareBps(40 * 86400, 6000)).toBe(Number(v['creatorShareDay40Mid']));
    expect(creatorShareBps(40 * 86400, 10000)).toBe(Number(v['creatorShareDay40Max']));
  });
});
