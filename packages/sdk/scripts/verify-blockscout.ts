/**
 * Verifies all deployed FunOnGiwa contracts on Giwa Sepolia Blockscout Explorer
 * using Solidity Standard JSON input assembled directly from Foundry artifacts in `contracts/out/`.
 *
 * Usage:
 *   node --env-file=.env --import tsx packages/sdk/scripts/verify-blockscout.ts
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDeployment, getVerifiedChain } from '@funongiwa/config';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../..');
const CONTRACTS_DIR = resolve(REPO_ROOT, 'contracts');
const COMPILER_VERSION = 'v0.8.26+commit.8a97fa7a';

interface TargetContract {
  label: string;
  address: string;
  contractPath: string;
  artifactRel: string;
}

interface ArtifactMetadata {
  language: string;
  settings: {
    remappings?: string[];
    optimizer?: { enabled: boolean; runs: number };
    evmVersion?: string;
    metadata?: { bytecodeHash?: string };
    libraries?: Record<string, Record<string, string>>;
  };
  sources: Record<string, { keccak256: string; license?: string; urls?: string[] }>;
}

function buildStandardJson(artifactRel: string): string {
  const artifactPath = resolve(CONTRACTS_DIR, 'out', artifactRel);
  const artifact = JSON.parse(readFileSync(artifactPath, 'utf8')) as {
    metadata: ArtifactMetadata | string;
  };
  const meta: ArtifactMetadata =
    typeof artifact.metadata === 'string'
      ? (JSON.parse(artifact.metadata) as ArtifactMetadata)
      : artifact.metadata;

  const sources: Record<string, { content: string }> = {};
  for (const sourceKey of Object.keys(meta.sources)) {
    const absPath = resolve(CONTRACTS_DIR, sourceKey);
    sources[sourceKey] = { content: readFileSync(absPath, 'utf8') };
  }

  const standardInput = {
    language: meta.language ?? 'Solidity',
    sources,
    settings: {
      remappings: meta.settings.remappings ?? [],
      optimizer: meta.settings.optimizer ?? { enabled: true, runs: 200 },
      evmVersion: meta.settings.evmVersion ?? 'paris',
      metadata: meta.settings.metadata,
      libraries: meta.settings.libraries ?? {},
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode', 'evm.deployedBytecode', 'evm.methodIdentifiers', 'metadata'],
        },
      },
    },
  };

  return JSON.stringify(standardInput);
}

async function verifyOne(explorerBase: string, target: TargetContract): Promise<void> {
  const standardJson = buildStandardJson(target.artifactRel);
  const form = new FormData();
  form.append('compiler_version', COMPILER_VERSION);
  form.append('license_type', 'mit');
  form.append('contract_name', target.contractPath);
  form.append('autodetect_constructor_args', 'true');
  form.append(
    'files[0]',
    new Blob([standardJson], { type: 'application/json' }),
    'standard-input.json',
  );

  const url = `${explorerBase}/api/v2/smart-contracts/${target.address}/verification/via/standard-input`;
  const res = await fetch(url, { method: 'POST', body: form });
  const text = await res.text();
  if (res.ok) {
    console.log(
      `  ✓ ${target.label.padEnd(20)} submitted (${res.status}) -> ${explorerBase}/address/${target.address}#code`,
    );
  } else {
    console.warn(`  ! ${target.label.padEnd(20)} HTTP ${res.status}: ${text.slice(0, 180)}`);
  }
}

async function main() {
  const chainId = Number(process.env['CHAIN_ID'] ?? '91342');
  const chain = getVerifiedChain(chainId);
  const d = getDeployment(chainId);
  if (!chain || !d || d.factory === '0x0000000000000000000000000000000000000000') {
    throw new Error(`No live deployment found for chainId=${chainId}`);
  }
  const explorerBase = (
    chain.blockExplorers?.default.url ?? 'https://sepolia-explorer.giwa.io'
  ).replace(/\/$/, '');

  const targets: TargetContract[] = [
    {
      label: 'TimelockController',
      address: d.timelock,
      contractPath:
        'lib/openzeppelin-contracts/contracts/governance/TimelockController.sol:TimelockController',
      artifactRel: 'TimelockController.sol/TimelockController.json',
    },
    {
      label: 'ProtocolConfig',
      address: d.protocolConfig,
      contractPath: 'src/ProtocolConfig.sol:ProtocolConfig',
      artifactRel: 'ProtocolConfig.sol/ProtocolConfig.json',
    },
    {
      label: 'RetentionOracle',
      address: d.retentionOracle,
      contractPath: 'src/RetentionOracle.sol:RetentionOracle',
      artifactRel: 'RetentionOracle.sol/RetentionOracle.json',
    },
    {
      label: 'FeeSplitter',
      address: d.feeSplitter,
      contractPath: 'src/FeeSplitter.sol:FeeSplitter',
      artifactRel: 'FeeSplitter.sol/FeeSplitter.json',
    },
    {
      label: 'LaunchFactory',
      address: d.factory,
      contractPath: 'src/LaunchFactory.sol:LaunchFactory',
      artifactRel: 'LaunchFactory.sol/LaunchFactory.json',
    },
    {
      label: 'BuybackExecutor',
      address: d.buybackExecutor,
      contractPath: 'src/BuybackExecutor.sol:BuybackExecutor',
      artifactRel: 'BuybackExecutor.sol/BuybackExecutor.json',
    },
    {
      label: 'LaunchToken',
      address: d.implementations.token,
      contractPath: 'src/LaunchToken.sol:LaunchToken',
      artifactRel: 'LaunchToken.sol/LaunchToken.json',
    },
    {
      label: 'BondingCurve',
      address: d.implementations.curve,
      contractPath: 'src/BondingCurve.sol:BondingCurve',
      artifactRel: 'BondingCurve.sol/BondingCurve.json',
    },
    {
      label: 'Pool',
      address: d.implementations.pool,
      contractPath: 'src/Pool.sol:Pool',
      artifactRel: 'Pool.sol/Pool.json',
    },
    {
      label: 'FloorVault',
      address: d.implementations.vault,
      contractPath: 'src/FloorVault.sol:FloorVault',
      artifactRel: 'FloorVault.sol/FloorVault.json',
    },
    {
      label: 'CreatorVesting',
      address: d.implementations.vesting,
      contractPath: 'src/CreatorVesting.sol:CreatorVesting',
      artifactRel: 'CreatorVesting.sol/CreatorVesting.json',
    },
    {
      label: 'HolderRewards',
      address: d.implementations.rewards,
      contractPath: 'src/HolderRewards.sol:HolderRewards',
      artifactRel: 'HolderRewards.sol/HolderRewards.json',
    },
    {
      label: 'HealthMonitor',
      address: d.implementations.health,
      contractPath: 'src/HealthMonitor.sol:HealthMonitor',
      artifactRel: 'HealthMonitor.sol/HealthMonitor.json',
    },
  ];

  console.log(`Verifying all ${targets.length} FunOnGiwa contracts on ${explorerBase}...`);
  for (const t of targets) {
    await verifyOne(explorerBase, t);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
