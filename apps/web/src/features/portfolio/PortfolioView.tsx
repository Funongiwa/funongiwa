'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAppKit } from '@reown/appkit/react';
import { Bell, Compass, Wallet } from 'lucide-react';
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
  formatWeiAsUsd,
  ModalSheet,
  Stat,
  Tabs,
  TokenAvatar,
} from '@funongiwa/ui';
import { getPortfolio, getTokenDetail, subscribeNotifications } from '../../lib/api.js';
import { EXPECTED_CHAIN_ID, getExpectedChain } from '../../lib/chain.js';
import { ensureAuthorizedWallet } from '../../lib/walletAuth.js';
import { useEthUsdPrice } from '../../hooks/useEthUsdPrice.js';
import { useToast } from '../../components/Providers.js';

export function PortfolioView({ locale }: { locale: string }) {
  const t = useTranslations('portfolio');
  const { open } = useAppKit();
  const { address, connector } = useAccount();
  const publicClient = usePublicClient({ chainId: EXPECTED_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { ethUsd } = useEthUsdPrice();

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

  const openConnect = () => {
    void open({ view: 'Connect' });
  };

  const handleClaimAll = async () => {
    if (!address || !publicClient || !data) return;
    setClaimingAll(true);
    let claimedCount = 0;
    try {
      const activeAccount = await ensureAuthorizedWallet(connector, address, getExpectedChain());
      for (const h of data.holdings) {
        if (BigInt(h.claimableRewardsWei) === 0n) continue;
        const detail = await getTokenDetail(h.token.address);
        const rewardsAddr = detail.contracts.rewards as `0x${string}`;
        await publicClient.simulateContract({
          address: rewardsAddr,
          abi: holderRewardsAbi,
          functionName: 'claim',
          account: activeAccount,
        });
        const hash = await writeContractAsync({
          address: rewardsAddr,
          abi: holderRewardsAbi,
          functionName: 'claim',
          account: activeAccount,
          chainId: EXPECTED_CHAIN_ID,
        });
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

  return (
    <div className="flex flex-col gap-5">
      <div className="tile-hero-pattern-ink rounded-lg border border-border bg-ink px-5 py-5 text-cloud md:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-cloud md:text-3xl">
              {t('title')}
            </h1>
            <p className="mt-1 text-sm text-[#C4CEDD]">{t('subtitle')}</p>
          </div>
          {address ? (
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
          ) : null}
        </div>
      </div>

      {!address ? (
        <EmptyState
          title={t('connectTitle')}
          message={t('connectEmpty')}
          action={
            <>
              <Button variant="primary" size="lg" onClick={openConnect}>
                <Wallet className="h-4 w-4" aria-hidden="true" />
                <span>{t('connectBtn')}</span>
              </Button>
              <Link href={`/${locale}`}>
                <Button variant="secondary" size="lg">
                  <Compass className="h-4 w-4" aria-hidden="true" />
                  <span>{t('browseLaunches')}</span>
                </Button>
              </Link>
            </>
          }
        />
      ) : (
        <>
          <Card className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md bg-surface-2/80 p-3.5">
              <Stat
                label={t('totalValue')}
                value={
                  formatWeiAsUsd(data?.totalValueWei ?? '0', ethUsd) ??
                  `${formatEth(data?.totalValueWei ?? '0')} ETH`
                }
                subtext={
                  formatWeiAsUsd(data?.totalValueWei ?? '0', ethUsd)
                    ? `${formatEth(data?.totalValueWei ?? '0')} ETH`
                    : undefined
                }
              />
            </div>
            <div className="rounded-md border border-highlight/35 bg-highlight/15 p-3.5">
              <Stat
                label={t('redeemableFloor')}
                value={
                  formatWeiAsUsd(data?.totalRedeemableWei ?? '0', ethUsd) ??
                  `${formatEth(data?.totalRedeemableWei ?? '0')} ETH`
                }
                subtext={
                  formatWeiAsUsd(data?.totalRedeemableWei ?? '0', ethUsd)
                    ? `${formatEth(data?.totalRedeemableWei ?? '0')} ETH`
                    : undefined
                }
              />
            </div>
            <div className="rounded-md border border-primary/35 bg-primary/15 p-3.5">
              <Stat
                label={t('claimableRewards')}
                value={
                  formatWeiAsUsd(data?.totalClaimableRewardsWei ?? '0', ethUsd) ??
                  `${formatEth(data?.totalClaimableRewardsWei ?? '0')} ETH`
                }
                subtext={
                  formatWeiAsUsd(data?.totalClaimableRewardsWei ?? '0', ethUsd)
                    ? `${formatEth(data?.totalClaimableRewardsWei ?? '0')} ETH`
                    : undefined
                }
              />
            </div>
          </Card>

          <Card padded={false}>
            <div className="px-3.5 pt-1">
              <Tabs
                ariaLabel={t('tabsAria')}
                activeId={tab}
                onChange={setTab}
                className="border-b-0"
                items={[
                  { id: 'holdings', label: t('tabHoldings') },
                  { id: 'rewards', label: t('tabRewards') },
                  { id: 'activity', label: t('tabActivity') },
                ]}
              />
            </div>
          </Card>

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
                    interactive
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
                        size={42}
                      />
                      <div>
                        <p className="font-display text-sm font-extrabold text-text">
                          {h.token.name}
                        </p>
                        <p className="font-mono text-xs text-muted">
                          {formatTokenCompact(h.balance, locale === 'ko' ? 'ko' : 'en')} $
                          {h.token.symbol}
                        </p>
                      </div>
                    </Link>
                    <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums">
                      <span>
                        {t('valueLabel', { eth: formatEth(h.valueWei) })}
                        {formatWeiAsUsd(h.valueWei, ethUsd)
                          ? ` (${formatWeiAsUsd(h.valueWei, ethUsd)})`
                          : ''}
                      </span>
                      <span>
                        {t('floorLabel', { eth: formatEth(h.redeemableWei) })}
                        {formatWeiAsUsd(h.redeemableWei, ethUsd)
                          ? ` (${formatWeiAsUsd(h.redeemableWei, ethUsd)})`
                          : ''}
                      </span>
                      <span>
                        {t('rewardsLabel', { eth: formatEth(h.claimableRewardsWei) })}
                        {formatWeiAsUsd(h.claimableRewardsWei, ethUsd)
                          ? ` (${formatWeiAsUsd(h.claimableRewardsWei, ethUsd)})`
                          : ''}
                      </span>
                      {h.alert ? <Badge tone="warning">{h.alert}</Badge> : null}
                    </div>
                  </Card>
                ))}
              </div>
            )
          ) : tab === 'rewards' ? (
            <EmptyState message={t('rewardsInfo', { pct: PARAMS.FEE_SPLIT_HOLDERS_BPS / 100 })} />
          ) : (
            <Card>
              <ActivityFeed
                items={data?.recentActivity ?? []}
                explorerBaseUrl={explorerUrl}
                locale={locale === 'ko' ? 'ko' : 'en'}
                ethUsd={ethUsd}
              />
            </Card>
          )}
        </>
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
              className="h-[44px] rounded-md border border-border bg-bg px-3 text-sm text-text"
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
