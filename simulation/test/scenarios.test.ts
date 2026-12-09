import { describe, expect, it } from 'vitest';
import { PARAMS } from '@funongiwa/config';
import { floorPriceWei } from '@funongiwa/sdk/math';
import { simulateBleed, simulatePanic, simulatePump } from '../src/scenarios.js';

const gradPoolEth = (PARAMS.GRAD_RAISE * BigInt(PARAMS.POOL_SHARE_BPS)) / BigInt(PARAMS.BPS_DENOM);
const gradVaultEth =
  PARAMS.MIN_SEED + (PARAMS.GRAD_RAISE * BigInt(PARAMS.VAULT_SHARE_BPS)) / BigInt(PARAMS.BPS_DENOM);
const gradFloorPrice = floorPriceWei(gradVaultEth, PARAMS.CURVE_TOKENS);

describe('FunOnGiwa economic scenario simulations', () => {
  it('pump increases pool price and vault depth', () => {
    const res = simulatePump(PARAMS.MIN_SEED);
    expect(res.graduated).toBe(true);
    expect(res.poolEthWei).toBeGreaterThan(gradPoolEth);
    expect(res.vaultEthWei).toBeGreaterThan(gradVaultEth);
  });

  it('bleed keeps floor reserve intact and lifts floor ratio as price falls', () => {
    const res = simulateBleed(PARAMS.MIN_SEED);
    expect(res.vaultEthWei).toBeGreaterThan(gradVaultEth);
    expect(res.floorRatioBps).toBeGreaterThan(2000);
  });

  it('panic redemptions burn supply and preserve monotonic floor per token', () => {
    const res = simulatePanic(PARAMS.MIN_SEED);
    expect(res.totalBurnedTokens).toBeGreaterThan(0n);
    expect(res.finalFloorPriceWei).toBeGreaterThan(gradFloorPrice);
    expect(res.vaultEthWei).toBeGreaterThan(0n);
  });
});
