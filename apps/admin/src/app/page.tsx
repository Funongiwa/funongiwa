'use client';

import { useState } from 'react';
import { getDeployment, PARAMS } from '@funongiwa/config';
import type { ModerationItem } from '@funongiwa/sdk/types';
import { Badge, Button, Card, FormField, formatEth, Wordmark } from '@funongiwa/ui';

const API_URL = process.env['NEXT_PUBLIC_API_URL'] ?? 'http://127.0.0.1:4000';
const CHAIN_ID = Number(process.env['NEXT_PUBLIC_CHAIN_ID'] ?? '31337');

export default function AdminDashboardPage() {
  const deployment = getDeployment(CHAIN_ID);
  const [secret, setSecret] = useState('');
  const [wallet, setWallet] = useState('');
  const [tokenAddr, setTokenAddr] = useState('');
  const [reason, setReason] = useState('');
  const [items, setItems] = useState<ModerationItem[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadQueue = async () => {
    setStatusMsg(null);
    const res = await fetch(`${API_URL}/v1/admin/moderation`, {
      headers: {
        'x-admin-secret': secret,
        ...(wallet ? { 'x-admin-wallet': wallet } : {}),
      },
    });
    if (!res.ok) {
      setStatusMsg('Authentication failed or API unreachable.');
      return;
    }
    setItems((await res.json()) as ModerationItem[]);
  };

  const applyModeration = async (status: 'hidden' | 'visible') => {
    setStatusMsg(null);
    const res = await fetch(`${API_URL}/v1/admin/moderation/${tokenAddr}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-admin-secret': secret,
        ...(wallet ? { 'x-admin-wallet': wallet } : {}),
      },
      body: JSON.stringify({
        status,
        reason: status === 'hidden' ? reason || 'Moderation policy' : null,
        updatedBy: wallet || 'admin',
      }),
    });
    if (!res.ok) {
      setStatusMsg('Failed to update moderation status.');
      return;
    }
    setStatusMsg(`Updated ${tokenAddr} to ${status}.`);
    await loadQueue();
  };

  return (
    <div>
      <div className="flex h-1 w-full" aria-hidden="true">
        <span className="flex-1 bg-celadon" />
        <span className="flex-1 bg-coral" />
        <span className="flex-1 bg-sun" />
      </div>
      <div className="mx-auto flex max-w-content flex-col gap-6 px-4 py-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <Wordmark />
            <Badge tone="danger">Admin</Badge>
          </div>
          <p className="text-xs text-muted">
            Frontend moderation only — admin has zero access to contracts or user funds.
          </p>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="flex flex-col gap-4 lg:col-span-7">
            <h1 className="font-display text-xl font-extrabold text-text">Moderation queue</h1>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField id="admin-secret" label="Admin auth secret">
                <input
                  id="admin-secret"
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  className="h-[44px] rounded-sm border border-border bg-surface px-3 font-mono text-xs text-text"
                />
              </FormField>
              <FormField id="admin-wallet" label="Allow-listed operator wallet">
                <input
                  id="admin-wallet"
                  value={wallet}
                  onChange={(e) => setWallet(e.target.value)}
                  placeholder="0x..."
                  className="h-[44px] rounded-sm border border-border bg-surface px-3 font-mono text-xs text-text"
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField id="mod-token" label="Token address">
                <input
                  id="mod-token"
                  value={tokenAddr}
                  onChange={(e) => setTokenAddr(e.target.value)}
                  placeholder="0x..."
                  className="h-[44px] rounded-sm border border-border bg-surface px-3 font-mono text-xs text-text"
                />
              </FormField>
              <FormField id="mod-reason" label="Reason">
                <input
                  id="mod-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Illegal imagery / impersonation"
                  className="h-[44px] rounded-sm border border-border bg-surface px-3 text-xs text-text"
                />
              </FormField>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={loadQueue}>
                Load moderation list
              </Button>
              <Button
                variant="destructive"
                disabled={!tokenAddr}
                onClick={() => applyModeration('hidden')}
              >
                Hide token
              </Button>
              <Button
                variant="primary"
                disabled={!tokenAddr}
                onClick={() => applyModeration('visible')}
              >
                Restore token
              </Button>
            </div>

            {statusMsg ? <p className="text-xs font-medium text-muted">{statusMsg}</p> : null}

            <ul className="divide-y divide-border rounded-md border border-border">
              {items.length === 0 ? (
                <li className="p-3 text-xs text-muted">No moderated tokens loaded.</li>
              ) : (
                items.map((m) => (
                  <li key={m.token} className="flex items-center justify-between gap-3 p-3 text-xs">
                    <div>
                      <p className="font-mono text-text">{m.token}</p>
                      <p className="text-muted">{m.reason ?? 'No reason'}</p>
                    </div>
                    <Badge tone={m.status === 'hidden' ? 'danger' : 'success'}>{m.status}</Badge>
                  </li>
                ))
              )}
            </ul>
          </Card>

          <div className="flex flex-col gap-6 lg:col-span-5">
            <Card className="flex flex-col gap-3">
              <h2 className="font-display text-lg font-extrabold text-text">
                Read-only on-chain parameters (v{PARAMS.PARAMS_VERSION})
              </h2>
              <dl className="grid grid-cols-2 gap-y-2 text-xs">
                <dt className="text-muted">Chain ID</dt>
                <dd className="text-right font-mono text-text">{CHAIN_ID}</dd>
                <dt className="text-muted">Timelock delay</dt>
                <dd className="text-right font-mono text-text">
                  {PARAMS.TIMELOCK_DELAY / 3600} hours
                </dd>
                <dt className="text-muted">Graduation raise</dt>
                <dd className="text-right font-mono text-text">
                  {formatEth(PARAMS.GRAD_RAISE)} ETH
                </dd>
                <dt className="text-muted">Min seed</dt>
                <dd className="text-right font-mono text-text">{formatEth(PARAMS.MIN_SEED)} ETH</dd>
                <dt className="text-muted">Timelock</dt>
                <dd className="truncate text-right font-mono text-text">
                  {deployment?.timelock ?? 'Unset'}
                </dd>
                <dt className="text-muted">ProtocolConfig</dt>
                <dd className="truncate text-right font-mono text-text">
                  {deployment?.protocolConfig ?? 'Unset'}
                </dd>
                <dt className="text-muted">LaunchFactory</dt>
                <dd className="truncate text-right font-mono text-text">
                  {deployment?.factory ?? 'Unset'}
                </dd>
              </dl>
            </Card>

            <Card className="flex flex-col gap-2">
              <h2 className="font-display text-lg font-extrabold text-text">Monitoring</h2>
              <p className="text-xs text-muted">
                Grafana dashboard manifest:{' '}
                <code className="font-mono">ops/grafana/dashboard.json</code>
              </p>
              <p className="text-xs text-muted">
                Prometheus alert rules: <code className="font-mono">ops/alerts/rules.yml</code>
              </p>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
