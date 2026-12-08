import { createConfig, http, injected, type CreateConnectorFn } from 'wagmi';
import { walletConnect } from 'wagmi/connectors';
import {
  getVerifiedChain,
  giwaSepolia,
  isVerifiedChainRpc,
  localAnvil,
  type Deployment,
  getDeployment,
} from '@funongiwa/config';
import type { Chain } from 'viem';

export const EXPECTED_CHAIN_ID = Number(process.env['NEXT_PUBLIC_CHAIN_ID'] ?? '31337');
export const EXPECTED_RPC_URL = process.env['NEXT_PUBLIC_RPC_URL'] ?? 'http://127.0.0.1:8545';
const WALLETCONNECT_PROJECT_ID = process.env['NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID'] ?? '';

export function getExpectedChain(): Chain {
  return getVerifiedChain(EXPECTED_CHAIN_ID) ?? localAnvil;
}

export function isConfiguredRpcVerified(): boolean {
  return isVerifiedChainRpc(EXPECTED_CHAIN_ID, EXPECTED_RPC_URL);
}

export function getActiveDeployment(): Deployment | undefined {
  return getDeployment(EXPECTED_CHAIN_ID);
}

const connectors: CreateConnectorFn[] = [injected()];
if (WALLETCONNECT_PROJECT_ID && WALLETCONNECT_PROJECT_ID !== 'replace_with_reown_project_id') {
  connectors.push(
    walletConnect({
      projectId: WALLETCONNECT_PROJECT_ID,
      showQrModal: true,
      metadata: {
        name: 'FunOnGiwa',
        description: 'Token launchpad on Giwa',
        url: 'https://funongiwa.io',
        icons: ['https://funongiwa.io/favicon.ico'],
      },
    }),
  );
}

export const wagmiConfig = createConfig({
  chains: EXPECTED_CHAIN_ID === giwaSepolia.id ? [giwaSepolia, localAnvil] : [localAnvil, giwaSepolia],
  connectors,
  transports: {
    [localAnvil.id]: http(localAnvil.rpcUrls.default.http[0]),
    [giwaSepolia.id]: http(giwaSepolia.rpcUrls.default.http[0]),
  },
  ssr: true,
});
