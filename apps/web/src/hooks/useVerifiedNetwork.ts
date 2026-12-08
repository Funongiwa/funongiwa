'use client';

import { useAccount, useChainId, useSwitchChain } from 'wagmi';
import { getExpectedChain, isConfiguredRpcVerified } from '../lib/chain.js';

export function useVerifiedNetwork() {
  const expectedChain = getExpectedChain();
  const { isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChain, isPending } = useSwitchChain();

  const rpcValid = isConfiguredRpcVerified();
  const chainMismatch = isConnected && chainId !== expectedChain.id;

  return {
    expectedChain,
    wrongNetwork: !rpcValid || chainMismatch,
    rpcMisconfigured: !rpcValid,
    switching: isPending,
    switchToVerifiedChain: () => switchChain({ chainId: expectedChain.id }),
  };
}
