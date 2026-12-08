'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { PARAMS } from '@funongiwa/config';
import { holderRewardsAbi } from '@funongiwa/sdk/abi';
import { decodeContractError } from '@funongiwa/sdk/errors';
import {
  ActivityFeed,
  Badge,
  Button,
  Card,
  EmptyState,
  FormField,
  formatEth,
  formatTokenCompact,
  ModalSheet,
  Stat,
  Tabs,
  TokenAvatar,
} from '@funongiwa/ui';
import { getPortfolio, getTokenDetail, subscribeNotifications } from '../../lib/api.js';
import { getExpectedChain } from '../../lib/chain.js';
import { useToast } from '../../components/Providers.js';

export function PortfolioView({ locale }: { locale: string }) {
  const t = useTranslations('portfolio');
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<'holdings' | 'rewards' | 'activity'>('holdings');
  const [claimingAll, setClaimingAll] = useState(false);
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [channel, setChannel] = useState<'telegram' | 'email'>('telegram');
  const [target, setTarget] = useState('');
  const [savingAlert, setSavingAlert] = useState(false);

  const explorerUrl =
    getExpectedChain().blockExplorers?.default.url ?? 'https://sepolia-explorer.giwa.io';

  const { data } = useQuery({
    queryKey: ['portfolio', address],
    queryFn: () => getPortfolio(address!),
    enabled: Boolean(address),
  });

  const handleClaimAll = async () => {
    if (!address || !publicClient || !data) return;
    setClaimingAll(true);
    let claimedCount = 0;
    try {
      for (const h of data.holdings) {
        if (BigInt(h.claimableRewardsWei) === 0n) continue;
        const detail = await getTokenDetail(h.token.address);
        const { request } = await publicClient.simulateContract({
          address: detail.contracts.rewards as `0x${string}`,
          abi: holderRewardsAbi,
          functionName: 'claim',
          account: address,
        });
        const hash = await writeContractAsync(request);
        await publicClient.waitForTransactionReceipt({ hash });
        claimedCount += 1;
      }
      if (claimedCount > 0) {
        pushToast({ kind: 'success', message: t('toastClaimed', { count: claimedCount }) });
        void queryClient.invalidateQueries({ queryKey: ['portfolio', address] });
      }
    } catch (err) {
      const decoded = decodeContractError(err, [holderRewardsAbi]);
      pushToast({ kind: 'error', message: decoded.errorName ?? t('toastClaimFailed') });
    } finally {
      setClaimingAll(false);
    }
  };

  const handleSubscribe = async () => {
    if (!address || !target.trim()) return;
    setSavingAlert(true);
    try {
      await subscribeNotifications({
        account: address,
        channel,
        target: target.trim(),
        categories: ['graduation', 'health', 'buyback'],
      });
      pushToast({ kind: 'success', message: t('toastAlertSaved') });
      setAlertModalOpen(false);
      setTarget('');
    } catch {
      pushToast({ kind: 'error', message: t('toastAlertFailed') });
    } finally {
      setSavingAlert(false);
    }
  };

  if (!address) {
    return <EmptyState message={t('connectEmpty')} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Stat label={t('totalValue')} value={`${formatEth(data?.totalValueWei ?? '0')} ETH`} />
          <Stat
            label={t('redeemableFloor')}
            value={`${formatEth(data?.totalRedeemableWei ?? '0')} ETH`}
          />
          <Stat
            label={t('claimableRewards')}
            value={`${formatEth(data?.totalClaimableRewardsWei ?? '0')} ETH`}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="md" onClick={() => setAlertModalOpen(true)}>
            <Bell className="h-4 w-4" aria-hidden="true" />
            <span>{t('alertsBtn')}</span>
          </Button>
          <Button
            variant="primary"
            size="md"
            loading={claimingAll}
            disabled={BigInt(data?.totalClaimableRewardsWei ?? '0') === 0n}
            onClick={() => void handleClaimAll()}
          >
            {t('claimAllBtn')}
          </Button>
        </div>
      </Card>

      <Tabs
        ariaLabel={t('tabsAria')}
        activeId={tab}
        onChange={setTab}
        items={[
          { id: 'holdings', label: t('tabHoldings') },
          { id: 'rewards', label: t('tabRewards') },
          { id: 'activity', label: t('tabActivity') },
        ]}
      />

      {tab === 'holdings' ? (
        !data || data.holdings.length === 0 ? (
          <EmptyState
            message={t('noHoldings')}
            action={
              <Link href={`/${locale}`}>
                <Button variant="primary">{t('browseLaunches')}</Button>
              </Link>
            }
          />
        ) : (
          <div className="flex flex-col gap-3">
            {data.holdings.map((h) => (
              <Card
                key={h.token.address}
                className="flex flex-wrap items-center justify-between gap-4"
              >
                <Link
                  href={`/${locale}/token/${h.token.address}`}
                  className="flex items-center gap-3"
                >
                  <TokenAvatar
                    symbol={h.token.symbol}
                    name={h.token.name}
                    imageUrl={h.token.imageUrl}
                    size={40}
                  />
                  <div>
                    <p className="font-display text-sm font-extrabold text-text">{h.token.name}</p>
                    <p className="font-mono text-xs text-muted">
                      {formatTokenCompact(h.balance, locale === 'ko' ? 'ko' : 'en')} $
                      {h.token.symbol}
                    </p>
                  </div>
                </Link>
                <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums">
                  <span>{t('valueLabel', { eth: formatEth(h.valueWei) })}</span>
                  <span>{t('floorLabel', { eth: formatEth(h.redeemableWei) })}</span>
                  <span>{t('rewardsLabel', { eth: formatEth(h.claimableRewardsWei) })}</span>
                  {h.alert ? <Badge tone="warning">{h.alert}</Badge> : null}
                </div>
              </Card>
            ))}
          </div>
        )
      ) : tab === 'rewards' ? (
        <EmptyState message={t('rewardsInfo', { pct: PARAMS.FEE_SPLIT_HOLDERS_BPS / 100 })} />
      ) : (
        <ActivityFeed
          items={data?.recentActivity ?? []}
          explorerBaseUrl={explorerUrl}
          locale={locale === 'ko' ? 'ko' : 'en'}
        />
      )}

      <ModalSheet
        open={alertModalOpen}
        onClose={() => setAlertModalOpen(false)}
        title={t('alertsTitle')}
      >
        <div className="flex flex-col gap-4">
          <div className="flex gap-2">
            <Button
              variant={channel === 'telegram' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setChannel('telegram')}
            >
              {t('channelTelegram')}
            </Button>
            <Button
              variant={channel === 'email' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setChannel('email')}
            >
              {t('channelEmail')}
            </Button>
          </div>
          <FormField
            id="alert-target"
            label={channel === 'telegram' ? t('telegramLabel') : t('emailLabel')}
          >
            <input
              id="alert-target"
              type={channel === 'email' ? 'email' : 'text'}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder={channel === 'telegram' ? '@username' : 'you@example.com'}
              className="h-[44px] rounded-sm border border-border bg-surface px-3 text-sm text-text"
            />
          </FormField>
          <Button
            variant="primary"
            size="lg"
            loading={savingAlert}
            disabled={!target.trim()}
            onClick={() => void handleSubscribe()}
          >
            {t('subscribeBtn')}
          </Button>
        </div>
      </ModalSheet>
    </div>
  );
}
