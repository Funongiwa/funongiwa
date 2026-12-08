import { defineChain, type Chain } from 'viem';

export const localAnvil: Chain = defineChain({
  id: 31337,
  name: 'Local Anvil',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: ['http://127.0.0.1:8545'] },
  },
  blockExplorers: {
    default: { name: 'Local Explorer', url: 'http://127.0.0.1:8545' },
  },
  testnet: true,
});

export const giwaSepolia: Chain = defineChain({
  id: 91342,
  name: 'Giwa Sepolia',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://sepolia-rpc.giwa.io'] },
  },
  blockExplorers: {
    default: { name: 'Giwa Sepolia Explorer', url: 'https://sepolia-explorer.giwa.io' },
  },
  testnet: true,
});

/**
 * TODO(SPEC): Giwa Mainnet has not officially published a finalized chain ID yet.
 * Keep mainnet chainId gated behind verified environment configuration until official
 * announcement from giwa.io, then pin the constant here.
 */
function buildGiwaMainnet(): Chain | null {
  const rawId = typeof process !== 'undefined' ? process.env['GIWA_MAINNET_CHAIN_ID'] : undefined;
  const rawRpc = typeof process !== 'undefined' ? process.env['GIWA_MAINNET_RPC_URL'] : undefined;
  if (!rawId || !rawRpc) return null;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return defineChain({
    id,
    name: 'Giwa Mainnet',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: {
      default: { http: [rawRpc] },
    },
    blockExplorers: {
      default: { name: 'Giwa Explorer', url: 'https://explorer.giwa.io' },
    },
  });
}

export const giwaMainnet = buildGiwaMainnet();

export const VERIFIED_CHAINS: Readonly<Record<number, Chain>> = {
  [localAnvil.id]: localAnvil,
  [giwaSepolia.id]: giwaSepolia,
  ...(giwaMainnet ? { [giwaMainnet.id]: giwaMainnet } : {}),
};

export function getVerifiedChain(chainId: number): Chain | undefined {
  return VERIFIED_CHAINS[chainId];
}

export function isVerifiedChainRpc(chainId: number, rpcUrl: string): boolean {
  const chain = VERIFIED_CHAINS[chainId];
  if (!chain) return false;
  const normalized = rpcUrl.replace(/\/+$/, '');
  return chain.rpcUrls.default.http.some((u) => u.replace(/\/+$/, '') === normalized);
}
