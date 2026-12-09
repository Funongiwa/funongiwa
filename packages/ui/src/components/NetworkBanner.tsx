import { AlertTriangle, WifiOff } from 'lucide-react';
import { Button } from './Button.js';
import { ModalSheet } from './ModalSheet.js';

export interface NetworkBannerProps {
  wrongNetwork: boolean;
  expectedChainName: string;
  expectedChainId: number;
  onSwitchNetwork?: () => void;
  onDisconnect?: () => void;
  errorMessage?: string | null;
  switching?: boolean;
  rpcDegraded?: boolean;
}

export function NetworkBanner({
  wrongNetwork,
  expectedChainName,
  expectedChainId,
  onSwitchNetwork,
  onDisconnect,
  errorMessage = null,
  switching = false,
  rpcDegraded = false,
}: NetworkBannerProps) {
  return (
    <>
      {rpcDegraded ? (
        <div
          role="status"
          className="flex items-center justify-center gap-2 border-b border-warning/40 bg-warning/15 px-4 py-2 text-xs font-medium text-warning-text"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>RPC response is degraded. Quotes and balances may be delayed.</span>
        </div>
      ) : null}

      <ModalSheet
        open={wrongNetwork}
        blocking
        zIndexClass="z-blocker"
        title="Wrong network connected"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-md border border-warning/40 bg-warning/15 p-3 text-sm text-warning-text">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p>
              Switch your wallet to the verified <strong>{expectedChainName}</strong> network (Chain
              ID <span className="font-mono">{expectedChainId}</span>) before continuing.
            </p>
          </div>
          {errorMessage ? (
            <p
              role="alert"
              className="rounded-md border border-danger/40 bg-danger/15 p-3 text-xs text-danger-text"
            >
              {errorMessage}
            </p>
          ) : null}
          <div className="flex flex-col gap-2">
            {onSwitchNetwork ? (
              <Button variant="primary" size="lg" loading={switching} onClick={onSwitchNetwork}>
                Switch to {expectedChainName}
              </Button>
            ) : null}
            {onDisconnect ? (
              <Button variant="secondary" size="md" onClick={onDisconnect}>
                Disconnect wallet
              </Button>
            ) : null}
          </div>
        </div>
      </ModalSheet>
    </>
  );
}
