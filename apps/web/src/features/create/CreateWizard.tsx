'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { useAppKit } from '@reown/appkit/react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Droplets,
  Rocket,
  ShieldCheck,
  Upload,
  Wallet,
} from 'lucide-react';
import { decodeEventLog, parseEther } from 'viem';
import { useAccount, useBalance, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { PARAMS } from '@funongiwa/config';
import { launchFactoryAbi } from '@funongiwa/sdk/abi';
import { decodeContractError } from '@funongiwa/sdk/errors';
import {
  curveSpotPriceWei,
  estimatedGraduationFloorRatioBps,
  getSeedTier,
} from '@funongiwa/sdk/math';
import {
  Badge,
  Button,
  Card,
  FormField,
  formatBpsPercent,
  formatEth,
  formatTinyPriceEth,
  formatTinyPriceUsd,
  formatTokenCompact,
  formatWeiAsUsd,
  SeedBadge,
  TokenAvatar,
} from '@funongiwa/ui';
import { uploadMetadata } from '../../lib/api.js';
import { EXPECTED_CHAIN_ID, getActiveDeployment } from '../../lib/chain.js';
import { ensureAuthorizedWallet } from '../../lib/walletAuth.js';
import { useEthUsdPrice } from '../../hooks/useEthUsdPrice.js';
import { useVerifiedNetwork } from '../../hooks/useVerifiedNetwork.js';
import { useToast } from '../../components/Providers.js';

const CreateSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(32, 'Max 32 characters'),
  symbol: z
    .string()
    .trim()
    .min(2, 'Ticker must be 2–10 characters')
    .max(10, 'Ticker must be 2–10 characters')
    .regex(/^[A-Z0-9]+$/, 'Uppercase letters and numbers only'),
  description: z.string().max(500).default(''),
  x: z.string().optional(),
  telegram: z.string().optional(),
  website: z.string().optional(),
  creatorAllocBps: z.number().int().min(0).max(PARAMS.CREATOR_MAX_ALLOC_BPS),
  seedEth: z
    .string()
    .refine(
      (v) => Number(v) >= Number(PARAMS.MIN_SEED) / 1e18,
      `Minimum seed is ${formatEth(PARAMS.MIN_SEED)} ETH`,
    ),
  disclosed: z.boolean(),
});

type CreateFormValues = z.infer<typeof CreateSchema>;

function normalizeSocialUrl(
  raw: string | undefined,
  kind: 'x' | 'telegram' | 'website',
): string | undefined {
  const s = (raw ?? '').trim();
  if (!s) return undefined;
  if (/^https:\/\//i.test(s)) return s;
  if (/^http:\/\//i.test(s)) return `https://${s.slice(7)}`;
  if (kind === 'x' && s.startsWith('@')) return `https://x.com/${s.slice(1)}`;
  if (kind === 'telegram' && s.startsWith('@')) return `https://t.me/${s.slice(1)}`;
  return `https://${s}`;
}

function extractErrorDetails(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    const shortMsg = (err as { shortMessage?: unknown }).shortMessage;
    if (typeof shortMsg === 'string' && shortMsg.trim()) return shortMsg.trim();
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  }
  return '';
}

const FACTORY_ERROR_MESSAGES: Record<string, string> = {
  SymbolTaken: 'That ticker symbol is already taken.',
  ReservedSymbol: 'That ticker symbol is reserved and cannot be used.',
  SeedTooLow: `Seed ETH is below the minimum (${formatEth(PARAMS.MIN_SEED)} ETH).`,
  Cooldown: 'Please wait briefly for the launch cooldown before creating another token.',
  LaunchesPaused: 'New token launches are currently paused.',
  InvalidName: 'Token name must be 1–32 bytes.',
  InvalidSymbol: 'Ticker must be 2–10 uppercase A–Z or 0–9 characters.',
  InvalidParameter: 'One of the launch parameters is out of bounds.',
  WrongState: 'Launch factory is not ready.',
};

export function CreateWizard({ locale }: { locale: string }) {
  const t = useTranslations('create');
  const uiLocale: 'en' | 'ko' = locale === 'ko' ? 'ko' : 'en';
  const { open } = useAppKit();
  const { address, isConnected, connector } = useAccount();
  const { data: ethBalance } = useBalance({ address, chainId: EXPECTED_CHAIN_ID });
  const publicClient = usePublicClient({ chainId: EXPECTED_CHAIN_ID });
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();
  const { wrongNetwork, switching, switchToVerifiedChain, disconnectWallet, expectedChain } =
    useVerifiedNetwork();
  const { pushToast } = useToast();
  const { ethUsd } = useEthUsdPrice();
  const deployment = getActiveDeployment();

  const steps = [t('steps.details'), t('steps.rules'), t('steps.seed'), t('steps.review')] as const;
  const gradEth = formatEth(PARAMS.GRAD_RAISE);
  const gradUsd = formatWeiAsUsd(PARAMS.GRAD_RAISE, ethUsd, { compact: true });
  const minSeedStr = formatEth(PARAMS.MIN_SEED);
  const startSpotWei = curveSpotPriceWei(0n, 0n);
  const startSpotEth = formatTinyPriceEth(startSpotWei);
  const startSpotUsd = formatTinyPriceUsd(startSpotWei, ethUsd);
  const curvePct = Number((PARAMS.CURVE_TOKENS * 100n) / PARAMS.REF_SUPPLY);
  const poolPct = Number((PARAMS.POOL_TOKENS * 100n) / PARAMS.REF_SUPPLY);

  const [step, setStep] = useState(0);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [launchedAddr, setLaunchedAddr] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [needsReconnect, setNeedsReconnect] = useState(false);

  const form = useForm<CreateFormValues>({
    resolver: zodResolver(CreateSchema),
    defaultValues: {
      name: '',
      symbol: '',
      description: '',
      x: '',
      telegram: '',
      website: '',
      creatorAllocBps: 0,
      seedEth: minSeedStr,
      disclosed: false,
    },
  });

  const values = form.watch();
  const cleanSymbol = values.symbol.toUpperCase();

  const { data: symbolTaken } = useReadContract({
    address: deployment?.factory as `0x${string}`,
    abi: launchFactoryAbi,
    functionName: 'isSymbolTaken',
    args: cleanSymbol.length >= 2 ? [cleanSymbol] : undefined,
    query: {
      enabled:
        Boolean(deployment?.factory) &&
        deployment?.factory !== '0x0000000000000000000000000000000000000000' &&
        cleanSymbol.length >= 2,
    },
  });

  const seedWei = (() => {
    try {
      return parseEther(values.seedEth || minSeedStr);
    } catch {
      return PARAMS.MIN_SEED;
    }
  })();

  const floorRatioBps = estimatedGraduationFloorRatioBps(seedWei);
  const totalCostWei = seedWei + PARAMS.CREATION_FEE;
  const insufficientBalance = Boolean(ethBalance && ethBalance.value < totalCostWei);

  const onLaunch = async () => {
    setLaunchError(null);
    setNeedsReconnect(false);
    if (!address || !isConnected) {
      void open({ view: 'Connect' });
      return;
    }
    if (wrongNetwork) {
      switchToVerifiedChain();
      return;
    }
    if (!publicClient || !deployment) {
      setLaunchError(t('toastConnect'));
      pushToast({ kind: 'error', message: t('toastConnect') });
      return;
    }
    if (!values.disclosed) {
      setLaunchError(t('toastAcceptDisclosure'));
      pushToast({ kind: 'error', message: t('toastAcceptDisclosure') });
      return;
    }
    if (seedWei < PARAMS.MIN_SEED) {
      const msg = `Minimum seed is ${formatEth(PARAMS.MIN_SEED)} ETH.`;
      setLaunchError(msg);
      pushToast({ kind: 'error', message: msg });
      return;
    }
    setSubmitting(true);
    try {
      let metadataURI = 'ipfs://bafkreidefault';
      let metadataHash: `0x${string}` =
        '0x0000000000000000000000000000000000000000000000000000000000000001';

      const xUrl = normalizeSocialUrl(values.x, 'x');
      const tgUrl = normalizeSocialUrl(values.telegram, 'telegram');
      const webUrl = normalizeSocialUrl(values.website, 'website');
      const hasMetadata = Boolean(
        imageFile || values.description.trim() || xUrl || tgUrl || webUrl,
      );

      if (hasMetadata) {
        const fd = new FormData();
        if (imageFile) fd.append('image', imageFile);
        fd.append('name', values.name.trim());
        fd.append('symbol', cleanSymbol);
        fd.append('description', values.description.trim());
        if (xUrl) fd.append('x', xUrl);
        if (tgUrl) fd.append('telegram', tgUrl);
        if (webUrl) fd.append('website', webUrl);
        const pinned = await uploadMetadata(fd);
        metadataURI = pinned.metadataURI;
        metadataHash = pinned.metadataHash;
      }

      const activeAccount = await ensureAuthorizedWallet(connector, address, expectedChain);

      const launchArgs = [
        {
          name: values.name.trim(),
          symbol: cleanSymbol,
          metadataURI,
          metadataHash,
          creatorAllocBps: values.creatorAllocBps,
        },
      ] as const;

      await publicClient.simulateContract({
        address: deployment.factory as `0x${string}`,
        abi: launchFactoryAbi,
        functionName: 'createLaunch',
        args: launchArgs,
        value: totalCostWei,
        account: activeAccount,
      });

      const txHash = await writeContractAsync({
        address: deployment.factory as `0x${string}`,
        abi: launchFactoryAbi,
        functionName: 'createLaunch',
        args: launchArgs,
        value: totalCostWei,
        account: activeAccount,
        chainId: EXPECTED_CHAIN_ID,
      });
      pushToast({ kind: 'pending', message: t('toastLaunching') });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

      let launchedToken: string | undefined;
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== deployment.factory.toLowerCase()) continue;
        try {
          const decoded = decodeEventLog({
            abi: launchFactoryAbi,
            data: log.data,
            topics: log.topics,
          });
          if (decoded.eventName === 'Launched' && 'token' in decoded.args) {
            launchedToken = String(decoded.args.token);
            break;
          }
        } catch {
          // Ignore non-matching logs
        }
      }
      setLaunchedAddr(launchedToken ?? receipt.logs[0]?.address ?? deployment.factory);
      void queryClient.invalidateQueries({ queryKey: ['tokens'] });
      pushToast({ kind: 'success', message: t('toastLaunched', { symbol: cleanSymbol }) });
    } catch (err) {
      console.error('[FunOnGiwa createLaunch]', err);
      const decoded = decodeContractError(err, [launchFactoryAbi]);
      const raw = extractErrorDetails(err);
      const isUnauthorized = /not been authorized|unauthorized|4100/i.test(raw);
      if (isUnauthorized) {
        setNeedsReconnect(true);
      }
      const friendly =
        (decoded.errorName
          ? (FACTORY_ERROR_MESSAGES[decoded.errorName] ?? decoded.errorName)
          : null) ??
        (isUnauthorized
          ? `Your wallet session needs to be re-authorized for ${expectedChain.name}. Click Reconnect Wallet below and approve the account connection.`
          : /insufficient funds/i.test(raw)
            ? `Insufficient ETH on ${expectedChain.name}. You need at least ${formatEth(totalCostWei)} ETH + gas.`
            : /User rejected|User denied|rejected the request|4001/i.test(raw)
              ? 'Transaction was rejected in your wallet.'
              : /chain.*mismatch|does not match the target chain|switch/i.test(raw)
                ? `Please switch your wallet to ${expectedChain.name} (Chain ID ${expectedChain.id}).`
                : raw
                  ? raw.slice(0, 220)
                  : t('toastFailed'));
      setLaunchError(friendly);
      pushToast({ kind: 'error', message: friendly });
    } finally {
      setSubmitting(false);
    }
  };

  if (launchedAddr) {
    return (
      <Card className="mx-auto flex max-w-xl flex-col items-center gap-5 p-8 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-success/15">
          <CheckCircle2 className="h-9 w-9 text-success-text" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-extrabold text-text">
          {t('liveHeading', { symbol: cleanSymbol })}
        </h1>
        <p className="text-sm leading-relaxed text-muted">{t('liveSubtitle')}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href={`/${locale}/token/${launchedAddr}`}>
            <Button variant="primary" size="lg">
              {t('openTokenPage')}
            </Button>
          </Link>
          <a href={`/api/og/${launchedAddr}`} target="_blank" rel="noreferrer noopener">
            <Button variant="secondary" size="lg">
              {t('openShareCard')}
            </Button>
          </a>
        </div>
      </Card>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <div className="tile-hero-pattern-ink rounded-lg border border-border bg-ink px-5 py-5 text-cloud md:px-6">
        <div className="flex items-center gap-2 text-xs font-semibold text-celadon">
          <Rocket className="h-4 w-4" aria-hidden="true" />
          <span>FunOnGiwa Launchpad</span>
        </div>
        <h1 className="mt-1.5 font-display text-2xl font-extrabold text-cloud md:text-3xl">
          {t('title')}
        </h1>
        <p className="mt-1 text-sm text-[#C4CEDD]">{t('subtitle', { gradEth })}</p>
      </div>

      {/* Stepper — responsive 2x2 on narrow mobile, 4-col on sm+ */}
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={t('stepsAria')}>
        {steps.map((label, idx) => (
          <li
            key={label}
            className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-center text-xs font-semibold transition-colors ${
              idx === step
                ? 'border-primary bg-primary text-on-primary shadow-sm'
                : idx < step
                  ? 'border-highlight/50 bg-highlight/20 text-text'
                  : 'border-border bg-surface text-muted'
            }`}
          >
            {idx < step ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
            <span>{label}</span>
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <Card className="flex flex-col gap-4 md:col-span-7">
            <FormField id="create-image" label={t('imageLabel')} error={imageError ?? undefined}>
              <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-border bg-surface-2/80 p-4 text-sm text-muted transition-colors hover:border-primary/60 hover:text-text">
                <Upload className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="truncate">{imageFile ? imageFile.name : t('chooseImage')}</span>
                <input
                  id="create-image"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setImageError(null);
                    if (f && f.size > 2 * 1024 * 1024) {
                      setImageError('Image exceeds maximum size of 2 MB.');
                      setImageFile(null);
                      setImagePreview(null);
                      return;
                    }
                    setImageFile(f);
                    if (f) setImagePreview(URL.createObjectURL(f));
                    else setImagePreview(null);
                  }}
                />
              </label>
            </FormField>

            <FormField
              id="create-name"
              label={t('nameLabel')}
              error={form.formState.errors.name?.message}
            >
              <input
                id="create-name"
                {...form.register('name')}
                maxLength={PARAMS.NAME_MAX_BYTES}
                className="h-[44px] rounded-md border border-border bg-bg px-3 text-sm text-text"
              />
            </FormField>

            <FormField
              id="create-symbol"
              label={t('symbolLabel')}
              helper={t('symbolHelper')}
              error={symbolTaken ? t('symbolTaken') : form.formState.errors.symbol?.message}
            >
              <input
                id="create-symbol"
                {...form.register('symbol', {
                  onChange: (e) => {
                    e.target.value = String(e.target.value)
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '');
                  },
                })}
                maxLength={PARAMS.SYMBOL_MAX_CHARS}
                className="h-[44px] rounded-md border border-border bg-bg px-3 font-mono text-sm text-text"
              />
            </FormField>

            <FormField id="create-desc" label={t('descriptionLabel')}>
              <textarea
                id="create-desc"
                rows={3}
                {...form.register('description')}
                className="rounded-md border border-border bg-bg p-3 text-sm text-text"
              />
            </FormField>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField id="create-x" label={t('xLabel')}>
                <input
                  id="create-x"
                  {...form.register('x')}
                  placeholder="https://x.com/..."
                  className="h-[44px] rounded-md border border-border bg-bg px-3 text-xs text-text"
                />
              </FormField>
              <FormField id="create-tg" label={t('telegramLabel')}>
                <input
                  id="create-tg"
                  {...form.register('telegram')}
                  placeholder="https://t.me/..."
                  className="h-[44px] rounded-md border border-border bg-bg px-3 text-xs text-text"
                />
              </FormField>
              <FormField id="create-web" label={t('websiteLabel')}>
                <input
                  id="create-web"
                  {...form.register('website')}
                  placeholder="https://..."
                  className="h-[44px] rounded-md border border-border bg-bg px-3 text-xs text-text"
                />
              </FormField>
            </div>
          </Card>

          <Card className="flex flex-col gap-3.5 md:col-span-5">
            <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-muted">
              {t('previewHeading')}
            </h2>
            <div className="flex flex-col gap-3.5 rounded-lg border border-border bg-bg p-4">
              <div className="flex items-center gap-3">
                <TokenAvatar
                  symbol={cleanSymbol || 'TKN'}
                  name={values.name || t('previewDefaultName')}
                  imageUrl={imagePreview}
                  size={48}
                />
                <div className="min-w-0">
                  <p className="truncate font-display text-base font-extrabold text-text">
                    {values.name || t('previewDefaultName')}
                  </p>
                  <p className="font-mono text-xs text-muted">${cleanSymbol || 'TICKER'}</p>
                </div>
              </div>

              <p className="line-clamp-3 text-xs leading-relaxed text-muted">
                {values.description || t('previewDefaultDesc')}
              </p>

              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="neutral">{t('preBondBadge')}</Badge>
                <SeedBadge tier={getSeedTier(seedWei)} />
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-md border border-border/80 bg-surface p-2.5 text-[11px]">
                <div>
                  <span className="block text-muted">{t('previewPriceLabel')}</span>
                  <span className="mt-0.5 block font-mono font-semibold text-text">
                    {startSpotUsd ?? startSpotEth}
                  </span>
                  {startSpotUsd ? (
                    <span className="block font-mono text-[10px] text-muted">
                      {startSpotEth} ETH
                    </span>
                  ) : null}
                </div>
                <div>
                  <span className="block text-muted">{t('previewGradLabel')}</span>
                  <span className="mt-0.5 block font-mono font-semibold text-text">
                    {gradEth} ETH
                  </span>
                  {gradUsd ? (
                    <span className="block font-mono text-[10px] text-muted">{gradUsd}</span>
                  ) : null}
                </div>
                <div>
                  <span className="block text-muted">{t('previewSeedLabel')}</span>
                  <span className="mt-0.5 block font-mono font-semibold text-text">
                    {formatEth(seedWei)} ETH
                  </span>
                  {formatWeiAsUsd(seedWei, ethUsd) ? (
                    <span className="block font-mono text-[10px] text-muted">
                      {formatWeiAsUsd(seedWei, ethUsd)}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between font-mono text-[11px] text-muted">
                  <span>0%</span>
                  <span>{gradEth} ETH</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-pill bg-surface-2">
                  <div className="h-full w-2 rounded-pill bg-celadon" />
                </div>
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      {step === 1 ? (
        <Card className="flex flex-col gap-5">
          <h2 className="font-display text-lg font-extrabold text-text">{t('rulesHeading')}</h2>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-md border border-border bg-surface-2/80 p-3.5">
              <p className="text-muted">{t('curveSupplyLabel')}</p>
              <p className="mt-1 font-mono text-base font-bold text-text">
                {formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale)} ({curvePct}%)
              </p>
            </div>
            <div className="rounded-md border border-border bg-surface-2/80 p-3.5">
              <p className="text-muted">{t('poolSupplyLabel')}</p>
              <p className="mt-1 font-mono text-base font-bold text-text">
                {formatTokenCompact(PARAMS.POOL_TOKENS, uiLocale)} ({poolPct}%)
              </p>
            </div>
            <div className="rounded-md border border-border bg-surface-2/80 p-3.5">
              <p className="text-muted">{t('gradRaiseLabel')}</p>
              <p className="mt-1 font-mono text-base font-bold text-text">
                {gradEth} ETH{gradUsd ? ` (${gradUsd})` : ''}
              </p>
            </div>
          </div>

          <FormField
            id="creator-alloc"
            label={t('creatorAllocLabel', {
              pct: (values.creatorAllocBps / 100).toFixed(1),
              days: PARAMS.VESTING_DURATION_DAYS,
            })}
            helper={t('creatorAllocHelper', { maxPct: PARAMS.CREATOR_MAX_ALLOC_BPS / 100 })}
          >
            <input
              id="creator-alloc"
              type="range"
              min={0}
              max={PARAMS.CREATOR_MAX_ALLOC_BPS}
              step={50}
              value={values.creatorAllocBps}
              onChange={(e) => form.setValue('creatorAllocBps', Number(e.target.value))}
              className="w-full accent-primary"
            />
          </FormField>

          <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface-2/80 p-3.5 text-xs font-medium text-text">
            <span>{t('flowStep1')}</span>
            <ArrowRight className="h-4 w-4 text-muted" aria-hidden="true" />
            <span>{t('flowStep2')}</span>
            <ArrowRight className="h-4 w-4 text-muted" aria-hidden="true" />
            <span>{t('flowStep3', { gradEth })}</span>
            <ArrowRight className="h-4 w-4 text-muted" aria-hidden="true" />
            <span>{t('flowStep4')}</span>
          </div>
        </Card>
      ) : null}

      {step === 2 ? (
        <Card className="flex flex-col gap-5">
          <h2 className="font-display text-lg font-extrabold text-text">{t('seedHeading')}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              {
                label: t('tierStarter'),
                eth: formatEth(PARAMS.MIN_SEED),
                tier: 'starter' as const,
                trustNote: t('trustBoostStarter'),
              },
              {
                label: t('tierStandard'),
                eth: formatEth(PARAMS.SEED_TIER_STANDARD),
                tier: 'standard' as const,
                trustNote: t('trustBoostStandard'),
              },
              {
                label: t('tierDeep'),
                eth: formatEth(PARAMS.SEED_TIER_DEEP),
                tier: 'deep' as const,
                trustNote: t('trustBoostDeep'),
              },
            ].map((opt) => {
              const selected = values.seedEth === opt.eth;
              return (
                <button
                  key={opt.tier}
                  type="button"
                  onClick={() => form.setValue('seedEth', opt.eth)}
                  className={`flex flex-col items-start gap-2 rounded-lg border p-4 text-left transition-all ${
                    selected
                      ? 'border-primary bg-primary/10 ring-1 ring-primary'
                      : 'border-border bg-surface hover:border-text/30'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <SeedBadge tier={opt.tier} />
                    <span className="font-mono text-[11px] text-muted">{opt.trustNote}</span>
                  </div>
                  <span className="font-mono text-2xl font-extrabold tabular-nums text-text">
                    {opt.eth} ETH
                  </span>
                  {formatWeiAsUsd(parseEther(opt.eth), ethUsd) ? (
                    <span className="font-mono text-xs font-semibold text-primary">
                      ≈ {formatWeiAsUsd(parseEther(opt.eth), ethUsd)}
                    </span>
                  ) : null}
                  <span className="text-xs text-muted">
                    {t('estFloorAtGrad', {
                      ratio: formatBpsPercent(
                        estimatedGraduationFloorRatioBps(parseEther(opt.eth)),
                      ),
                    })}
                  </span>
                </button>
              );
            })}
          </div>

          <FormField
            id="custom-seed"
            label={t('customSeedLabel', { minSeed: minSeedStr })}
            error={form.formState.errors.seedEth?.message}
          >
            <input
              id="custom-seed"
              type="text"
              inputMode="decimal"
              {...form.register('seedEth')}
              className="h-[44px] max-w-xs rounded-md border border-border bg-bg px-3 font-mono text-base text-text"
            />
          </FormField>

          <div className="rounded-md border border-border bg-surface-2/80 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">{t('estFloorRow')}</span>
              <span className="font-mono font-bold tabular-nums text-text">
                {formatBpsPercent(floorRatioBps)}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between border-t border-border/70 pt-2">
              <span className="text-muted">
                {t('totalUpfrontRow', { feeEth: formatEth(PARAMS.CREATION_FEE) })}
              </span>
              <span className="text-right font-mono font-extrabold tabular-nums text-text">
                <span className="block">
                  {t('totalUpfrontVal', { totalEth: formatEth(totalCostWei) })}
                </span>
                {formatWeiAsUsd(totalCostWei, ethUsd) ? (
                  <span className="block text-xs font-medium text-muted">
                    ≈ {formatWeiAsUsd(totalCostWei, ethUsd)}
                  </span>
                ) : null}
              </span>
            </div>
          </div>
        </Card>
      ) : null}

      {step === 3 ? (
        <Card className="flex flex-col gap-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-success-text" aria-hidden="true" />
            <h2 className="font-display text-lg font-extrabold text-text">{t('reviewHeading')}</h2>
          </div>

          <dl className="grid grid-cols-2 gap-y-2.5 rounded-md border border-border bg-surface-2/80 p-4 text-sm">
            <dt className="text-muted">{t('reviewToken')}</dt>
            <dd className="text-right font-semibold text-text">
              {values.name} (${cleanSymbol})
            </dd>
            <dt className="text-muted">{t('reviewAlloc')}</dt>
            <dd className="text-right font-mono text-text">
              {t('reviewAllocVal', {
                pct: (values.creatorAllocBps / 100).toFixed(1),
                days: PARAMS.VESTING_DURATION_DAYS,
              })}
            </dd>
            <dt className="text-muted">{t('reviewSeed')}</dt>
            <dd className="text-right font-mono text-text">
              {formatEth(seedWei)} ETH
              {formatWeiAsUsd(seedWei, ethUsd) ? (
                <span className="ml-1.5 text-xs text-muted">
                  ({formatWeiAsUsd(seedWei, ethUsd)})
                </span>
              ) : null}
            </dd>
            <dt className="text-muted">{t('reviewFee')}</dt>
            <dd className="text-right font-mono text-text">
              {formatEth(PARAMS.CREATION_FEE)} ETH
              {formatWeiAsUsd(PARAMS.CREATION_FEE, ethUsd) ? (
                <span className="ml-1.5 text-xs text-muted">
                  ({formatWeiAsUsd(PARAMS.CREATION_FEE, ethUsd)})
                </span>
              ) : null}
            </dd>
            <dt className="border-t border-border/70 pt-2 font-semibold text-text">
              {t('reviewTotal')}
            </dt>
            <dd className="border-t border-border/70 pt-2 text-right font-mono font-extrabold text-text">
              {formatEth(totalCostWei)} ETH
              {formatWeiAsUsd(totalCostWei, ethUsd) ? (
                <span className="ml-1.5 text-xs font-medium text-muted">
                  ({formatWeiAsUsd(totalCostWei, ethUsd)})
                </span>
              ) : null}
            </dd>
          </dl>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border bg-surface-2/80 p-3.5 text-xs leading-relaxed text-text">
            <input
              type="checkbox"
              checked={values.disclosed}
              onChange={(e) => {
                setLaunchError(null);
                form.setValue('disclosed', e.target.checked);
              }}
              className="mt-0.5 h-4 w-4"
            />
            <span>{t('disclosureAck')}</span>
          </label>

          {isConnected && ethBalance ? (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 text-xs ${
                insufficientBalance
                  ? 'border-warning/50 bg-warning/15 text-warning-text'
                  : 'border-border bg-surface-2/60 text-muted'
              }`}
            >
              <span>
                {expectedChain.name} balance:{' '}
                <strong className="font-mono text-text">
                  {formatEth(ethBalance.value)} ETH
                  {formatWeiAsUsd(ethBalance.value, ethUsd)
                    ? ` (${formatWeiAsUsd(ethBalance.value, ethUsd)})`
                    : ''}
                </strong>
              </span>
              {insufficientBalance ? (
                <a
                  href="https://faucet.giwa.io"
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Get test ETH from Giwa Faucet</span>
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </a>
              ) : null}
            </div>
          ) : null}

          {launchError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-danger/40 bg-danger/15 p-3 text-xs text-danger-text"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{launchError}</span>
              </div>
              {needsReconnect ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setLaunchError(null);
                    setNeedsReconnect(false);
                    disconnectWallet();
                    void open({ view: 'Connect' });
                  }}
                >
                  Reconnect Wallet
                </Button>
              ) : null}
            </div>
          ) : null}
        </Card>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <Button
          variant="secondary"
          disabled={step === 0}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
        >
          {t('back')}
        </Button>

        {step < steps.length - 1 ? (
          <Button
            variant="primary"
            disabled={
              (step === 0 && (!values.name || cleanSymbol.length < 2 || Boolean(symbolTaken))) ||
              (step === 2 && seedWei < PARAMS.MIN_SEED)
            }
            onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))}
          >
            {t('next')}
          </Button>
        ) : !isConnected ? (
          <Button variant="primary" size="lg" onClick={() => void open({ view: 'Connect' })}>
            <Wallet className="h-4 w-4" aria-hidden="true" />
            <span>Connect Wallet</span>
          </Button>
        ) : wrongNetwork ? (
          <Button
            variant="danger-trade"
            size="lg"
            loading={switching}
            onClick={switchToVerifiedChain}
          >
            <span>Switch to {expectedChain.name}</span>
          </Button>
        ) : (
          <Button variant="primary" size="lg" loading={submitting} onClick={onLaunch}>
            <Rocket className="h-4 w-4" aria-hidden="true" />
            <span>{t('launchBtn', { symbol: cleanSymbol || 'TOKEN' })}</span>
          </Button>
        )}
      </div>
    </div>
  );
}
