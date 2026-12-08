'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { parseEther } from 'viem';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { PARAMS } from '@funongiwa/config';
import { feeSplitterAbi, floorVaultAbi } from '@funongiwa/sdk/abi';
import { decodeContractError } from '@funongiwa/sdk/errors';
import {
  AmountInput,
  Button,
  Card,
  EmptyState,
  formatBpsPercent,
  formatEth,
  formatTokenCompact,
  HealthMeter,
  ModalSheet,
  Stat,
} from '@funongiwa/ui';
import { getCreatorDashboard, getTokenDetail } from '../../lib/api.js';
import { getActiveDeployment } from '../../lib/chain.js';
import { useToast } from '../../components/Providers.js';

export function CreatorView({ locale }: { locale: string }) {
  const t = useTranslations('creator');
  const uiLocale: 'en' | 'ko' = locale === 'ko' ? 'ko' : 'en';
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const deployment = getActiveDeployment();

  const [busyToken, setBusyToken] = useState<string | null>(null);
  const [topUpToken, setTopUpToken] = useState<{ address: string; symbol: string } | null>(null);
  const [topUpEth, setTopUpEth] = useState('0.5');

  const { data } = useQuery({
    queryKey: ['creator-dashboard', address],
    queryFn: () => getCreatorDashboard(address!),
    enabled: Boolean(address),
  });

  const handleClaimCreator = async (tokenAddress: string) => {
    if (!address || !publicClient || !deployment) return;
    setBusyToken(tokenAddress);
    try {
      const { request } = await publicClient.simulateContract({
        address: deployment.feeSplitter as `0x${string}`,
        abi: feeSplitterAbi,
        functionName: 'claimCreator',
        args: [tokenAddress as `0x${string}`],
        account: address,
      });
      const hash = await writeContractAsync(request);
      pushToast({ kind: 'pending', message: t('toastClaiming') });
      await publicClient.waitForTransactionReceipt({ hash });
      pushToast({ kind: 'success', message: t('toastClaimed') });
      void queryClient.invalidateQueries({ queryKey: ['creator-dashboard', address] });
    } catch (err) {
      const decoded = decodeContractError(err, [feeSplitterAbi]);
      pushToast({ kind: 'error', message: decoded.errorName ?? t('toastClaimFailed') });
    } finally {
      setBusyToken(null);
    }
  };

  const handleTopUp = async () => {
    if (!address || !publicClient || !topUpToken) return;
    setBusyToken(topUpToken.address);
    try {
      const detail = await getTokenDetail(topUpToken.address);
      const { request } = await publicClient.simulateContract({
        address: detail.contracts.vault as `0x${string}`,
        abi: floorVaultAbi,
        functionName: 'topUp',
        value: parseEther(topUpEth),
        account: address,
      });
      const hash = await writeContractAsync(request);
      pushToast({ kind: 'pending', message: t('toastToppingUp', { symbol: topUpToken.symbol }) });
      await publicClient.waitForTransactionReceipt({ hash });
      pushToast({ kind: 'success', message: t('toastToppedUp', { eth: topUpEth }) });
      setTopUpToken(null);
      void queryClient.invalidateQueries({ queryKey: ['creator-dashboard', address] });
    } catch (err) {
      const decoded = decodeContractError(err, [floorVaultAbi]);
      pushToast({ kind: 'error', message: decoded.errorName ?? t('toastTopUpFailed') });
    } finally {
      setBusyToken(null);
    }
  };

  if (!address) {
    return <EmptyState message={t('connectEmpty')} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-extrabold text-text">{t('title')}</h1>
        <Link href={`/${locale}/create`}>
          <Button variant="primary">{t('launchAnother')}</Button>
        </Link>
      </div>

      <Card className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat
          label={t('claimableEarnings')}
          value={`${formatEth(data?.totalClaimableWei ?? '0')} ETH`}
        />
        <Stat label={t('totalEarned')} value={`${formatEth(data?.totalEarnedWei ?? '0')} ETH`} />
        <Stat
          label={t('unearnedToVault')}
          value={`${formatEth(data?.totalUnearnedToVaultWei ?? '0')} ETH`}
          subtext={t('unearnedSubtext', {
            days: PARAMS.RETENTION_WINDOW_DAYS,
            maxPct: PARAMS.FEE_SPLIT_CREATOR_MAX_BPS / 100,
          })}
        />
      </Card>

      {!data || data.tokens.length === 0 ? (
        <EmptyState
          message={t('noTokens')}
          action={
            <Link href={`/${locale}/create`}>
              <Button variant="primary">{t('launchToken')}</Button>
            </Link>
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          {data.tokens.map((item) => (
            <Card key={item.token.address} className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Link
                  href={`/${locale}/token/${item.token.address}`}
                  className="font-display text-lg font-extrabold text-text hover:underline"
                >
                  {item.token.name} (${item.token.symbol})
                </Link>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyToken === item.token.address}
                    onClick={() =>
                      setTopUpToken({ address: item.token.address, symbol: item.token.symbol })
                    }
                  >
                    {t('topUpFloor')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busyToken === item.token.address}
                    disabled={BigInt(item.accruedFeesWei) === 0n}
                    onClick={() => void handleClaimCreator(item.token.address)}
                  >
                    {t('claimEth', { eth: formatEth(item.accruedFeesWei) })}
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <Stat
                  label={t('statRetention', { days: PARAMS.RETENTION_WINDOW_DAYS })}
                  value={formatBpsPercent(item.retentionBps)}
                />
                <Stat label={t('statFeeTier')} value={formatBpsPercent(item.creatorFeeShareBps)} />
                <Stat
                  label={t('statVested')}
                  value={formatTokenCompact(item.vestedWei, uiLocale)}
                />
                <Stat
                  label={t('statUnvested')}
                  value={formatTokenCompact(item.unvestedWei, uiLocale)}
                />
              </div>

              <HealthMeter state={item.healthState} daysToNext={item.daysToNextState} />
            </Card>
          ))}
        </div>
      )}

      <ModalSheet
        open={Boolean(topUpToken)}
        onClose={() => setTopUpToken(null)}
        title={t('topUpTitle', { symbol: topUpToken?.symbol ?? '' })}
      >
        <div className="flex flex-col gap-4">
          <p className="text-xs text-muted">
            {t('topUpDesc', { pct: PARAMS.TOPUP_RECOVER_BPS / 100 })}
          </p>
          <AmountInput
            id="topup-eth"
            label={t('topUpAmountLabel')}
            value={topUpEth}
            onChange={setTopUpEth}
            unit="ETH"
            quickChips={[
              { label: '0.25 ETH', value: '0.25' },
              { label: '0.5 ETH', value: '0.5' },
              { label: '1 ETH', value: '1' },
            ]}
          />
          <Button
            variant="primary"
            size="lg"
            loading={Boolean(busyToken)}
            disabled={Number(topUpEth) <= 0}
            onClick={() => void handleTopUp()}
          >
            {t('confirmTopUp')}
          </Button>
        </div>
      </ModalSheet>
    </div>
  );
}
