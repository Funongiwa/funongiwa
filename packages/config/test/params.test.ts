import { describe, expect, it } from 'vitest';
import { PARAMS } from '../src/params.js';
import { getVerifiedChain, giwaSepolia, isVerifiedChainRpc, localAnvil } from '../src/chains.js';
import { getDeployment } from '../src/deployments.js';

describe('@funongiwa/config params', () => {
  it('enforces supply conservation', () => {
    expect(PARAMS.CURVE_TOKENS + PARAMS.POOL_TOKENS + PARAMS.CREATOR_MAX_ALLOC).toBe(
      PARAMS.REF_SUPPLY,
    );
  });

  it('enforces virtual curve invariant K = X0 * Y0 and GRAD_RAISE = 6 ETH', () => {
    expect(PARAMS.X0 * PARAMS.Y0).toBe(PARAMS.K);
    const yEnd = PARAMS.Y0 - PARAMS.CURVE_TOKENS;
    const xEnd = (PARAMS.K + yEnd - 1n) / yEnd;
    expect(xEnd - PARAMS.X0).toBe(PARAMS.GRAD_RAISE);
  });

  it('enforces fee split and graduation share sums equal 10000 bps', () => {
    expect(PARAMS.POOL_SHARE_BPS + PARAMS.VAULT_SHARE_BPS).toBe(PARAMS.BPS_DENOM);
    expect(
      PARAMS.FEE_SPLIT_CREATOR_MAX_BPS +
        PARAMS.FEE_SPLIT_HOLDERS_BPS +
        PARAMS.FEE_SPLIT_FLOOR_BPS +
        PARAMS.FEE_SPLIT_BUYBACK_BPS +
        PARAMS.FEE_SPLIT_TREASURY_BPS,
    ).toBe(PARAMS.BPS_DENOM);
  });

  it('exposes verified chain definitions and deployment manifests', () => {
    expect(getVerifiedChain(31337)?.id).toBe(localAnvil.id);
    expect(getVerifiedChain(91342)?.id).toBe(giwaSepolia.id);
    expect(isVerifiedChainRpc(91342, 'https://sepolia-rpc.giwa.io')).toBe(true);
    expect(isVerifiedChainRpc(91342, 'https://malicious.example')).toBe(false);
    expect(getDeployment(31337)?.chainId).toBe(31337);
  });
});
