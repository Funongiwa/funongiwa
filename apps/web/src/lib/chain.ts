import { http, type Config } from 'wagmi';
import { WagmiAdapter } from '@reown/appkit-adapter-wagmi';
import { defineChain, type AppKitNetwork } from '@reown/appkit/networks';
import {
  getVerifiedChain,
  giwaSepolia,
  isVerifiedChainRpc,
  localAnvil,
  type Deployment,
  getDeployment,
} from '@funongiwa/config';
import type { Chain } from 'viem';

const defaultChainId = process.env['NEXT_PUBLIC_CHAIN_ID'] ?? '91342';

export const EXPECTED_CHAIN_ID = Number(defaultChainId);
export const EXPECTED_RPC_URL =
  process.env['NEXT_PUBLIC_RPC_URL'] ??
  (EXPECTED_CHAIN_ID === giwaSepolia.id ? 'https://sepolia-rpc.giwa.io' : 'http://127.0.0.1:8545');

const rawProjectId =
  process.env['NEXT_PUBLIC_PROJECT_ID'] ?? process.env['NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID'];

export const REOWN_PROJECT_ID =
  rawProjectId && rawProjectId !== 'replace_with_reown_project_id'
    ? rawProjectId
    : '6dd15fedd1713e0388fe0cbbdb6cf03c';

export const giwaSepoliaNetwork: AppKitNetwork = defineChain({
  id: giwaSepolia.id,
  caipNetworkId: `eip155:${giwaSepolia.id}`,
  chainNamespace: 'eip155',
  name: giwaSepolia.name,
  nativeCurrency: giwaSepolia.nativeCurrency,
  rpcUrls: {
    default: { http: [...giwaSepolia.rpcUrls.default.http] },
  },
  blockExplorers: {
    default: {
      name: giwaSepolia.blockExplorers?.default.name ?? 'Giwa Sepolia Explorer',
      url: giwaSepolia.blockExplorers?.default.url ?? 'https://sepolia-explorer.giwa.io',
    },
  },
  testnet: true,
});

export const localAnvilNetwork: AppKitNetwork = defineChain({
  id: localAnvil.id,
  caipNetworkId: `eip155:${localAnvil.id}`,
  chainNamespace: 'eip155',
  name: localAnvil.name,
  nativeCurrency: localAnvil.nativeCurrency,
  rpcUrls: {
    default: { http: [...localAnvil.rpcUrls.default.http] },
  },
  blockExplorers: {
    default: {
      name: localAnvil.blockExplorers?.default.name ?? 'Local Explorer',
      url: localAnvil.blockExplorers?.default.url ?? 'http://127.0.0.1:8545',
    },
  },
  testnet: true,
});

export const appKitNetworks: [AppKitNetwork, ...AppKitNetwork[]] =
  EXPECTED_CHAIN_ID === giwaSepolia.id
    ? [giwaSepoliaNetwork]
    : [localAnvilNetwork, giwaSepoliaNetwork];

export const appKitMetadata = {
  name: 'FunOnGiwa',
  description:
    'Fixed-supply token launchpad on Giwa with bonding curves, protocol-owned pools, and reserve-backed floor vaults.',
  url: 'https://funongiwa.fun',
  icons: ['https://funongiwa.fun/icon.svg'],
};

export function getExpectedChain(): Chain {
  return getVerifiedChain(EXPECTED_CHAIN_ID) ?? localAnvil;
}

export function isConfiguredRpcVerified(): boolean {
  return isVerifiedChainRpc(EXPECTED_CHAIN_ID, EXPECTED_RPC_URL);
}

export function getActiveDeployment(): Deployment | undefined {
  return getDeployment(EXPECTED_CHAIN_ID);
}

export const wagmiAdapter = new WagmiAdapter({
  ssr: true,
  projectId: REOWN_PROJECT_ID,
  networks: appKitNetworks,
  transports: {
    [localAnvil.id]: http(localAnvil.rpcUrls.default.http[0], { retryCount: 2, timeout: 10_000 }),
    [giwaSepolia.id]: http(giwaSepolia.rpcUrls.default.http[0], { retryCount: 2, timeout: 15_000 }),
  },
});

export const wagmiConfig: Config = wagmiAdapter.wagmiConfig;
