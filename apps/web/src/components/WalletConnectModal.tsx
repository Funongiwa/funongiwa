'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, ArrowUpRight, Copy, Smartphone, Wallet } from 'lucide-react';
import { useConnect, type Connector } from 'wagmi';
import { Button, ModalSheet } from '@funongiwa/ui';
import { EXPECTED_CHAIN_ID, EXPECTED_RPC_URL, getExpectedChain } from '../lib/chain.js';
import { useToast } from './Providers.js';

export interface WalletConnectModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
}

function formatConnectError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (/ProviderNotFoundError|Provider not found/i.test(raw)) {
    return 'No browser wallet extension was detected. Open FunOnGiwa inside MetaMask/Coinbase Wallet or install a browser wallet below.';
  }
  if (/User rejected|rejected the request|4001/i.test(raw)) {
    return 'Connection request was rejected in your wallet.';
  }
  if (/already pending|-32002/i.test(raw)) {
    return 'A wallet connection prompt is already open. Check your wallet extension popup.';
  }
  return raw || 'Could not connect wallet. Please unlock your wallet and try again.';
}

export function WalletConnectModal({
  open,
  onClose,
  title = 'Connect Wallet',
}: WalletConnectModalProps) {
  const { connectors, connectAsync, isPending } = useConnect();
  const { pushToast } = useToast();
  const [hasEthereum, setHasEthereum] = useState(false);
  const [connectingUid, setConnectingUid] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dappUrl, setDappUrl] = useState('https://funongiwa.fun');

  const expectedChain = getExpectedChain();

  useEffect(() => {
    if (!open) {
      setErrorMsg(null);
      setConnectingUid(null);
      return;
    }
    if (typeof window !== 'undefined') {
      const win = window as unknown as { ethereum?: unknown };
      setHasEthereum(Boolean(win.ethereum));
      if (window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
        setDappUrl(window.location.href);
      }
    }
  }, [open]);

  // Separate EIP-6963 discovered wallets & WalletConnect from the generic fallback injected connector
  const discoveredWallets = connectors.filter((c) => c.id !== 'injected');
  const genericInjected = connectors.find((c) => c.id === 'injected');

  const selectableConnectors: Array<{ connector: Connector; label: string; badge: string }> = [];
  for (const c of discoveredWallets) {
    selectableConnectors.push({
      connector: c,
      label: c.name,
      badge: c.id === 'walletConnect' ? 'QR / Mobile' : 'Detected',
    });
  }
  if (genericInjected && (hasEthereum || discoveredWallets.length === 0)) {
    if (hasEthereum) {
      selectableConnectors.push({
        connector: genericInjected,
        label:
          discoveredWallets.length > 0
            ? 'Other Browser Wallet'
            : 'Browser Wallet (MetaMask / Rabby)',
        badge: 'Installed',
      });
    }
  }

  const handleConnect = async (connector: Connector) => {
    setErrorMsg(null);
    setConnectingUid(connector.uid);
    try {
      await connectAsync({ connector });
      onClose();
    } catch (err) {
      const msg = formatConnectError(err);
      setErrorMsg(msg);
    } finally {
      setConnectingUid(null);
    }
  };

  const cleanHostPath = dappUrl.replace(/^https?:\/\//, '');
  const metamaskDeepLink = `https://metamask.app.link/dapp/${cleanHostPath}`;
  const coinbaseDeepLink = `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(dappUrl)}`;

  return (
    <ModalSheet open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-4">
        {errorMsg ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-danger/40 bg-danger/15 p-3 text-xs leading-relaxed text-danger-text"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {selectableConnectors.length > 0 ? (
          <div className="flex flex-col gap-2">
            {selectableConnectors.map(({ connector, label, badge }) => (
              <Button
                key={connector.uid}
                variant="secondary"
                size="lg"
                loading={isPending && connectingUid === connector.uid}
                disabled={isPending && connectingUid !== connector.uid}
                className="justify-between"
                onClick={() => void handleConnect(connector)}
              >
                <span className="flex items-center gap-2.5">
                  {connector.icon ? (
                    <img
                      src={connector.icon}
                      alt=""
                      className="h-5 w-5 rounded-sm object-contain"
                    />
                  ) : (
                    <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span className="font-semibold">{label}</span>
                </span>
                <span className="rounded-pill bg-primary/20 px-2 py-0.5 font-mono text-[11px] font-semibold text-text">
                  {badge}
                </span>
              </Button>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="rounded-md border border-border bg-surface-2/80 p-3.5 text-xs leading-relaxed text-muted">
              <p className="font-semibold text-text">No browser wallet detected</p>
              <p className="mt-1">
                Install MetaMask or Rabby on desktop, or open FunOnGiwa inside your mobile
                wallet&apos;s built-in browser to connect and launch tokens on{' '}
                <span className="font-semibold text-text">{expectedChain.name}</span>.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <a
                href={metamaskDeepLink}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex min-h-[44px] items-center justify-between gap-2 rounded-md border border-primary/50 bg-primary/15 px-3.5 text-xs font-bold text-text transition-colors hover:bg-primary/25"
              >
                <span className="inline-flex items-center gap-2">
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                  <span>Open in MetaMask</span>
                </span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href={coinbaseDeepLink}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex min-h-[44px] items-center justify-between gap-2 rounded-md border border-border bg-surface-2 px-3.5 text-xs font-semibold text-text transition-colors hover:bg-surface"
              >
                <span className="inline-flex items-center gap-2">
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                  <span>Open in Coinbase</span>
                </span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="https://rabby.io/"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex min-h-[44px] items-center justify-between gap-2 rounded-md border border-border bg-surface px-3.5 text-xs font-semibold text-text transition-colors hover:bg-surface-2"
              >
                <span>Install Rabby Wallet</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="https://metamask.io/download/"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex min-h-[44px] items-center justify-between gap-2 rounded-md border border-border bg-surface px-3.5 text-xs font-semibold text-text transition-colors hover:bg-surface-2"
              >
                <span>Install MetaMask</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        )}

        {/* Network details footer so users can always verify / add Giwa Sepolia */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/80 bg-surface-2/60 px-3 py-2 text-[11px] text-muted">
          <span>
            Network: <strong className="text-text">{expectedChain.name}</strong> (Chain{' '}
            <span className="font-mono text-text">{EXPECTED_CHAIN_ID}</span>)
          </span>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(EXPECTED_RPC_URL);
              pushToast({ kind: 'success', message: 'Giwa Sepolia RPC URL copied.' });
            }}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-sm px-2 font-mono text-[11px] font-semibold text-text transition-colors hover:bg-surface"
          >
            <Copy className="h-3 w-3" aria-hidden="true" />
            <span>Copy RPC</span>
          </button>
        </div>
      </div>
    </ModalSheet>
  );
}
