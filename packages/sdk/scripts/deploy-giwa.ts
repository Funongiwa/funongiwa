/**
 * FunOnGiwa Deployment Script (viem + compiled Foundry artifacts from contracts/out/).
 *
 * Mirrors `contracts/script/Deploy.s.sol` + `Verify.s.sol` in exact Spec Section 15 order
 * and works seamlessly over standard Node/HTTPS proxy environments on Giwa Sepolia (91342).
 *
 * Usage:
 *   node --env-file=.env --import tsx packages/sdk/scripts/deploy-giwa.ts --dry-run
 *   node --env-file=.env --import tsx packages/sdk/scripts/deploy-giwa.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createPublicClient,
  createWalletClient,
  formatEther,
  http,
  zeroAddress,
  type Abi,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { getVerifiedChain, PARAMS } from '@funongiwa/config';
import { feeSplitterAbi, launchFactoryAbi, protocolConfigAbi } from '../src/abi/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../..');
const CONTRACTS_OUT = resolve(REPO_ROOT, 'contracts/out');

interface ForgeArtifact {
  abi: Abi;
  bytecode: { object: Hex };
}

function loadArtifact(contractName: string): ForgeArtifact {
  const filePath = resolve(CONTRACTS_OUT, `${contractName}.sol/${contractName}.json`);
  const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as ForgeArtifact;
  if (!parsed.bytecode?.object || parsed.bytecode.object === '0x') {
    throw new Error(`Missing bytecode in ${filePath}. Run forge build first.`);
  }
  return parsed;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const chainId = Number(process.env['CHAIN_ID'] ?? '91342');
  const rpcUrl = process.env['RPC_URL'] ?? 'https://sepolia-rpc.giwa.io';
  const deployerKey = process.env['DEPLOYER_PRIVATE_KEY'] as Hex | undefined;

  if (!deployerKey || !/^0x[0-9a-fA-F]{64}$/.test(deployerKey)) {
    throw new Error('DEPLOYER_PRIVATE_KEY (32-byte hex) is required in .env');
  }

  const chain = getVerifiedChain(chainId);
  if (!chain) {
    throw new Error(`Unverified chainId=${chainId}. Expected 31337 or 91342.`);
  }

  const account = privateKeyToAccount(deployerKey);
  const multisig = (process.env['MULTISIG_ADDRESS'] || account.address) as Address;
  const treasury = (process.env['TREASURY_ADDRESS'] || multisig) as Address;
  const guardian = (process.env['GUARDIAN_ADDRESS'] || multisig) as Address;
  const publisher = (process.env['RETENTION_PUBLISHER_ADDRESS'] || account.address) as Address;

  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain, transport: http(rpcUrl) });

  const [liveChainId, startBlock, balanceWei, gasPriceWei] = await Promise.all([
    publicClient.getChainId(),
    publicClient.getBlockNumber(),
    publicClient.getBalance({ address: account.address }),
    publicClient.getGasPrice(),
  ]);

  if (liveChainId !== chainId) {
    throw new Error(`RPC chainId mismatch: expected ${chainId}, got ${liveChainId}`);
  }

  // Approximate total gas for 13 deploys + 2 wiring txs (~24M L2 gas + L1 data margin)
  const estL2GasCost = 25_000_000n * gasPriceWei;
  const minRecommendedWei =
    estL2GasCost * 10n > 1_000_000_000_000_000n ? estL2GasCost * 10n : 1_000_000_000_000_000n;

  console.log('=== FunOnGiwa Deployment Preflight ===');
  console.log(`Network:    ${chain.name} (chainId=${liveChainId})`);
  console.log(`RPC:        ${rpcUrl}`);
  console.log(`Block:      ${startBlock.toString()}`);
  console.log(`Deployer:   ${account.address}`);
  console.log(`Balance:    ${formatEther(balanceWei)} ETH`);
  console.log(`Gas price:  ${(Number(gasPriceWei) / 1e9).toFixed(6)} gwei`);
  console.log(
    `Roles:      multisig=${multisig}, treasury=${treasury}, guardian=${guardian}, publisher=${publisher}`,
  );

  if (dryRun) {
    console.log('\n[DRY RUN] All 13 compiled Foundry artifacts verified.');
    for (const name of [
      'TimelockController',
      'ProtocolConfig',
      'RetentionOracle',
      'FeeSplitter',
      'LaunchFactory',
      'BuybackExecutor',
      'LaunchToken',
      'BondingCurve',
      'Pool',
      'FloorVault',
      'CreatorVesting',
      'HolderRewards',
      'HealthMonitor',
    ]) {
      const a = loadArtifact(name);
      console.log(`  ✓ ${name} (${(a.bytecode.object.length - 2) / 2} bytes)`);
    }
    console.log(
      `\nFunding status: ${balanceWei >= minRecommendedWei ? 'READY TO DEPLOY' : `NEEDS AT LEAST ~${formatEther(minRecommendedWei)} ETH (faucet)`}`,
    );
    return;
  }

  if (balanceWei < minRecommendedWei) {
    console.error(
      `\nInsufficient balance on ${chain.name}: have ${formatEther(balanceWei)} ETH, need at least ~${formatEther(minRecommendedWei)} ETH for deployment gas.`,
    );
    console.error(`Fund deployer address: ${account.address}`);
    process.exit(1);
  }

  let nonce = await publicClient.getTransactionCount({ address: account.address });

  async function deploy(contractName: string, args: readonly unknown[] = []): Promise<Address> {
    const artifact = loadArtifact(contractName);
    const hash = await walletClient.deployContract({
      abi: artifact.abi,
      bytecode: artifact.bytecode.object,
      args: [...args],
      nonce: nonce++,
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success' || !receipt.contractAddress) {
      throw new Error(`Deploy failed for ${contractName} (tx=${hash})`);
    }
    console.log(
      `  ✓ ${contractName.padEnd(20)} ${receipt.contractAddress} (gas ${receipt.gasUsed})`,
    );
    return receipt.contractAddress;
  }

  console.log('\nBroadcasting core contracts in Spec Section 15 order...');
  const timelock = await deploy('TimelockController', [
    BigInt(PARAMS.TIMELOCK_DELAY),
    [multisig],
    [multisig],
    zeroAddress,
  ]);
  const protocolConfig = await deploy('ProtocolConfig', [treasury, guardian, timelock]);
  const retentionOracle = await deploy('RetentionOracle', [publisher, timelock]);
  const feeSplitter = await deploy('FeeSplitter', [protocolConfig, retentionOracle]);
  const factory = await deploy('LaunchFactory', [protocolConfig, feeSplitter]);
  const buybackExecutor = await deploy('BuybackExecutor', [factory, feeSplitter]);

  console.log('\nBroadcasting per-token clone implementations...');
  const tokenImpl = await deploy('LaunchToken', [factory]);
  const curveImpl = await deploy('BondingCurve', [factory]);
  const poolImpl = await deploy('Pool', [factory]);
  const vaultImpl = await deploy('FloorVault', [factory]);
  const vestingImpl = await deploy('CreatorVesting', [factory]);
  const rewardsImpl = await deploy('HolderRewards', [factory]);
  const healthImpl = await deploy('HealthMonitor', [factory]);

  console.log('\nWiring FeeSplitter & LaunchFactory...');
  const wireHash = await walletClient.writeContract({
    address: feeSplitter,
    abi: feeSplitterAbi,
    functionName: 'wire',
    args: [factory, buybackExecutor],
    nonce: nonce++,
  });
  await publicClient.waitForTransactionReceipt({ hash: wireHash });
  console.log(`  ✓ FeeSplitter.wire()            tx=${wireHash}`);

  const implHash = await walletClient.writeContract({
    address: factory,
    abi: launchFactoryAbi,
    functionName: 'setImplementations',
    args: [
      {
        token: tokenImpl,
        curve: curveImpl,
        pool: poolImpl,
        vault: vaultImpl,
        vesting: vestingImpl,
        rewards: rewardsImpl,
        health: healthImpl,
      },
    ],
    nonce: nonce++,
  });
  const implReceipt = await publicClient.waitForTransactionReceipt({ hash: implHash });
  console.log(`  ✓ LaunchFactory.setImpls()      tx=${implHash}`);

  // Wait briefly for load-balanced L2 RPC nodes to advance to implReceipt.blockNumber
  await new Promise((r) => setTimeout(r, 2000));

  // Post-deploy on-chain verification (mirrors Verify.s.sol)
  const verifyBlock = implReceipt.blockNumber;
  const [implsSet, wired, splitterFactory, factoryConfig, launchesPaused] = await Promise.all([
    publicClient.readContract({
      address: factory,
      abi: launchFactoryAbi,
      functionName: 'implsSet',
      blockNumber: verifyBlock,
    }),
    publicClient.readContract({
      address: feeSplitter,
      abi: feeSplitterAbi,
      functionName: 'wired',
      blockNumber: verifyBlock,
    }),
    publicClient.readContract({
      address: feeSplitter,
      abi: feeSplitterAbi,
      functionName: 'factory',
      blockNumber: verifyBlock,
    }),
    publicClient.readContract({
      address: factory,
      abi: launchFactoryAbi,
      functionName: 'config',
      blockNumber: verifyBlock,
    }),
    publicClient.readContract({
      address: protocolConfig,
      abi: protocolConfigAbi,
      functionName: 'launchesPaused',
      blockNumber: verifyBlock,
    }),
  ]);

  if (!implsSet) throw new Error('Verification failed: factory.implsSet() is false');
  if (!wired) throw new Error('Verification failed: feeSplitter.wired() is false');
  if (splitterFactory.toLowerCase() !== factory.toLowerCase()) {
    throw new Error('Verification failed: feeSplitter.factory() mismatch');
  }
  if (factoryConfig.toLowerCase() !== protocolConfig.toLowerCase()) {
    throw new Error('Verification failed: factory.config() mismatch');
  }
  if (launchesPaused) throw new Error('Verification failed: launchesPaused is true');

  const manifest = {
    chainId,
    paramsVersion: PARAMS.PARAMS_VERSION,
    deployedAtBlock: Number(startBlock),
    protocolConfig,
    timelock,
    factory,
    feeSplitter,
    buybackExecutor,
    retentionOracle,
    implementations: {
      token: tokenImpl,
      curve: curveImpl,
      pool: poolImpl,
      vault: vaultImpl,
      vesting: vestingImpl,
      rewards: rewardsImpl,
      health: healthImpl,
    },
  };

  const outPath = resolve(REPO_ROOT, `packages/config/src/deployments/${chainId}.json`);
  writeFileSync(outPath, JSON.stringify(manifest, null, 2) + '\n');

  const endBalance = await publicClient.getBalance({ address: account.address });
  const explorer = chain.blockExplorers?.default.url ?? 'https://sepolia-explorer.giwa.io';

  console.log('\n=== Deployment Verified & Saved ===');
  console.log(`Manifest:      ${outPath}`);
  console.log(`Gas spent:     ${formatEther(balanceWei - endBalance)} ETH`);
  console.log(`Remaining bal: ${formatEther(endBalance)} ETH`);
  console.log(`LaunchFactory: ${explorer}/address/${factory}`);
  console.log(`FeeSplitter:   ${explorer}/address/${feeSplitter}`);
  console.log(`Timelock:      ${explorer}/address/${timelock}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
