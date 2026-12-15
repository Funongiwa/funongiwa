'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAppKit } from '@reown/appkit/react';
import {
  AlertTriangle,
  ArrowLeft,
  Copy,
  ExternalLink,
  Share2,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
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
  EmptyState,
  FloorPanel,
  formatBpsPercent,
  formatEth,
  formatTinyPriceEth,
  formatTinyPriceUsd,
  formatWeiAsUsd,
  HealthMeter,
  HoldersBar,
  ModalSheet,
  shortAddress,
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
  isDemoTokenAddress,
} from '../../lib/api.js';
import { EXPECTED_CHAIN_ID, getActiveDeployment, getExpectedChain } from '../../lib/chain.js';
import { fetchTokenDetailOnChain } from '../../lib/onchainToken.js';
import { ensureAuthorizedWallet } from '../../lib/walletAuth.js';
import { useTradeStore } from '../../store/tradeStore.js';
import { useEthUsdPrice } from '../../hooks/useEthUsdPrice.js';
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

  const { open } = useAppKit();
  const { address: account, connector } = useAccount();
  const publicClient = usePublicClient({ chainId: EXPECTED_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const { signTypedDataAsync } = useSignTypedData();
  const expectedChain = getExpectedChain();
  const deployment = getActiveDeployment();
  const explorerUrl =
    expectedChain.blockExplorers?.default.url ?? 'https://sepolia-explorer.giwa.io';
  const { ethUsd } = useEthUsdPrice();
  const isDemo = isDemoTokenAddress(address);

  const [interval, setInterval] = useState<CandleInterval>('15m');
  const [infoTab, setInfoTab] = useState<'activity' | 'holders' | 'about'>('activity');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [disclosureOpen, setDisclosureOpen] = useState(false);

  const { side, sellVenue, amount, slippageBps, setSide, setSellVenue, setAmount, setSlippageBps } =
    useTradeStore();

  const normalizedAddr = address.toLowerCase();
  useRealtimeSubscription([`trades:${normalizedAddr}`, `token:${normalizedAddr}`], queryClient);

  const {
    data: token,
    isLoading: tokenLoading,
    isError: tokenError,
    refetch: refetchToken,
  } = useQuery({
    queryKey: ['token', address],
    queryFn: async () => {
      try {
        return await getTokenDetail(address);
      } catch (apiErr) {
        if (isDemo) {
          const demo = DEMO_TOKENS.find((d) => d.address.toLowerCase() === address.toLowerCase());
          if (demo) return demo;
        }
        if (publicClient && deployment?.factory && /^0x[a-fA-F0-9]{40}$/.test(address)) {
          const onchain = await fetchTokenDetailOnChain(
            publicClient,
            deployment.factory as `0x${string}`,
            address as `0x${string}`,
          );
          if (onchain) return onchain;
        }
        throw apiErr;
      }
    },
    staleTime: 2000,
    retry: 2,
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

  const { data: ethBal } = useBalance({ address: account, chainId: EXPECTED_CHAIN_ID });
  const { data: tokBalRaw } = useReadContract({
    address: (token?.address ?? address) as `0x${string}`,
    abi: launchTokenAbi,
    functionName: 'balanceOf',
    args: account ? [account] : undefined,
    query: { enabled: Boolean(account && token) },
  });

  const activeToken = token ?? DEMO_TOKENS[0]!;
  const quote = useTradeQuote(activeToken, side, sellVenue, amount);
  const isUp = activeToken.priceChange24hBps >= 0;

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
    if (!token) {
      pushToast({ kind: 'error', message: 'Token data is still loading. Please try again.' });
      return;
    }
    if (isDemoTokenAddress(token.address)) {
      pushToast({
        kind: 'error',
        message: 'This is a demo preview token. Open a live token on Giwa Sepolia to trade.',
      });
      return;
    }
    if (!account) {
      void open({ view: 'Connect' });
      return;
    }
    if (!publicClient) {
      pushToast({ kind: 'error', message: tToken('connectFirst') });
      return;
    }

    if (typeof window !== 'undefined' && !window.localStorage.getItem('fog-trade-disclosed')) {
      setDisclosureOpen(true);
      return;
    }

    setSubmitting(true);
    try {
      const activeAccount = await ensureAuthorizedWallet(connector, account, expectedChain);
      const minOut =
        (quote.expectedOutRaw * BigInt(PARAMS.BPS_DENOM - slippageBps)) / BigInt(PARAMS.BPS_DENOM);

      // Verify live on-chain curve phase so a recently graduated token never routes to the old curve.
      let livePhase = token.phase;
      try {
        const onChainPhase = Number(
          await publicClient.readContract({
            address: token.contracts.curve as `0x${string}`,
            abi: bondingCurveAbi,
            functionName: 'phase',
          }),
        );
        if (onChainPhase === 0) livePhase = 'active';
        else if (onChainPhase === 1) livePhase = 'graduated';
        else if (onChainPhase === 2) livePhase = 'expired';
      } catch {
        // Keep indexed phase if RPC read fails transiently
      }

      const requireDeployed = async (contractAddr: `0x${string}`) => {
        const code = await publicClient.getBytecode({ address: contractAddr });
        if (!code || code === '0x') {
          throw new Error(
            `Trading contract ${shortAddress(contractAddr)} was not found on ${expectedChain.name}. Refresh the page and verify your network.`,
          );
        }
      };

      let txHash: `0x${string}` | undefined;
      if (side === 'buy') {
        const value = parseEther(amount);
        if (livePhase === 'active') {
          const curveAddr = token.contracts.curve as `0x${string}`;
          await requireDeployed(curveAddr);
          await publicClient.simulateContract({
            address: curveAddr,
            abi: bondingCurveAbi,
            functionName: 'buy',
            args: [minOut, activeAccount],
            value,
            account: activeAccount,
          });
          txHash = await writeContractAsync({
            address: curveAddr,
            abi: bondingCurveAbi,
            functionName: 'buy',
            args: [minOut, activeAccount],
            value,
            account: activeAccount,
            chainId: EXPECTED_CHAIN_ID,
          });
        } else {
          const poolAddr = token.contracts.pool as `0x${string}`;
          await requireDeployed(poolAddr);
          await publicClient.simulateContract({
            address: poolAddr,
            abi: poolAbi,
            functionName: 'buy',
            args: [minOut, activeAccount],
            value,
            account: activeAccount,
          });
          txHash = await writeContractAsync({
            address: poolAddr,
            abi: poolAbi,
            functionName: 'buy',
            args: [minOut, activeAccount],
            value,
            account: activeAccount,
            chainId: EXPECTED_CHAIN_ID,
          });
        }
      } else if (sellVenue === 'floor' && livePhase === 'graduated') {
        const vaultAddr = token.contracts.vault as `0x${string}`;
        await requireDeployed(vaultAddr);
        await publicClient.simulateContract({
          address: vaultAddr,
          abi: floorVaultAbi,
          functionName: 'redeem',
          args: [quote.parsedAmount, minOut, activeAccount],
          account: activeAccount,
        });
        txHash = await writeContractAsync({
          address: vaultAddr,
          abi: floorVaultAbi,
          functionName: 'redeem',
          args: [quote.parsedAmount, minOut, activeAccount],
          account: activeAccount,
          chainId: EXPECTED_CHAIN_ID,
        });
      } else {
        // Section 10: Sign EIP-2612 permit and call sellWithPermit; fall back to exact approve + sell.
        const target =
          livePhase === 'graduated'
            ? (token.contracts.pool as `0x${string}`)
            : (token.contracts.curve as `0x${string}`);
        const abi = livePhase === 'graduated' ? poolAbi : bondingCurveAbi;
        await requireDeployed(target);

        let usedPermit = false;
        try {
          const nonce = await publicClient.readContract({
            address: activeToken.address as `0x${string}`,
            abi: launchTokenAbi,
            functionName: 'nonces',
            args: [activeAccount],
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
              owner: activeAccount,
              spender: target,
              value: quote.parsedAmount,
              nonce,
              deadline,
            },
          });
          const sig = parseSignature(signature);
          const v = Number(sig.v ?? (sig.yParity === 0 ? 27 : 28));
          await publicClient.simulateContract({
            address: target,
            abi,
            functionName: 'sellWithPermit',
            args: [quote.parsedAmount, minOut, activeAccount, deadline, v, sig.r, sig.s],
            account: activeAccount,
          });
          txHash = await writeContractAsync({
            address: target,
            abi,
            functionName: 'sellWithPermit',
            args: [quote.parsedAmount, minOut, activeAccount, deadline, v, sig.r, sig.s],
            account: activeAccount,
            chainId: EXPECTED_CHAIN_ID,
          });
          usedPermit = true;
        } catch {
          usedPermit = false;
        }

        if (!usedPermit) {
          await publicClient.simulateContract({
            address: activeToken.address as `0x${string}`,
            abi: launchTokenAbi,
            functionName: 'approve',
            args: [target, quote.parsedAmount],
            account: activeAccount,
          });
          const approveTx = await writeContractAsync({
            address: activeToken.address as `0x${string}`,
            abi: launchTokenAbi,
            functionName: 'approve',
            args: [target, quote.parsedAmount],
            account: activeAccount,
            chainId: EXPECTED_CHAIN_ID,
          });
          await publicClient.waitForTransactionReceipt({ hash: approveTx });

          await publicClient.simulateContract({
            address: target,
            abi,
            functionName: 'sell',
            args: [quote.parsedAmount, minOut, activeAccount],
            account: activeAccount,
          });
          txHash = await writeContractAsync({
            address: target,
            abi,
            functionName: 'sell',
            args: [quote.parsedAmount, minOut, activeAccount],
            account: activeAccount,
            chainId: EXPECTED_CHAIN_ID,
          });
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
      void queryClient.invalidateQueries({ queryKey: ['holders', address] });
      void queryClient.invalidateQueries({ queryKey: ['candles', address] });
    } catch (err) {
      console.error('[FunOnGiwa executeTrade]', err);
      const decoded = decodeContractError(err, [
        bondingCurveAbi,
        poolAbi,
        floorVaultAbi,
        healthMonitorAbi,
      ]);
      if (decoded.errorName) {
        const key = decoded.i18nKey.replace('error.', '') as Parameters<typeof tError>[0];
        pushToast({ kind: 'error', message: tError(key) });
      } else {
        const shortMsg =
          typeof err === 'object' && err !== null && 'shortMessage' in err
            ? String((err as { shortMessage?: unknown }).shortMessage ?? '')
            : err instanceof Error
              ? err.message
              : '';
        pushToast({
          kind: 'error',
          message: /User rejected|User denied|4001/i.test(shortMsg)
            ? 'Transaction was rejected in your wallet.'
            : /returned no data|ContractFunctionZeroDataError/i.test(shortMsg)
              ? `Could not reach the trading contract on ${expectedChain.name}. Refresh the page and verify your wallet network.`
              : shortMsg
                ? shortMsg.slice(0, 200)
                : tError('generic'),
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const claimWindDownPayout = async () => {
    if (!account || !publicClient || !tokBalRaw) return;
    setSubmitting(true);
    try {
      const activeAccount = await ensureAuthorizedWallet(connector, account, expectedChain);
      const healthAddr = activeToken.contracts.health as `0x${string}`;
      await publicClient.simulateContract({
        address: healthAddr,
        abi: healthMonitorAbi,
        functionName: 'claim',
        args: [tokBalRaw],
        account: activeAccount,
      });
      const txHash = await writeContractAsync({
        address: healthAddr,
        abi: healthMonitorAbi,
        functionName: 'claim',
        args: [tokBalRaw],
        account: activeAccount,
        chainId: EXPECTED_CHAIN_ID,
      });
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

  const buyChipAmounts = [PARAMS.MIN_SEED, PARAMS.SEED_TIER_STANDARD, PARAMS.GRAD_RAISE / 6n];
  const buyQuickChips = buyChipAmounts.map((wei) => {
    const val = formatEth(wei);
    return { label: `${val} ETH`, value: val };
  });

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
    ethUsd,
    tokenPriceWei: activeToken.lastPriceWei,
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
    buyQuickChips,
    submitting,
    disabledReason: !token
      ? 'Loading live token contract…'
      : activeToken.healthState === 'WindDown' || activeToken.healthState === 'Closed'
        ? tToken('tradingClosed')
        : activeToken.phase === 'expired' && side === 'buy'
          ? tToken('expiredSellOnly')
          : null,
    onSubmit: executeTrade,
  };

  if (tokenLoading) {
    return (
      <div className="flex flex-col gap-4 pb-20 lg:pb-6">
        <Skeleton className="h-10 w-36 rounded-md" />
        <Skeleton className="h-28 w-full rounded-lg" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="flex flex-col gap-4 lg:col-span-8">
            <Skeleton className="h-[420px] w-full rounded-lg" />
            <Skeleton className="h-64 w-full rounded-lg" />
          </div>
          <div className="hidden lg:col-span-4 lg:block">
            <Skeleton className="h-[420px] w-full rounded-lg" />
          </div>
        </div>
      </div>
    );
  }

  if (!token || tokenError) {
    return (
      <div className="flex flex-col gap-4 pb-20 lg:pb-6">
        <Link
          href={`/${locale}`}
          className="inline-flex min-h-[44px] w-fit items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{tToken('backToDiscover')}</span>
        </Link>
        <EmptyState
          title="Token not found or still syncing"
          message="We could not load this token from the indexer or Giwa Sepolia yet. If it was just launched, retry in a few seconds."
          action={
            <>
              <Button variant="primary" size="md" onClick={() => void refetchToken()}>
                Retry
              </Button>
              <Link href={`/${locale}`}>
                <Button variant="secondary" size="md">
                  {tToken('backToDiscover')}
                </Button>
              </Link>
            </>
          }
        />
      </div>
    );
  }

  const priceUsd = formatTinyPriceUsd(activeToken.lastPriceWei, ethUsd);
  const fdvUsd = formatWeiAsUsd(activeToken.fdvWei, ethUsd, { compact: true });
  const vol24hUsd = formatWeiAsUsd(activeToken.volume24h, ethUsd, { compact: true });

  const contractEntries = [
    { label: 'Token', addr: activeToken.address },
    { label: 'BondingCurve', addr: activeToken.contracts.curve },
    { label: 'Official Pool', addr: activeToken.contracts.pool },
    { label: 'FloorVault', addr: activeToken.contracts.vault },
    { label: 'CreatorVesting', addr: activeToken.contracts.vesting },
    { label: 'HolderRewards', addr: activeToken.contracts.rewards },
    { label: 'HealthMonitor', addr: activeToken.contracts.health },
  ];

  return (
    <div className="flex flex-col gap-4 pb-20 lg:pb-6">
      <div className="flex items-center justify-between gap-2">
        <Link
          href={`/${locale}`}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-text"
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

      {/* Pro Trading Terminal Header Card */}
      <Card className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <TokenAvatar
            symbol={activeToken.symbol}
            name={activeToken.name}
            imageUrl={activeToken.imageUrl}
            size={56}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="truncate font-display text-2xl font-extrabold tracking-tight text-text md:text-3xl">
                {activeToken.name}
              </h1>
              <span className="font-mono text-sm font-bold text-muted">${activeToken.symbol}</span>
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

        <div className="flex flex-col gap-3 md:items-end">
          {/* Live Price + 24h Delta Banner */}
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span className="font-mono text-xl font-extrabold tabular-nums text-text sm:text-2xl">
              {priceUsd ?? `${formatTinyPriceEth(activeToken.lastPriceWei)} ETH`}
            </span>
            {priceUsd ? (
              <span className="font-mono text-xs font-medium tabular-nums text-muted">
                {formatTinyPriceEth(activeToken.lastPriceWei)} ETH
              </span>
            ) : null}
            <span
              className={`inline-flex items-center gap-1 rounded-pill px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                isUp ? 'bg-success/15 text-success-text' : 'bg-danger/15 text-danger-text'
              }`}
            >
              {isUp ? (
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isUp ? '+' : ''}
              {formatBpsPercent(activeToken.priceChange24hBps)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(activeToken.address);
                pushToast({ kind: 'success', message: tToken('addressCopied') });
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-surface-2 px-3 font-mono text-xs font-medium text-text transition-colors hover:border-text/30"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{shortAddress(activeToken.address)}</span>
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
            <a
              href={`/api/og/${activeToken.address}`}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-text transition-colors hover:bg-surface-2"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tToken('shareCard')}</span>
            </a>
          </div>
        </div>
      </Card>

      {/* Main 2-column Terminal Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col gap-4 lg:col-span-8">
          <Card className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-md bg-surface-2/80 p-2.5">
                <Stat
                  label={tToken('statPrice')}
                  value={priceUsd ?? `${formatTinyPriceEth(activeToken.lastPriceWei)} ETH`}
                  subtext={
                    priceUsd ? `${formatTinyPriceEth(activeToken.lastPriceWei)} ETH` : undefined
                  }
                />
              </div>
              <div className="rounded-md bg-surface-2/80 p-2.5">
                <Stat
                  label={tToken('statFdv')}
                  value={fdvUsd ?? `${formatEth(activeToken.fdvWei)} ETH`}
                  subtext={fdvUsd ? `${formatEth(activeToken.fdvWei)} ETH` : undefined}
                />
              </div>
              <div className="rounded-md bg-surface-2/80 p-2.5">
                <Stat
                  label={tToken('statChange24h')}
                  value={`${isUp ? '+' : ''}${formatBpsPercent(activeToken.priceChange24hBps)}`}
                />
              </div>
              <div className="rounded-md bg-surface-2/80 p-2.5">
                <Stat
                  label={tToken('statVolume24h')}
                  value={vol24hUsd ?? `${formatEth(activeToken.volume24h)} ETH`}
                  subtext={vol24hUsd ? `${formatEth(activeToken.volume24h)} ETH` : undefined}
                />
              </div>
            </div>

            <LazyPriceChart
              candles={candles}
              interval={interval}
              onIntervalChange={setInterval}
              ethUsd={ethUsd}
            />

            {activeToken.phase === 'active' ? (
              <BondingProgress
                ethReserveWei={activeToken.ethReserve}
                progressBps={activeToken.bondingProgressBps}
                ethUsd={ethUsd}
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
                ethUsd={ethUsd}
              />
            ) : infoTab === 'holders' ? (
              <HoldersBar
                holders={holders}
                lastPriceWei={activeToken.lastPriceWei}
                ethUsd={ethUsd}
              />
            ) : (
              <div className="flex flex-col gap-4 text-sm text-muted">
                <p className="leading-relaxed text-text">
                  {activeToken.description ?? tToken('noDescription')}
                </p>
                {activeToken.links &&
                (activeToken.links.x || activeToken.links.telegram || activeToken.links.website) ? (
                  <div className="flex flex-wrap gap-2">
                    {activeToken.links.website ? (
                      <a
                        href={activeToken.links.website}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-border bg-surface-2 px-3 text-xs font-medium text-text hover:border-primary/60"
                      >
                        <span>Website</span>
                        <ExternalLink className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      </a>
                    ) : null}
                    {activeToken.links.x ? (
                      <a
                        href={activeToken.links.x}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-border bg-surface-2 px-3 text-xs font-medium text-text hover:border-primary/60"
                      >
                        <span>X</span>
                        <ExternalLink className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      </a>
                    ) : null}
                    {activeToken.links.telegram ? (
                      <a
                        href={activeToken.links.telegram}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-border bg-surface-2 px-3 text-xs font-medium text-text hover:border-primary/60"
                      >
                        <span>Telegram</span>
                        <ExternalLink className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                      </a>
                    ) : null}
                  </div>
                ) : null}
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-muted">
                    {tToken('contractsHeading')}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {contractEntries.map((item) => (
                      <a
                        key={item.label}
                        href={`${explorerUrl}/address/${item.addr}`}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="flex min-h-[44px] items-center justify-between gap-2 rounded-md border border-border bg-surface-2/80 px-3 py-2 font-mono text-xs text-text transition-colors hover:border-primary/60"
                      >
                        <span className="font-sans font-semibold text-muted">{item.label}</span>
                        <span className="inline-flex items-center gap-1.5">
                          <span>{shortAddress(item.addr)}</span>
                          <ExternalLink className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>

        {/* Sticky Trade Box on lg+ */}
        <aside className="hidden lg:col-span-4 lg:block">
          <div className="sticky top-[76px]">
            <TradeBox {...tradeBoxProps} />
          </div>
        </aside>
      </div>

      {/* Floor | Creator | Trust Breakdown Panels */}
      <section className="flex flex-col gap-3">
        <h2 className="sr-only">{tToken('contractsHeading')}</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <FloorPanel
            graduated={activeToken.phase === 'graduated'}
            seedWei={activeToken.seedWei}
            vaultEthWei={activeToken.floor.vaultEth}
            floorPriceWei={activeToken.floor.floorPriceWei}
            floorRatioBps={activeToken.floor.floorRatioBps}
            dailyCapLeftWei={activeToken.floor.dailyCapLeftWei}
            ethUsd={ethUsd}
            title={tFloor('title')}
            explainer={tFloor('explainer')}
            helpHref={`/${locale}/docs#floor-vault`}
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
                    <span className="font-mono font-semibold tabular-nums text-text">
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
            <p className="text-xs leading-relaxed text-muted">{tTrust('disclaimer')}</p>
          </Card>
        </div>
      </section>

      {/* Mobile sticky Buy/Sell bar */}
      <div className="fixed bottom-16 left-0 right-0 z-sticky flex gap-2 border-t border-border bg-surface/95 p-3 backdrop-blur-md lg:hidden">
        <Button
          variant="primary"
          size="md"
          className="flex-1 font-bold"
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
          className="flex-1 font-bold"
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
