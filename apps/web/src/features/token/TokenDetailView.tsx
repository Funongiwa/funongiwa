'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Copy, ExternalLink, ShieldAlert } from 'lucide-react';
import { formatUnits, parseEther, parseSignature } from 'viem';
import {
  useAccount,
  useBalance,
  usePublicClient,
  useReadContract,
  useSignTypedData,
  useWriteContract,
} from 'wagmi';
import { PARAMS } from '@funongiwa/config';
import {
  bondingCurveAbi,
  floorVaultAbi,
  healthMonitorAbi,
  launchTokenAbi,
  poolAbi,
} from '@funongiwa/sdk/abi';
import { decodeContractError } from '@funongiwa/sdk/errors';
import type { CandleInterval } from '@funongiwa/sdk/types';
import {
  ActivityFeed,
  Badge,
  BondingProgress,
  Button,
  Card,
  CreatorPanel,
  FloorPanel,
  formatBpsPercent,
  formatEth,
  formatTinyPriceEth,
  HealthMeter,
  HoldersBar,
  ModalSheet,
  Skeleton,
  Stat,
  Tabs,
  TokenAvatar,
  TradeBox,
  TrustBadge,
} from '@funongiwa/ui';
import {
  DEMO_TOKENS,
  getTokenActivity,
  getTokenCandles,
  getTokenDetail,
  getTokenHolders,
} from '../../lib/api.js';
import { getExpectedChain } from '../../lib/chain.js';
import { useTradeStore } from '../../store/tradeStore.js';
import { useTradeQuote } from '../../hooks/useTradeQuote.js';
import { useRealtimeSubscription } from '../../hooks/useRealtimeSubscription.js';
import { useToast } from '../../components/Providers.js';

const LazyPriceChart = dynamic(() => import('@funongiwa/ui').then((mod) => mod.PriceChart), {
  ssr: false,
  loading: () => <Skeleton className="h-[340px] w-full rounded-md" />,
});

export function TokenDetailView({ address, locale }: { address: string; locale: string }) {
  const tToken = useTranslations('token');
  const tFloor = useTranslations('floor');
  const tTrust = useTranslations('trust');
  const tHealth = useTranslations('health');
  const tDisclosure = useTranslations('disclosure');
  const tError = useTranslations('error');
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const { address: account } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const { signTypedDataAsync } = useSignTypedData();
  const expectedChain = getExpectedChain();
  const explorerUrl =
    expectedChain.blockExplorers?.default.url ?? 'https://sepolia-explorer.giwa.io';

  const [interval, setInterval] = useState<CandleInterval>('15m');
  const [infoTab, setInfoTab] = useState<'activity' | 'holders' | 'about'>('activity');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [disclosureOpen, setDisclosureOpen] = useState(false);

  const { side, sellVenue, amount, slippageBps, setSide, setSellVenue, setAmount, setSlippageBps } =
    useTradeStore();

  const normalizedAddr = address.toLowerCase();
  useRealtimeSubscription([`trades:${normalizedAddr}`, `token:${normalizedAddr}`], queryClient);

  const { data: token } = useQuery({
    queryKey: ['token', address],
    queryFn: async () => {
      try {
        return await getTokenDetail(address);
      } catch {
        return (
          DEMO_TOKENS.find((d) => d.address.toLowerCase() === address.toLowerCase()) ??
          DEMO_TOKENS[0]!
        );
      }
    },
    staleTime: 2000,
  });

  const { data: candles = [] } = useQuery({
    queryKey: ['candles', address, interval],
    queryFn: async () => {
      try {
        return await getTokenCandles(address, interval);
      } catch {
        const now = Math.floor(Date.now() / 1000);
        const base = Number(token?.lastPriceWei ?? '24000000000');
        return Array.from({ length: 12 }).map((_, idx) => {
          const p = Math.round(base * (0.9 + idx * 0.01));
          return {
            bucket: now - (12 - idx) * 900,
            open: String(p),
            high: String(Math.round(p * 1.03)),
            low: String(Math.round(p * 0.98)),
            close: String(Math.round(p * 1.015)),
            volumeEth: '250000000000000000',
            trades: 6 + idx,
          };
        });
      }
    },
    enabled: Boolean(token),
  });

  const { data: holders = [] } = useQuery({
    queryKey: ['holders', address],
    queryFn: async () => {
      try {
        return await getTokenHolders(address);
      } catch {
        return [
          {
            address: token?.contracts.pool ?? '0x5555555555555555555555555555555555555555',
            balance: PARAMS.POOL_TOKENS.toString(),
            shareBps: 1500,
            label: 'pool' as const,
            firstSeenAt: 1_764_000_000,
          },
          {
            address: token?.creator ?? '0x2222222222222222222222222222222222222222',
            balance: '20000000000000000000000000',
            shareBps: 200,
            label: 'creator' as const,
            firstSeenAt: 1_764_000_000,
          },
        ];
      }
    },
    enabled: Boolean(token),
  });

  const { data: activity = [] } = useQuery({
    queryKey: ['activity', address],
    queryFn: async () => {
      try {
        return await getTokenActivity(address);
      } catch {
        return [];
      }
    },
    enabled: Boolean(token),
  });

  const { data: ethBal } = useBalance({ address: account });
  const { data: tokBalRaw } = useReadContract({
    address: (token?.address ?? address) as `0x${string}`,
    abi: launchTokenAbi,
    functionName: 'balanceOf',
    args: account ? [account] : undefined,
    query: { enabled: Boolean(account && token) },
  });

  const activeToken = token ?? DEMO_TOKENS[0]!;
  const quote = useTradeQuote(activeToken, side, sellVenue, amount);

  // Preselect better sell route (Market vs Floor) once when entering Sell mode for a token
  // without overriding manual user clicks between Market and Floor (Section 12.9).
  const autoVenueKeyRef = useRef<string>('');
  useEffect(() => {
    if (side !== 'sell' || activeToken.phase !== 'graduated') {
      autoVenueKeyRef.current = '';
      return;
    }
    const m = Number(quote.marketQuoteEth);
    const f = Number(quote.floorQuoteEth);
    if (m <= 0 && f <= 0) return;
    const key = `${activeToken.address.toLowerCase()}:sell`;
    if (autoVenueKeyRef.current === key) return;
    autoVenueKeyRef.current = key;
    setSellVenue(f > m ? 'floor' : 'market');
  }, [
    side,
    activeToken.address,
    activeToken.phase,
    quote.marketQuoteEth,
    quote.floorQuoteEth,
    setSellVenue,
  ]);

  const executeTrade = async () => {
    if (!account || !publicClient) {
      pushToast({ kind: 'error', message: tToken('connectFirst') });
      return;
    }

    if (typeof window !== 'undefined' && !window.localStorage.getItem('fog-trade-disclosed')) {
      setDisclosureOpen(true);
      return;
    }

    setSubmitting(true);
    try {
      const minOut =
        (quote.expectedOutRaw * BigInt(PARAMS.BPS_DENOM - slippageBps)) / BigInt(PARAMS.BPS_DENOM);

      let txHash: `0x${string}` | undefined;
      if (side === 'buy') {
        const value = parseEther(amount);
        if (activeToken.phase === 'active') {
          const { request } = await publicClient.simulateContract({
            address: activeToken.contracts.curve as `0x${string}`,
            abi: bondingCurveAbi,
            functionName: 'buy',
            args: [minOut, account],
            value,
            account,
          });
          txHash = await writeContractAsync(request);
        } else {
          const { request } = await publicClient.simulateContract({
            address: activeToken.contracts.pool as `0x${string}`,
            abi: poolAbi,
            functionName: 'buy',
            args: [minOut, account],
            value,
            account,
          });
          txHash = await writeContractAsync(request);
        }
      } else if (sellVenue === 'floor' && activeToken.phase === 'graduated') {
        const { request } = await publicClient.simulateContract({
          address: activeToken.contracts.vault as `0x${string}`,
          abi: floorVaultAbi,
          functionName: 'redeem',
          args: [quote.parsedAmount, minOut, account],
          account,
        });
        txHash = await writeContractAsync(request);
      } else {
        // Section 10: Sign EIP-2612 permit and call sellWithPermit; fall back to exact approve + sell.
        const target =
          activeToken.phase === 'graduated'
            ? (activeToken.contracts.pool as `0x${string}`)
            : (activeToken.contracts.curve as `0x${string}`);
        const abi = activeToken.phase === 'graduated' ? poolAbi : bondingCurveAbi;

        let usedPermit = false;
        try {
          const nonce = await publicClient.readContract({
            address: activeToken.address as `0x${string}`,
            abi: launchTokenAbi,
            functionName: 'nonces',
            args: [account],
          });
          const deadline = BigInt(Math.floor(Date.now() / 1000) + 1200);
          const signature = await signTypedDataAsync({
            domain: {
              name: activeToken.name,
              version: '1',
              chainId: expectedChain.id,
              verifyingContract: activeToken.address as `0x${string}`,
            },
            types: {
              Permit: [
                { name: 'owner', type: 'address' },
                { name: 'spender', type: 'address' },
                { name: 'value', type: 'uint256' },
                { name: 'nonce', type: 'uint256' },
                { name: 'deadline', type: 'uint256' },
              ],
            },
            primaryType: 'Permit',
            message: {
              owner: account,
              spender: target,
              value: quote.parsedAmount,
              nonce,
              deadline,
            },
          });
          const sig = parseSignature(signature);
          const v = Number(sig.v ?? (sig.yParity === 0 ? 27 : 28));
          const { request: permitSellReq } = await publicClient.simulateContract({
            address: target,
            abi,
            functionName: 'sellWithPermit',
            args: [quote.parsedAmount, minOut, account, deadline, v, sig.r, sig.s],
            account,
          });
          txHash = await writeContractAsync(permitSellReq);
          usedPermit = true;
        } catch {
          usedPermit = false;
        }

        if (!usedPermit) {
          const { request: approveReq } = await publicClient.simulateContract({
            address: activeToken.address as `0x${string}`,
            abi: launchTokenAbi,
            functionName: 'approve',
            args: [target, quote.parsedAmount],
            account,
          });
          const approveTx = await writeContractAsync(approveReq);
          await publicClient.waitForTransactionReceipt({ hash: approveTx });

          const { request: sellReq } = await publicClient.simulateContract({
            address: target,
            abi,
            functionName: 'sell',
            args: [quote.parsedAmount, minOut, account],
            account,
          });
          txHash = await writeContractAsync(sellReq);
        }
      }

      if (!txHash) return;

      pushToast({
        kind: 'pending',
        message: tToken('txSubmitted'),
        txUrl: `${explorerUrl}/tx/${txHash}`,
      });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      pushToast({
        kind: 'success',
        message: tToken('txConfirmed'),
        txUrl: `${explorerUrl}/tx/${txHash}`,
      });
      setAmount('');
      void queryClient.invalidateQueries({ queryKey: ['token', address] });
      void queryClient.invalidateQueries({ queryKey: ['activity', address] });
    } catch (err) {
      const decoded = decodeContractError(err, [
        bondingCurveAbi,
        poolAbi,
        floorVaultAbi,
        healthMonitorAbi,
      ]);
      const key = decoded.i18nKey.replace('error.', '') as Parameters<typeof tError>[0];
      pushToast({ kind: 'error', message: tError(key) });
    } finally {
      setSubmitting(false);
    }
  };

  const claimWindDownPayout = async () => {
    if (!account || !publicClient || !tokBalRaw) return;
    setSubmitting(true);
    try {
      const { request } = await publicClient.simulateContract({
        address: activeToken.contracts.health as `0x${string}`,
        abi: healthMonitorAbi,
        functionName: 'claim',
        args: [tokBalRaw],
        account,
      });
      const txHash = await writeContractAsync(request);
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      pushToast({
        kind: 'success',
        message: tToken('payoutClaimed'),
        txUrl: `${explorerUrl}/tx/${txHash}`,
      });
    } catch (err) {
      const decoded = decodeContractError(err, [healthMonitorAbi]);
      const key = decoded.i18nKey.replace('error.', '') as Parameters<typeof tError>[0];
      pushToast({ kind: 'error', message: tError(key) });
    } finally {
      setSubmitting(false);
    }
  };

  const tradeBoxProps = {
    symbol: activeToken.symbol,
    phase: activeToken.phase,
    healthState: activeToken.healthState,
    side,
    onSideChange: setSide,
    sellVenue,
    onSellVenueChange: setSellVenue,
    amount,
    onAmountChange: setAmount,
    slippageBps,
    onSlippageChange: setSlippageBps,
    ethBalanceFormatted: ethBal ? formatEth(ethBal.value) : '0',
    tokenBalanceFormatted: tokBalRaw ? Number(formatUnits(tokBalRaw, 18)).toFixed(2) : '0',
    expectedOutFormatted: quote.expectedOutFormatted,
    marketQuoteEth: quote.marketQuoteEth,
    floorQuoteEth: quote.floorQuoteEth,
    floorCapLeftEth: quote.floorCapLeftEth,
    priceImpactBps: quote.priceImpactBps,
    feeSummary: quote.feeSummary,
    feeDetails: tToken('feeDetails', {
      baseFee: formatBpsPercent(PARAMS.FEE_BPS, 0),
      earlyFee: formatBpsPercent(PARAMS.EARLY_FEE_START_BPS, 0),
      minutes: PARAMS.EARLY_DURATION / 60,
    }),
    submitting,
    disabledReason:
      activeToken.healthState === 'WindDown' || activeToken.healthState === 'Closed'
        ? tToken('tradingClosed')
        : activeToken.phase === 'expired' && side === 'buy'
          ? tToken('expiredSellOnly')
          : null,
    onSubmit: executeTrade,
  };

  return (
    <div className="flex flex-col gap-4 pb-20 lg:pb-6">
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`/${locale}`}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-sm px-2 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{tToken('backToDiscover')}</span>
        </Link>
      </div>
      {activeToken.hidden ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-danger/40 bg-danger/15 p-4 text-sm text-danger-text"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">{tToken('hiddenTitle')}</p>
            <p className="text-xs">
              {tToken('hiddenBody', {
                reason: activeToken.hiddenReason ?? tToken('defaultHiddenReason'),
              })}
            </p>
          </div>
        </div>
      ) : null}

      {activeToken.healthState === 'Watch' || activeToken.healthState === 'Warning' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/15 p-4 text-sm text-warning-text">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              {activeToken.healthState === 'Watch'
                ? tHealth('watch')
                : tHealth('warning', { days: activeToken.health.daysToNextState ?? 14 })}
            </span>
          </div>
        </div>
      ) : null}

      {activeToken.healthState === 'WindDown' ||
      activeToken.healthState === 'Closed' ||
      activeToken.healthState === 'Expired' ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/40 bg-danger/15 p-4 text-sm text-danger-text">
          <span>{tHealth('winddown')}</span>
          <Button variant="primary" size="sm" loading={submitting} onClick={claimWindDownPayout}>
            {tToken('claimPayout')}
          </Button>
        </div>
      ) : null}

      {/* Compact uniform header Card */}
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <TokenAvatar
            symbol={activeToken.symbol}
            name={activeToken.name}
            imageUrl={activeToken.imageUrl}
            size={48}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="truncate font-display text-2xl font-extrabold text-text md:text-3xl">
                {activeToken.name}
              </h1>
              <span className="font-mono text-sm font-semibold text-muted">
                ${activeToken.symbol}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <TrustBadge
                grade={activeToken.trustGrade}
                score={activeToken.trustScore}
                breakdown={activeToken.trust}
              />
              <HealthMeter state={activeToken.healthState} compact />
              {activeToken.phase === 'graduated' ? (
                <Badge tone="info">{tToken('officialPool')}</Badge>
              ) : (
                <Badge tone="neutral">{tToken('bondingCurve')}</Badge>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(activeToken.address);
              pushToast({ kind: 'success', message: tToken('addressCopied') });
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-surface-2 px-3 font-mono text-xs font-medium text-text transition-colors hover:border-text/30"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {activeToken.address.slice(0, 6)}…{activeToken.address.slice(-4)}
            </span>
          </button>
          <a
            href={`${explorerUrl}/address/${activeToken.address}`}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-surface px-3 font-mono text-xs font-medium text-text transition-colors hover:bg-surface-2"
          >
            <span>{tToken('explorer')}</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </Card>

      {/* Main 2-column layout (md two cols, lg sticky trade box) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-8">
          <Card className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat
                label={tToken('statPrice')}
                value={`${formatTinyPriceEth(activeToken.lastPriceWei)} ETH`}
              />
              <Stat label={tToken('statFdv')} value={`${formatEth(activeToken.fdvWei)} ETH`} />
              <Stat
                label={tToken('statChange24h')}
                value={`${activeToken.priceChange24hBps >= 0 ? '+' : ''}${formatBpsPercent(activeToken.priceChange24hBps)}`}
              />
              <Stat
                label={tToken('statVolume24h')}
                value={`${formatEth(activeToken.volume24h)} ETH`}
              />
            </div>

            <LazyPriceChart candles={candles} interval={interval} onIntervalChange={setInterval} />

            {activeToken.phase === 'active' ? (
              <BondingProgress
                ethReserveWei={activeToken.ethReserve}
                progressBps={activeToken.bondingProgressBps}
              />
            ) : null}
          </Card>

          {/* Activity | Holders | About Tabs */}
          <Card className="flex flex-col gap-4">
            <Tabs
              ariaLabel={tToken('tabsAria')}
              activeId={infoTab}
              onChange={setInfoTab}
              items={[
                { id: 'activity', label: tToken('tabActivity') },
                { id: 'holders', label: tToken('tabHolders') },
                { id: 'about', label: tToken('tabAbout') },
              ]}
            />

            {infoTab === 'activity' ? (
              <ActivityFeed
                items={activity}
                explorerBaseUrl={explorerUrl}
                locale={locale === 'ko' ? 'ko' : 'en'}
              />
            ) : infoTab === 'holders' ? (
              <HoldersBar holders={holders} />
            ) : (
              <div className="flex flex-col gap-3 text-sm text-muted">
                <p className="text-text">{activeToken.description ?? tToken('noDescription')}</p>
                <div className="grid grid-cols-1 gap-2 rounded-md border border-border bg-surface-2 p-3 font-mono text-xs sm:grid-cols-2">
                  <div>Token: {activeToken.address}</div>
                  <div>Curve: {activeToken.contracts.curve}</div>
                  <div>Pool: {activeToken.contracts.pool}</div>
                  <div>FloorVault: {activeToken.contracts.vault}</div>
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* Sticky Trade Box on lg+ */}
        <aside className="hidden lg:col-span-4 lg:block">
          <div className="sticky top-[72px]">
            <TradeBox {...tradeBoxProps} />
          </div>
        </aside>
      </div>

      {/* Floor | Creator | Trust Breakdown Panels */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <FloorPanel
          graduated={activeToken.phase === 'graduated'}
          seedWei={activeToken.seedWei}
          vaultEthWei={activeToken.floor.vaultEth}
          floorPriceWei={activeToken.floor.floorPriceWei}
          floorRatioBps={activeToken.floor.floorRatioBps}
          dailyCapLeftWei={activeToken.floor.dailyCapLeftWei}
          title={tFloor('title')}
          explainer={tFloor('explainer')}
          helpHref={`/${locale}/help`}
          onRedeemClick={() => {
            setSide('sell');
            setSellVenue('floor');
            setMobileSheetOpen(true);
          }}
        />

        <CreatorPanel
          creatorAddress={activeToken.creatorPanel.address}
          displayName={activeToken.creatorPanel.displayName}
          seedTier={activeToken.creatorPanel.seedTier}
          vestingTotalWei={activeToken.vesting.totalWei}
          vestingReleasedWei={activeToken.vesting.releasedWei}
          holdingsWei={activeToken.creatorPanel.holdingsWei}
          retentionBps={activeToken.creatorPanel.retentionBps}
          creatorFeeShareBps={activeToken.creatorPanel.creatorFeeShareBps}
        />

        <Card className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-extrabold text-text">{tTrust('title')}</h3>
            <TrustBadge
              grade={activeToken.trustGrade}
              score={activeToken.trustScore}
              breakdown={activeToken.trust}
            />
          </div>
          <HealthMeter
            state={activeToken.healthState}
            daysToNext={activeToken.health.daysToNextState}
          />
          <div className="flex flex-col gap-2.5 text-xs">
            {[
              {
                label: tToken('trustFloorRatio'),
                val: activeToken.trust.components.floorRatio,
                max: 25,
                bar: 'bg-sun',
              },
              {
                label: tToken('trustRetention'),
                val: activeToken.trust.components.retention,
                max: 20,
                bar: 'bg-celadon',
              },
              {
                label: tToken('trustSeedTier'),
                val: activeToken.trust.components.seedTier,
                max: 15,
                bar: 'bg-sun',
              },
              {
                label: tToken('trustCreatorConduct'),
                val: activeToken.trust.components.creatorConduct,
                max: 15,
                bar: 'bg-celadon',
              },
              {
                label: tToken('trustHolderDist'),
                val: activeToken.trust.components.holderDistribution,
                max: 15,
                bar: 'bg-coral',
              },
              {
                label: tToken('trustHealth'),
                val: activeToken.trust.components.health,
                max: 10,
                bar: 'bg-celadon',
              },
            ].map((row) => (
              <div key={row.label} className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-muted">{row.label}</span>
                  <span className="font-mono font-medium tabular-nums text-text">
                    {row.val} / {row.max}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-pill bg-surface-2">
                  <div
                    className={`h-full rounded-pill ${row.bar}`}
                    style={{ width: `${Math.min(100, Math.round((row.val / row.max) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted">{tTrust('disclaimer')}</p>
        </Card>
      </div>

      {/* Mobile sticky Buy/Sell bar */}
      <div className="fixed bottom-16 left-0 right-0 z-sticky flex gap-2 border-t border-border bg-surface p-3 lg:hidden">
        <Button
          variant="primary"
          size="md"
          className="flex-1"
          onClick={() => {
            setSide('buy');
            setMobileSheetOpen(true);
          }}
        >
          {tToken('buyBtn', { symbol: activeToken.symbol })}
        </Button>
        <Button
          variant="danger-trade"
          size="md"
          className="flex-1"
          onClick={() => {
            setSide('sell');
            setMobileSheetOpen(true);
          }}
        >
          {tToken('sellBtn', { symbol: activeToken.symbol })}
        </Button>
      </div>

      <ModalSheet
        open={mobileSheetOpen}
        onClose={() => setMobileSheetOpen(false)}
        title={tToken('tradeModalTitle', { symbol: activeToken.symbol })}
      >
        <TradeBox {...tradeBoxProps} />
      </ModalSheet>

      <ModalSheet
        open={disclosureOpen}
        onClose={() => setDisclosureOpen(false)}
        title={tToken('beforeTradeTitle')}
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text">{tDisclosure('trade')}</p>
          <Button
            variant="primary"
            size="lg"
            onClick={() => {
              window.localStorage.setItem('fog-trade-disclosed', '1');
              setDisclosureOpen(false);
              void executeTrade();
            }}
          >
            {tToken('understandContinue')}
          </Button>
        </div>
      </ModalSheet>
    </div>
  );
}
