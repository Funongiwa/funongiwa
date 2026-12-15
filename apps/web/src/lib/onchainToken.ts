import { zeroAddress, type Address, type PublicClient } from 'viem';
import { PARAMS } from '@funongiwa/config';
import { bondingCurveAbi, launchFactoryAbi, launchTokenAbi, poolAbi } from '@funongiwa/sdk/abi';
import { curveSpotPriceWei, floorPriceWei, getSeedTier } from '@funongiwa/sdk/math';
import type { TokenDetail, TokenPhase } from '@funongiwa/sdk/types';

/**
 * Hydrates live token state directly from Giwa on-chain contracts when the indexer/API
 * has not indexed a brand-new launch yet or is temporarily unavailable.
 */
export async function fetchTokenDetailOnChain(
  publicClient: PublicClient,
  factoryAddress: Address,
  tokenAddress: Address,
): Promise<TokenDetail | null> {
  const launch = await publicClient.readContract({
    address: factoryAddress,
    abi: launchFactoryAbi,
    functionName: 'launchOf',
    args: [tokenAddress],
  });

  if (!launch || launch.curve.toLowerCase() === zeroAddress) {
    return null;
  }

  const [name, symbol, totalSupply, curvePhaseRaw, ethReserve, tokensSold, vaultEth] =
    await Promise.all([
      publicClient.readContract({
        address: tokenAddress,
        abi: launchTokenAbi,
        functionName: 'name',
      }),
      publicClient.readContract({
        address: tokenAddress,
        abi: launchTokenAbi,
        functionName: 'symbol',
      }),
      publicClient.readContract({
        address: tokenAddress,
        abi: launchTokenAbi,
        functionName: 'totalSupply',
      }),
      publicClient.readContract({
        address: launch.curve,
        abi: bondingCurveAbi,
        functionName: 'phase',
      }),
      publicClient.readContract({
        address: launch.curve,
        abi: bondingCurveAbi,
        functionName: 'ethReserve',
      }),
      publicClient.readContract({
        address: launch.curve,
        abi: bondingCurveAbi,
        functionName: 'tokensSold',
      }),
      publicClient.getBalance({ address: launch.vault }),
    ]);

  const phaseNum = Number(curvePhaseRaw);
  const phase: TokenPhase = phaseNum === 1 ? 'graduated' : phaseNum === 2 ? 'expired' : 'active';

  let poolEth = 0n;
  let poolToken = 0n;
  if (phase === 'graduated') {
    try {
      const reserves = await publicClient.readContract({
        address: launch.pool,
        abi: poolAbi,
        functionName: 'reserves',
      });
      poolEth = reserves[0];
      poolToken = reserves[1];
    } catch {
      // ignore if pool is not seeded yet
    }
  }

  const lastPriceWei =
    phase === 'graduated' && poolToken > 0n
      ? (poolEth * PARAMS.WAD) / poolToken
      : curveSpotPriceWei(ethReserve, tokensSold);
  const fdvWei = (lastPriceWei * totalSupply) / PARAMS.WAD;
  const circulating =
    phase === 'active'
      ? tokensSold
      : totalSupply > poolToken
        ? totalSupply - poolToken
        : totalSupply;
  const floorWei = circulating > 0n ? floorPriceWei(vaultEth, circulating) : 0n;
  const floorRatioBps =
    phase === 'active' && tokensSold === 0n
      ? 0
      : lastPriceWei > 0n
        ? Math.min(10000, Number((floorWei * 10000n) / lastPriceWei))
        : 0;
  const bondingProgressBps =
    phase === 'graduated'
      ? 10000
      : Math.min(10000, Number((tokensSold * 10000n) / PARAMS.CURVE_TOKENS));

  const createdAt = Number(launch.createdAt);
  const seedWei = BigInt(launch.seedWei);
  const seedTier = getSeedTier(seedWei);
  const dailyCapLeftWei =
    (vaultEth * BigInt(PARAMS.REDEEM_DAILY_CAP_BPS)) / BigInt(PARAMS.BPS_DENOM);

  return {
    address: tokenAddress,
    creator: launch.creator,
    name: String(name),
    symbol: String(symbol),
    metadataUri: '',
    imageUrl: null,
    createdAt,
    seedWei: seedWei.toString(),
    seedTier,
    creatorAllocBps: 0,
    phase,
    healthState: phase === 'graduated' ? 'Healthy' : phase === 'expired' ? 'Expired' : 'PreBond',
    graduatedAt: null,
    tokensSold: tokensSold.toString(),
    ethReserve: ethReserve.toString(),
    bondingProgressBps,
    poolEth: poolEth.toString(),
    poolToken: poolToken.toString(),
    vaultEth: vaultEth.toString(),
    floorPriceWei: floorWei.toString(),
    floorRatioBps,
    lastPriceWei: lastPriceWei.toString(),
    priceChange24hBps: 0,
    fdvWei: fdvWei.toString(),
    lastTradeAt: createdAt,
    holderCount: 0,
    volume24h: '0',
    trades24h: 0,
    retentionBps: 0,
    trustScore: null,
    trustGrade: null,
    description: null,
    links: {},
    contracts: {
      curve: launch.curve,
      pool: launch.pool,
      vault: launch.vault,
      vesting: launch.vesting,
      rewards: launch.rewards,
      health: launch.health,
    },
    totalSupply: totalSupply.toString(),
    circulatingSupply: circulating.toString(),
    trust: {
      version: 'trust-v1',
      score: null,
      grade: null,
      components: {
        floorRatio: 0,
        retention: 0,
        seedTier: seedTier === 'deep' ? 15 : seedTier === 'standard' ? 10 : 5,
        creatorConduct: 15,
        holderDistribution: 0,
        health: 0,
      },
      inputs: {
        floorRatio: floorRatioBps / 10000,
        retentionBps: 0,
        seedTier,
        soldFraction: 0,
        top10Share: 0,
        healthState: phase === 'graduated' ? 'Healthy' : 'PreBond',
      },
    },
    health: {
      state: phase === 'graduated' ? 'Healthy' : phase === 'expired' ? 'Expired' : 'PreBond',
      sinceTs: createdAt,
      daysToNextState: null,
      avgVol7Wei: '0',
      avgTraders7: 0,
      tvlWei: (ethReserve + poolEth + vaultEth).toString(),
      payoutPerTokenWei: null,
    },
    floor: {
      vaultEth: vaultEth.toString(),
      floorPriceWei: floorWei.toString(),
      floorRatioBps,
      dailyCapLeftWei: dailyCapLeftWei.toString(),
    },
    vesting: {
      totalWei: '0',
      releasedWei: '0',
      releasableWei: '0',
      startTs: null,
      endTs: null,
    },
    creatorPanel: {
      address: launch.creator,
      displayName: null,
      verified: false,
      seedTier,
      holdingsWei: '0',
      retentionBps: 0,
      creatorFeeShareBps: PARAMS.CREATOR_FIXED_BPS,
      accruedFeesWei: '0',
      claimedFeesWei: '0',
    },
  };
}
