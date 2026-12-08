import { describe, expect, it } from 'vitest';
import { PARAMS } from '@funongiwa/config';
import { simulateBleed, simulatePanic, simulatePump } from '../src/scenarios.js';

describe('FunOnGiwa economic scenario simulations', () => {
  it('pump increases pool price and vault depth', () => {
    const res = simulatePump(PARAMS.MIN_SEED);
    expect(res.graduated).toBe(true);
    expect(res.poolEthWei).toBeGreaterThan(3_600_000_000_000_000_000n);
    expect(res.vaultEthWei).toBeGreaterThan(2_500_000_000_000_000_000n);
  });

  it('bleed keeps floor reserve intact and lifts floor ratio as price falls', () => {
    const res = simulateBleed(PARAMS.MIN_SEED);
    expect(res.vaultEthWei).toBeGreaterThan(2_500_000_000_000_000_000n);
    expect(res.floorRatioBps).toBeGreaterThan(2000);
  });

  it('panic redemptions burn supply and preserve monotonic floor per token', () => {
    const res = simulatePanic(PARAMS.MIN_SEED);
    expect(res.totalBurnedTokens).toBeGreaterThan(0n);
    expect(res.finalFloorPriceWei).toBeGreaterThan(3_125_000_000n);
    expect(res.vaultEthWei).toBeGreaterThan(0n);
  });
});
