import { z } from 'zod';
import local31337 from './deployments/31337.json';
import sepolia91342 from './deployments/91342.json';

const addressSchema = z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'Invalid EVM address');

export const DeploymentSchema = z.object({
  chainId: z.number().int().positive(),
  paramsVersion: z.string(),
  deployedAtBlock: z.number().int().nonnegative(),
  protocolConfig: addressSchema,
  timelock: addressSchema,
  factory: addressSchema,
  feeSplitter: addressSchema,
  buybackExecutor: addressSchema,
  retentionOracle: addressSchema,
  implementations: z.object({
    token: addressSchema,
    curve: addressSchema,
    pool: addressSchema,
    vault: addressSchema,
    vesting: addressSchema,
    rewards: addressSchema,
    health: addressSchema,
  }),
});

export type Deployment = z.infer<typeof DeploymentSchema>;

const DEPLOYMENTS: Readonly<Record<number, Deployment>> = {
  31337: DeploymentSchema.parse(local31337),
  91342: DeploymentSchema.parse(sepolia91342),
};

export function getDeployment(chainId: number): Deployment | undefined {
  return DEPLOYMENTS[chainId];
}
