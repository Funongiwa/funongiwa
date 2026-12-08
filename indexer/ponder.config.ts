import { createConfig, factory } from 'ponder';
import { http, parseAbiItem, type Hex } from 'viem';
import { getDeployment } from '@funongiwa/config';
import {
  bondingCurveAbi,
  buybackExecutorAbi,
  creatorVestingAbi,
  feeSplitterAbi,
  floorVaultAbi,
  healthMonitorAbi,
  holderRewardsAbi,
  launchFactoryAbi,
  launchTokenAbi,
  poolAbi,
  retentionOracleAbi,
} from '@funongiwa/sdk/abi';

const chainId = Number(process.env['CHAIN_ID'] ?? '31337');
const rpcUrl = process.env['RPC_URL'] ?? 'http://127.0.0.1:8545';
const deployment = getDeployment(chainId);

if (!deployment) {
  throw new Error(`No FunOnGiwa deployment manifest found for chainId=${chainId}`);
}

const launchedEvent = parseAbiItem(
  'event Launched(address indexed token, address indexed creator, address curve, address pool, address vault, string name, string symbol, string metadataURI, uint96 seedWei, uint16 creatorAllocBps)',
);

const factoryAddr = deployment.factory as Hex;
const startBlock = deployment.deployedAtBlock;

export default createConfig({
  networks: {
    giwa: {
      chainId,
      transport: http(rpcUrl),
    },
  },
  contracts: {
    LaunchFactory: {
      network: 'giwa',
      abi: launchFactoryAbi,
      address: factoryAddr,
      startBlock,
    },
    FeeSplitter: {
      network: 'giwa',
      abi: feeSplitterAbi,
      address: deployment.feeSplitter as Hex,
      startBlock,
    },
    BuybackExecutor: {
      network: 'giwa',
      abi: buybackExecutorAbi,
      address: deployment.buybackExecutor as Hex,
      startBlock,
    },
    RetentionOracle: {
      network: 'giwa',
      abi: retentionOracleAbi,
      address: deployment.retentionOracle as Hex,
      startBlock,
    },
    LaunchToken: {
      network: 'giwa',
      abi: launchTokenAbi,
      address: factory({
        address: factoryAddr,
        event: launchedEvent,
        parameter: 'token',
      }),
      startBlock,
    },
    BondingCurve: {
      network: 'giwa',
      abi: bondingCurveAbi,
      address: factory({
        address: factoryAddr,
        event: launchedEvent,
        parameter: 'curve',
      }),
      startBlock,
    },
    Pool: {
      network: 'giwa',
      abi: poolAbi,
      address: factory({
        address: factoryAddr,
        event: launchedEvent,
        parameter: 'pool',
      }),
      startBlock,
    },
    FloorVault: {
      network: 'giwa',
      abi: floorVaultAbi,
      address: factory({
        address: factoryAddr,
        event: launchedEvent,
        parameter: 'vault',
      }),
      startBlock,
    },
    // TODO(SPEC): Launched event emits (token, creator, curve, pool, vault) per Section 5.2.
    // Ponder factory pattern indexes vesting, rewards, and health once their addresses are discovered
    // via LaunchFactory.launchOf(token) or by adding an auxiliary LaunchAddresses event.
    // Register wildcard ABI filters for per-token vesting, rewards, and health events:
    CreatorVesting: {
      network: 'giwa',
      abi: creatorVestingAbi,
      startBlock,
    },
    HolderRewards: {
      network: 'giwa',
      abi: holderRewardsAbi,
      startBlock,
    },
    HealthMonitor: {
      network: 'giwa',
      abi: healthMonitorAbi,
      startBlock,
    },
  },
});
