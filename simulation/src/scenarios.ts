import { PARAMS } from '@funongiwa/config';
import {
  floorPriceWei,
  poolSpotPriceWei,
  quoteCurveBuy,
  quoteFloorRedeem,
  quotePoolBuy,
  quotePoolSell,
} from '@funongiwa/sdk/math';

export interface ScenarioResult {
  name: 'pump' | 'bleed' | 'panic';
  graduated: boolean;
  finalPoolPriceWei: bigint;
  finalFloorPriceWei: bigint;
  floorRatioBps: number;
  vaultEthWei: bigint;
  poolEthWei: bigint;
  circulatingTokens: bigint;
  totalBurnedTokens: bigint;
}

function graduateState(seedWei: bigint) {
  let ethReserve = 0n;
  let tokensSold = 0n;
  let vaultEth = seedWei;
  const buyStep = PARAMS.GRAD_RAISE / 15n; // ~6.67% of GRAD_RAISE per wallet after early window

  while (tokensSold < PARAMS.CURVE_TOKENS) {
    const q = quoteCurveBuy(ethReserve, tokensSold, buyStep, PARAMS.EARLY_DURATION + 1);
    ethReserve += q.netEthUsed;
    tokensSold += q.tokensOut;
    // Floor gets 15% + 15% unearned creator = 30% of baseFee during first 30 days
    vaultEth += (q.baseFeeEth * 3000n) / 10000n + q.excessFeeEth;
    if (q.completes) break;
  }

  const poolEth = (ethReserve * BigInt(PARAMS.POOL_SHARE_BPS)) / 10000n;
  vaultEth += ethReserve - poolEth;

  return {
    poolEth,
    poolToken: PARAMS.POOL_TOKENS,
    vaultEth,
    circulating: PARAMS.CURVE_TOKENS,
    burned: 0n,
  };
}

export function simulatePump(seedWei: bigint = PARAMS.MIN_SEED): ScenarioResult {
  const s = graduateState(seedWei);
  // 25 buys post-graduation scaled to GRAD_RAISE
  const poolBuyStep = PARAMS.GRAD_RAISE / 12n;
  for (let i = 0; i < 25; i++) {
    const q = quotePoolBuy(s.poolEth, s.poolToken, poolBuyStep);
    s.poolEth += q.netEth;
    s.poolToken -= q.tokensOut;
    s.circulating += q.tokensOut;
    s.vaultEth += (q.feeEth * 3000n) / 10000n;
  }
  const poolPrice = poolSpotPriceWei(s.poolEth, s.poolToken);
  const floor = floorPriceWei(s.vaultEth, s.circulating);
  return {
    name: 'pump',
    graduated: true,
    finalPoolPriceWei: poolPrice,
    finalFloorPriceWei: floor,
    floorRatioBps: poolPrice > 0n ? Number((floor * 10000n) / poolPrice) : 0,
    vaultEthWei: s.vaultEth,
    poolEthWei: s.poolEth,
    circulatingTokens: s.circulating,
    totalBurnedTokens: s.burned,
  };
}

export function simulateBleed(seedWei: bigint = PARAMS.MIN_SEED): ScenarioResult {
  const s = graduateState(seedWei);
  // 40 gradual sells of 1% of circulating supply into the pool
  for (let i = 0; i < 40; i++) {
    const sellAmt = s.circulating / 100n;
    const q = quotePoolSell(s.poolEth, s.poolToken, sellAmt);
    s.poolEth -= q.grossEth;
    s.poolToken += sellAmt;
    s.circulating -= sellAmt;
    s.vaultEth += (q.feeEth * 3000n) / 10000n;
  }
  const poolPrice = poolSpotPriceWei(s.poolEth, s.poolToken);
  const floor = floorPriceWei(s.vaultEth, s.circulating);
  return {
    name: 'bleed',
    graduated: true,
    finalPoolPriceWei: poolPrice,
    finalFloorPriceWei: floor,
    floorRatioBps: poolPrice > 0n ? Number((floor * 10000n) / poolPrice) : 0,
    vaultEthWei: s.vaultEth,
    poolEthWei: s.poolEth,
    circulatingTokens: s.circulating,
    totalBurnedTokens: s.burned,
  };
}

export function simulatePanic(seedWei: bigint = PARAMS.MIN_SEED): ScenarioResult {
  const s = graduateState(seedWei);
  // Heavy selloff into pool followed by 10 days of max daily floor redemptions
  const panicSell = s.circulating / 2n;
  const sellQ = quotePoolSell(s.poolEth, s.poolToken, panicSell);
  s.poolEth -= sellQ.grossEth;
  s.poolToken += panicSell;
  s.circulating -= panicSell;
  s.vaultEth += (sellQ.feeEth * 3000n) / 10000n;

  for (let day = 0; day < 10; day++) {
    // Redeem up to ~9.5% of circulating tokens per day (stays under 10% vault cap)
    const redeemAmt = (s.circulating * 95n) / 1000n;
    const q = quoteFloorRedeem(s.vaultEth, s.circulating, redeemAmt);
    if (q.ethOut === 0n) break;
    s.vaultEth -= q.ethOut;
    s.circulating -= redeemAmt;
    s.burned += redeemAmt;
  }
  const poolPrice = poolSpotPriceWei(s.poolEth, s.poolToken);
  const floor = floorPriceWei(s.vaultEth, s.circulating);
  return {
    name: 'panic',
    graduated: true,
    finalPoolPriceWei: poolPrice,
    finalFloorPriceWei: floor,
    floorRatioBps: poolPrice > 0n ? Number((floor * 10000n) / poolPrice) : 0,
    vaultEthWei: s.vaultEth,
    poolEthWei: s.poolEth,
    circulatingTokens: s.circulating,
    totalBurnedTokens: s.burned,
  };
}
