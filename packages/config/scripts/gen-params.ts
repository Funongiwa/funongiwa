import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '../../..');
const paramsPath = resolve(__dirname, '../params.json');
const tsOutPath = resolve(__dirname, '../src/params.ts');
const solOutPath = resolve(rootDir, 'contracts/src/Params.sol');

const uintString = z.string().regex(/^\d+$/, 'Must be a non-negative integer string');
const positiveInt = z.number().int().nonnegative();

const ParamsSchema = z.object({
  PARAMS_VERSION: z.string().min(1),
  WAD: uintString,
  REWARD_PRECISION: uintString,
  BPS_DENOM: positiveInt,
  SECONDS_PER_DAY: positiveInt,
  REF_SUPPLY: uintString,
  CURVE_TOKENS: uintString,
  POOL_TOKENS: uintString,
  CREATOR_MAX_ALLOC: uintString,
  CREATOR_MAX_ALLOC_BPS: positiveInt,
  X0: uintString,
  Y0: uintString,
  K: uintString,
  GRAD_RAISE: uintString,
  POOL_SHARE_BPS: positiveInt,
  VAULT_SHARE_BPS: positiveInt,
  FEE_BPS: positiveInt,
  EARLY_FEE_START_BPS: positiveInt,
  EARLY_DURATION: positiveInt,
  WALLET_CAP_EARLY_BPS: positiveInt,
  EARLY_CAP_WINDOW: positiveInt,
  WALLET_CAP_BPS: positiveInt,
  FEE_SPLIT_CREATOR_MAX_BPS: positiveInt,
  FEE_SPLIT_HOLDERS_BPS: positiveInt,
  FEE_SPLIT_FLOOR_BPS: positiveInt,
  FEE_SPLIT_BUYBACK_BPS: positiveInt,
  FEE_SPLIT_TREASURY_BPS: positiveInt,
  CREATOR_FIXED_BPS: positiveInt,
  CREATOR_FIXED_DAYS: positiveInt,
  CREATOR_MIN_BPS: positiveInt,
  CREATION_FEE: uintString,
  MIN_SEED: uintString,
  SEED_TIER_STANDARD: uintString,
  SEED_TIER_DEEP: uintString,
  LAUNCH_COOLDOWN: positiveInt,
  REDEEM_FEE_BPS: positiveInt,
  REDEEM_DAILY_CAP_BPS: positiveInt,
  REDEEM_HOLD: positiveInt,
  FLOOR_MIN_DENOM: uintString,
  VESTING_DURATION_DAYS: positiveInt,
  VESTING_DURATION: positiveInt,
  GRACE_DAYS: positiveInt,
  WATCH_DAYS: positiveInt,
  WARNING_DAYS: positiveInt,
  LOW_VOLUME_BPS: positiveInt,
  LOW_TRADERS: positiveInt,
  RECOVERY_DAYS: positiveInt,
  TOPUP_RECOVER_BPS: positiveInt,
  EXPIRY_DAYS: positiveInt,
  EXPIRED_UNCLAIMED_DAYS: positiveInt,
  RETENTION_WINDOW_DAYS: positiveInt,
  RETENTION_MAX_STEP_BPS: positiveInt,
  RETENTION_STALE_DAYS: positiveInt,
  BUYBACK_INTERVAL: positiveInt,
  BUYBACK_MAX_BPS: positiveInt,
  BUYBACK_MAX_IMPACT_BPS: positiveInt,
  BUYBACK_MIN_ESCROW: uintString,
  TIMELOCK_DELAY: positiveInt,
  MATURITY_FACTOR_MIN_BPS: positiveInt,
  MATURITY_FACTOR_DEFAULT_BPS: positiveInt,
  POKE_COOLDOWN: positiveInt,
  HEALTH_WINDOW_DAYS: positiveInt,
  HEALTH_BUCKETS: positiveInt,
  NAME_MIN_BYTES: positiveInt,
  NAME_MAX_BYTES: positiveInt,
  SYMBOL_MIN_CHARS: positiveInt,
  SYMBOL_MAX_CHARS: positiveInt,
});

type RawParams = z.infer<typeof ParamsSchema>;

const BIGINT_KEYS = new Set<keyof RawParams>([
  'WAD',
  'REWARD_PRECISION',
  'REF_SUPPLY',
  'CURVE_TOKENS',
  'POOL_TOKENS',
  'CREATOR_MAX_ALLOC',
  'X0',
  'Y0',
  'K',
  'GRAD_RAISE',
  'CREATION_FEE',
  'MIN_SEED',
  'SEED_TIER_STANDARD',
  'SEED_TIER_DEEP',
  'FLOOR_MIN_DENOM',
  'BUYBACK_MIN_ESCROW',
]);

const UINT16_KEYS = new Set<keyof RawParams>([
  'BPS_DENOM',
  'CREATOR_MAX_ALLOC_BPS',
  'POOL_SHARE_BPS',
  'VAULT_SHARE_BPS',
  'FEE_BPS',
  'EARLY_FEE_START_BPS',
  'WALLET_CAP_EARLY_BPS',
  'WALLET_CAP_BPS',
  'FEE_SPLIT_CREATOR_MAX_BPS',
  'FEE_SPLIT_HOLDERS_BPS',
  'FEE_SPLIT_FLOOR_BPS',
  'FEE_SPLIT_BUYBACK_BPS',
  'FEE_SPLIT_TREASURY_BPS',
  'CREATOR_FIXED_BPS',
  'CREATOR_MIN_BPS',
  'REDEEM_FEE_BPS',
  'REDEEM_DAILY_CAP_BPS',
  'LOW_VOLUME_BPS',
  'TOPUP_RECOVER_BPS',
  'RETENTION_MAX_STEP_BPS',
  'BUYBACK_MAX_BPS',
  'BUYBACK_MAX_IMPACT_BPS',
  'MATURITY_FACTOR_MIN_BPS',
  'MATURITY_FACTOR_DEFAULT_BPS',
]);

const UINT64_KEYS = new Set<keyof RawParams>([
  'SECONDS_PER_DAY',
  'EARLY_DURATION',
  'EARLY_CAP_WINDOW',
  'CREATOR_FIXED_DAYS',
  'LAUNCH_COOLDOWN',
  'REDEEM_HOLD',
  'VESTING_DURATION_DAYS',
  'VESTING_DURATION',
  'GRACE_DAYS',
  'WATCH_DAYS',
  'WARNING_DAYS',
  'RECOVERY_DAYS',
  'EXPIRY_DAYS',
  'EXPIRED_UNCLAIMED_DAYS',
  'RETENTION_WINDOW_DAYS',
  'RETENTION_STALE_DAYS',
  'BUYBACK_INTERVAL',
  'TIMELOCK_DELAY',
  'POKE_COOLDOWN',
  'HEALTH_WINDOW_DAYS',
  'HEALTH_BUCKETS',
]);

function ceilDiv(a: bigint, b: bigint): bigint {
  return (a + b - 1n) / b;
}

function assertInvariants(p: RawParams): void {
  const refSupply = BigInt(p.REF_SUPPLY);
  const curveTokens = BigInt(p.CURVE_TOKENS);
  const poolTokens = BigInt(p.POOL_TOKENS);
  const creatorMax = BigInt(p.CREATOR_MAX_ALLOC);
  const x0 = BigInt(p.X0);
  const y0 = BigInt(p.Y0);
  const k = BigInt(p.K);
  const gradRaise = BigInt(p.GRAD_RAISE);

  if (curveTokens + poolTokens + creatorMax !== refSupply) {
    throw new Error(
      'Invariant failed: CURVE_TOKENS + POOL_TOKENS + CREATOR_MAX_ALLOC != REF_SUPPLY',
    );
  }
  if (x0 * y0 !== k) {
    throw new Error('Invariant failed: X0 * Y0 != K');
  }
  if (ceilDiv(k, y0 - curveTokens) - x0 !== gradRaise) {
    throw new Error('Invariant failed: ceilDiv(K, Y0 - CURVE_TOKENS) - X0 != GRAD_RAISE');
  }
  if (p.POOL_SHARE_BPS + p.VAULT_SHARE_BPS !== p.BPS_DENOM) {
    throw new Error('Invariant failed: POOL_SHARE_BPS + VAULT_SHARE_BPS != BPS_DENOM');
  }
  const feeSplitSum =
    p.FEE_SPLIT_CREATOR_MAX_BPS +
    p.FEE_SPLIT_HOLDERS_BPS +
    p.FEE_SPLIT_FLOOR_BPS +
    p.FEE_SPLIT_BUYBACK_BPS +
    p.FEE_SPLIT_TREASURY_BPS;
  if (feeSplitSum !== p.BPS_DENOM) {
    throw new Error(`Invariant failed: FEE_SPLIT_BPS sum ${feeSplitSum} != ${p.BPS_DENOM}`);
  }
  if (p.VESTING_DURATION !== p.VESTING_DURATION_DAYS * p.SECONDS_PER_DAY) {
    throw new Error(
      'Invariant failed: VESTING_DURATION != VESTING_DURATION_DAYS * SECONDS_PER_DAY',
    );
  }
  if ((refSupply * BigInt(p.CREATOR_MAX_ALLOC_BPS)) / BigInt(p.BPS_DENOM) !== creatorMax) {
    throw new Error('Invariant failed: CREATOR_MAX_ALLOC mismatch with CREATOR_MAX_ALLOC_BPS');
  }
  if ((refSupply * 500n) / BigInt(p.BPS_DENOM) !== BigInt(p.FLOOR_MIN_DENOM)) {
    throw new Error('Invariant failed: FLOOR_MIN_DENOM must be 5% of REF_SUPPLY');
  }
}

function generateTypeScript(p: RawParams): string {
  const lines: string[] = [
    '// DO NOT EDIT — generated by `pnpm gen:params` from `packages/config/params.json`.',
    '',
    'export const PARAMS = {',
  ];

  for (const [key, value] of Object.entries(p) as [keyof RawParams, string | number][]) {
    if (key === 'PARAMS_VERSION') {
      lines.push(`  ${key}: ${JSON.stringify(value)},`);
    } else if (BIGINT_KEYS.has(key)) {
      lines.push(`  ${key}: ${value}n,`);
    } else {
      lines.push(`  ${key}: ${value},`);
    }
  }

  lines.push('} as const;');
  lines.push('');
  lines.push('export type ProtocolParams = typeof PARAMS;');
  lines.push('');
  return lines.join('\n');
}

function generateSolidity(p: RawParams): string {
  const lines: string[] = [
    '// SPDX-License-Identifier: MIT',
    '// DO NOT EDIT — generated by `pnpm gen:params` from `packages/config/params.json`.',
    'pragma solidity 0.8.26;',
    '',
    '/// @title Params',
    '/// @notice Compile-time protocol parameter registry for FunOnGiwa.',
    'library Params {',
  ];

  for (const [key, value] of Object.entries(p) as [keyof RawParams, string | number][]) {
    if (key === 'PARAMS_VERSION') {
      lines.push(`    string internal constant ${key} = ${JSON.stringify(value)};`);
    } else if (UINT16_KEYS.has(key)) {
      lines.push(`    uint16 internal constant ${key} = ${value};`);
    } else if (UINT64_KEYS.has(key)) {
      lines.push(`    uint64 internal constant ${key} = ${value};`);
    } else {
      lines.push(`    uint256 internal constant ${key} = ${value};`);
    }
  }

  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

function main(): void {
  const raw = JSON.parse(readFileSync(paramsPath, 'utf-8'));
  const parsed = ParamsSchema.parse(raw);
  assertInvariants(parsed);

  mkdirSync(dirname(tsOutPath), { recursive: true });
  mkdirSync(dirname(solOutPath), { recursive: true });

  writeFileSync(tsOutPath, generateTypeScript(parsed), 'utf-8');
  writeFileSync(solOutPath, generateSolidity(parsed), 'utf-8');

  console.log(`Generated:\n  - ${tsOutPath}\n  - ${solOutPath}`);
}

main();
