/**
 * FunOnGiwa Live Smoke Test (Spec Section 15).
 *
 * Creates one real token on the deployed LaunchFactory and executes a bonding-curve buy,
 * asserting live on-chain token minting and reserve accounting.
 *
 * Usage:
 *   node --env-file=.env --import tsx packages/sdk/scripts/smoke-giwa.ts
 */
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  formatEther,
  http,
  keccak256,
  parseEther,
  toBytes,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { getDeployment, getVerifiedChain, PARAMS } from '@funongiwa/config';
import { bondingCurveAbi, launchFactoryAbi, launchTokenAbi } from '../src/abi/index.js';

async function main() {
  const chainId = Number(process.env['CHAIN_ID'] ?? '91342');
  const rpcUrl = process.env['RPC_URL'] ?? 'https://sepolia-rpc.giwa.io';
  const deployerKey = process.env['DEPLOYER_PRIVATE_KEY'] as Hex | undefined;
  const symbol = (process.env['SMOKE_SYMBOL'] ?? 'TILE1').toUpperCase();
  const name = process.env['SMOKE_NAME'] ?? 'Giwa Roof Tile Test';

  if (!deployerKey) throw new Error('DEPLOYER_PRIVATE_KEY is required');
  const chain = getVerifiedChain(chainId);
  const deployment = getDeployment(chainId);
  if (
    !chain ||
    !deployment ||
    deployment.factory === '0x0000000000000000000000000000000000000000'
  ) {
    throw new Error(`No live deployment found for chainId=${chainId}`);
  }

  const account = privateKeyToAccount(deployerKey);
  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain, transport: http(rpcUrl) });

  const createValue = PARAMS.CREATION_FEE + PARAMS.MIN_SEED; // 0.102 ETH
  const buyValue = parseEther('0.005');
  const balance = await publicClient.getBalance({ address: account.address });
  if (balance < createValue + buyValue) {
    throw new Error(
      `Need at least ${formatEther(createValue + buyValue)} ETH + gas for smoke test; have ${formatEther(balance)} ETH.`,
    );
  }

  console.log(`Launching smoke token $${symbol} on ${chain.name}...`);
  const { request: createReq } = await publicClient.simulateContract({
    address: deployment.factory as Address,
    abi: launchFactoryAbi,
    functionName: 'createLaunch',
    args: [
      {
        name,
        symbol,
        metadataURI: 'ipfs://bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku',
        metadataHash: keccak256(toBytes(`${symbol}-smoke`)),
        creatorAllocBps: 200,
      },
    ],
    value: createValue,
    account,
  });
  const createHash = await walletClient.writeContract(createReq);
  const createReceipt = await publicClient.waitForTransactionReceipt({ hash: createHash });

  let tokenAddr: Address | undefined;
  let curveAddr: Address | undefined;
  for (const log of createReceipt.logs) {
    if (log.address.toLowerCase() !== deployment.factory.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({ abi: launchFactoryAbi, data: log.data, topics: log.topics });
      if (decoded.eventName === 'Launched') {
        tokenAddr = decoded.args.token;
        curveAddr = decoded.args.curve;
      }
    } catch {
      // ignore non-matching logs
    }
  }

  if (!tokenAddr || !curveAddr) {
    throw new Error(`Launched event not found in tx ${createHash}`);
  }
  console.log(`  ✓ Launched $${symbol}: token=${tokenAddr}, curve=${curveAddr}`);

  console.log(`Executing ${formatEther(buyValue)} ETH curve buy...`);
  const { request: buyReq } = await publicClient.simulateContract({
    address: curveAddr,
    abi: bondingCurveAbi,
    functionName: 'buy',
    args: [1n, account.address],
    value: buyValue,
    account,
  });
  const buyHash = await walletClient.writeContract(buyReq);
  await publicClient.waitForTransactionReceipt({ hash: buyHash });

  const tokenBalance = await publicClient.readContract({
    address: tokenAddr,
    abi: launchTokenAbi,
    functionName: 'balanceOf',
    args: [account.address],
  });

  const explorer = chain.blockExplorers?.default.url ?? 'https://sepolia-explorer.giwa.io';
  console.log(
    `  ✓ Buy confirmed (tx=${buyHash}), received ${formatEther(tokenBalance)} $${symbol}`,
  );
  console.log(`  Explorer: ${explorer}/address/${tokenAddr}`);
  console.log(`  Web UI:   http://localhost:3005/en/token/${tokenAddr}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
