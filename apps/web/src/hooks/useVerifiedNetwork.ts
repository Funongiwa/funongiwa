'use client';

import { useCallback, useState } from 'react';
import { toHex } from 'viem';
import { useAccount, useDisconnect, useSwitchChain } from 'wagmi';
import { getExpectedChain, isConfiguredRpcVerified } from '../lib/chain.js';

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

export function useVerifiedNetwork() {
  const expectedChain = getExpectedChain();
  const { isConnected, chainId: walletChainId, connector } = useAccount();
  const { switchChainAsync, isPending } = useSwitchChain();
  const { disconnect } = useDisconnect();
  const [addingChain, setAddingChain] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const rpcValid = isConfiguredRpcVerified();
  const chainMismatch =
    isConnected && walletChainId !== undefined && walletChainId !== expectedChain.id;

  const switchToVerifiedChain = useCallback(async () => {
    setSwitchError(null);
    setAddingChain(true);
    try {
      await switchChainAsync({ chainId: expectedChain.id });
    } catch (err) {
      // If wallet doesn't recognize Giwa Sepolia (code 4902 or unsupported), add it via EIP-3085.
      try {
        const provider = (await connector?.getProvider()) as Eip1193Provider | undefined;
        if (provider?.request) {
          const hexChainId = toHex(expectedChain.id);
          try {
            await provider.request({
              method: 'wallet_switchEthereumChain',
              params: [{ chainId: hexChainId }],
            });
          } catch {
            await provider.request({
              method: 'wallet_addEthereumChain',
              params: [
                {
                  chainId: hexChainId,
                  chainName: expectedChain.name,
                  nativeCurrency: expectedChain.nativeCurrency,
                  rpcUrls: [...expectedChain.rpcUrls.default.http],
                  ...(expectedChain.blockExplorers?.default.url
                    ? { blockExplorerUrls: [expectedChain.blockExplorers.default.url] }
                    : {}),
                },
              ],
            });
          }
          return;
        }
      } catch (addErr) {
        const msg =
          addErr instanceof Error
            ? addErr.message
            : 'Could not add or switch network in your wallet.';
        setSwitchError(msg);
        return;
      }
      const msg = err instanceof Error ? err.message : 'Could not switch network in your wallet.';
      setSwitchError(msg);
    } finally {
      setAddingChain(false);
    }
  }, [connector, expectedChain, switchChainAsync]);

  return {
    expectedChain,
    walletChainId,
    wrongNetwork: !rpcValid || chainMismatch,
    chainMismatch,
    rpcMisconfigured: !rpcValid,
    switching: isPending || addingChain,
    switchError,
    switchToVerifiedChain: () => {
      void switchToVerifiedChain();
    },
    disconnectWallet: () => {
      setSwitchError(null);
      disconnect();
    },
  };
}
