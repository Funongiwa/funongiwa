'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAppKit } from '@reown/appkit/react';
import { Rocket, Wallet } from 'lucide-react';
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
  formatWeiAsUsd,
  HealthMeter,
  ModalSheet,
  Stat,
  TokenAvatar,
} from '@funongiwa/ui';
import { getCreatorDashboard, getTokenDetail } from '../../lib/api.js';
import { EXPECTED_CHAIN_ID, getActiveDeployment, getExpectedChain } from '../../lib/chain.js';
import { ensureAuthorizedWallet } from '../../lib/walletAuth.js';
import { useEthUsdPrice } from '../../hooks/useEthUsdPrice.js';
import { useToast } from '../../components/Providers.js';

export function CreatorView({ locale }: { locale: string }) {
  const t = useTranslations('creator');
  const uiLocale: 'en' | 'ko' = locale === 'ko' ? 'ko' : 'en';
  const { open } = useAppKit();
  const { address, connector } = useAccount();
  const publicClient = usePublicClient({ chainId: EXPECTED_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { ethUsd } = useEthUsdPrice();
  const deployment = getActiveDeployment();
  const expectedChain = getExpectedChain();

  const [busyToken, setBusyToken] = useState<string | null>(null);
  const [topUpToken, setTopUpToken] = useState<{ address: string; symbol: string } | null>(null);
  const [topUpEth, setTopUpEth] = useState(() => formatEth(PARAMS.SEED_TIER_STANDARD));

  const { data } = useQuery({
    queryKey: ['creator-dashboard', address],
    queryFn: () => getCreatorDashboard(address!),
    enabled: Boolean(address),
  });

  const openConnect = () => {
    void open({ view: 'Connect' });
  };

  const handleClaimCreator = async (tokenAddress: string) => {
    if (!address || !publicClient || !deployment) return;
    setBusyToken(tokenAddress);
    try {
      const activeAccount = await ensureAuthorizedWallet(connector, address, expectedChain);
      const splitterAddr = deployment.feeSplitter as `0x${string}`;
      await publicClient.simulateContract({
        address: splitterAddr,
        abi: feeSplitterAbi,
        functionName: 'claimCreator',
        args: [tokenAddress as `0x${string}`],
        account: activeAccount,
      });
      const hash = await writeContractAsync({
        address: splitterAddr,
        abi: feeSplitterAbi,
        functionName: 'claimCreator',
        args: [tokenAddress as `0x${string}`],
        account: activeAccount,
        chainId: EXPECTED_CHAIN_ID,
      });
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
      const activeAccount = await ensureAuthorizedWallet(connector, address, expectedChain);
      const vaultAddr = detail.contracts.vault as `0x${string}`;
      const topUpValue = parseEther(topUpEth);
      await publicClient.simulateContract({
        address: vaultAddr,
        abi: floorVaultAbi,
        functionName: 'topUp',
        value: topUpValue,
        account: activeAccount,
      });
      const hash = await writeContractAsync({
        address: vaultAddr,
        abi: floorVaultAbi,
        functionName: 'topUp',
        value: topUpValue,
        account: activeAccount,
        chainId: EXPECTED_CHAIN_ID,
      });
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
          <Link href={`/${locale}/create`} className="shrink-0">
            <Button variant="primary" size="md">
              <Rocket className="h-4 w-4" aria-hidden="true" />
              <span>{address ? t('launchAnother') : t('launchToken')}</span>
            </Button>
          </Link>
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
              <Link href={`/${locale}/create`}>
                <Button variant="secondary" size="lg">
                  <Rocket className="h-4 w-4" aria-hidden="true" />
                  <span>{t('launchToken')}</span>
                </Button>
              </Link>
            </>
          }
        />
      ) : (
        <>
          <Card className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-primary/35 bg-primary/15 p-3.5">
              <Stat
                label={t('claimableEarnings')}
                value={
                  formatWeiAsUsd(data?.totalClaimableWei ?? '0', ethUsd) ??
                  `${formatEth(data?.totalClaimableWei ?? '0')} ETH`
                }
                subtext={
                  formatWeiAsUsd(data?.totalClaimableWei ?? '0', ethUsd)
                    ? `${formatEth(data?.totalClaimableWei ?? '0')} ETH`
                    : undefined
                }
              />
            </div>
            <div className="rounded-md bg-surface-2/80 p-3.5">
              <Stat
                label={t('totalEarned')}
                value={
                  formatWeiAsUsd(data?.totalEarnedWei ?? '0', ethUsd) ??
                  `${formatEth(data?.totalEarnedWei ?? '0')} ETH`
                }
                subtext={
                  formatWeiAsUsd(data?.totalEarnedWei ?? '0', ethUsd)
                    ? `${formatEth(data?.totalEarnedWei ?? '0')} ETH`
                    : undefined
                }
              />
            </div>
            <div className="rounded-md border border-highlight/35 bg-highlight/15 p-3.5">
              <Stat
                label={t('unearnedToVault')}
                value={
                  formatWeiAsUsd(data?.totalUnearnedToVaultWei ?? '0', ethUsd) ??
                  `${formatEth(data?.totalUnearnedToVaultWei ?? '0')} ETH`
                }
                subtext={
                  <>
                    {formatWeiAsUsd(data?.totalUnearnedToVaultWei ?? '0', ethUsd)
                      ? `${formatEth(data?.totalUnearnedToVaultWei ?? '0')} ETH · `
                      : ''}
                    {t('unearnedSubtext', {
                      days: PARAMS.RETENTION_WINDOW_DAYS,
                      maxPct: PARAMS.FEE_SPLIT_CREATOR_MAX_BPS / 100,
                    })}
                  </>
                }
              />
            </div>
          </Card>

          {!data || data.tokens.length === 0 ? (
            <EmptyState
              message={t('noTokens')}
              action={
                <Link href={`/${locale}/create`}>
                  <Button variant="primary">
                    <Rocket className="h-4 w-4" aria-hidden="true" />
                    <span>{t('launchToken')}</span>
                  </Button>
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
                      className="flex items-center gap-3 hover:underline"
                    >
                      <TokenAvatar
                        symbol={item.token.symbol}
                        name={item.token.name}
                        imageUrl={item.token.imageUrl}
                        size={40}
                      />
                      <div>
                        <span className="block font-display text-lg font-extrabold text-text">
                          {item.token.name}
                        </span>
                        <span className="font-mono text-xs text-muted">${item.token.symbol}</span>
                      </div>
                    </Link>
                    <div className="flex flex-wrap gap-2">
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

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div className="rounded-md bg-surface-2/80 p-3">
                      <Stat
                        label={t('statRetention', { days: PARAMS.RETENTION_WINDOW_DAYS })}
                        value={formatBpsPercent(item.retentionBps)}
                      />
                    </div>
                    <div className="rounded-md bg-surface-2/80 p-3">
                      <Stat
                        label={t('statFeeTier')}
                        value={formatBpsPercent(item.creatorFeeShareBps)}
                      />
                    </div>
                    <div className="rounded-md bg-surface-2/80 p-3">
                      <Stat
                        label={t('statVested')}
                        value={formatTokenCompact(item.vestedWei, uiLocale)}
                      />
                    </div>
                    <div className="rounded-md bg-surface-2/80 p-3">
                      <Stat
                        label={t('statUnvested')}
                        value={formatTokenCompact(item.unvestedWei, uiLocale)}
                      />
                    </div>
                  </div>

                  <HealthMeter state={item.healthState} daysToNext={item.daysToNextState} />
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      <ModalSheet
        open={Boolean(topUpToken)}
        onClose={() => setTopUpToken(null)}
        title={t('topUpTitle', { symbol: topUpToken?.symbol ?? '' })}
      >
        <div className="flex flex-col gap-4">
          <p className="text-xs leading-relaxed text-muted">
            {t('topUpDesc', { pct: PARAMS.TOPUP_RECOVER_BPS / 100 })}
          </p>
          <AmountInput
            id="topup-eth"
            label={t('topUpAmountLabel')}
            value={topUpEth}
            onChange={setTopUpEth}
            unit="ETH"
            quickChips={[
              {
                label: `${formatEth(PARAMS.MIN_SEED)} ETH`,
                value: formatEth(PARAMS.MIN_SEED),
              },
              {
                label: `${formatEth(PARAMS.SEED_TIER_STANDARD)} ETH`,
                value: formatEth(PARAMS.SEED_TIER_STANDARD),
              },
              {
                label: `${formatEth(PARAMS.SEED_TIER_DEEP)} ETH`,
                value: formatEth(PARAMS.SEED_TIER_DEEP),
              },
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
