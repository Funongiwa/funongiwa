'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, CheckCircle2, Upload } from 'lucide-react';
import { parseEther } from 'viem';
import { useAccount, usePublicClient, useReadContract, useWriteContract } from 'wagmi';
import { PARAMS } from '@funongiwa/config';
import { launchFactoryAbi } from '@funongiwa/sdk/abi';
import { decodeContractError } from '@funongiwa/sdk/errors';
import { estimatedGraduationFloorRatioBps, getSeedTier } from '@funongiwa/sdk/math';
import {
  Badge,
  Button,
  Card,
  FormField,
  formatBpsPercent,
  formatEth,
  formatTokenCompact,
  SeedBadge,
  TokenAvatar,
} from '@funongiwa/ui';
import { uploadMetadata } from '../../lib/api.js';
import { getActiveDeployment } from '../../lib/chain.js';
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
    .refine((v) => Number(v) >= Number(PARAMS.MIN_SEED) / 1e18, 'Minimum seed is 0.1 ETH'),
  disclosed: z.boolean(),
});

type CreateFormValues = z.infer<typeof CreateSchema>;

export function CreateWizard({ locale }: { locale: string }) {
  const t = useTranslations('create');
  const uiLocale: 'en' | 'ko' = locale === 'ko' ? 'ko' : 'en';
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const { pushToast } = useToast();
  const deployment = getActiveDeployment();

  const steps = [t('steps.details'), t('steps.rules'), t('steps.seed'), t('steps.review')] as const;
  const gradEth = formatEth(PARAMS.GRAD_RAISE);
  const minSeedStr = formatEth(PARAMS.MIN_SEED);
  const curvePct = Number((PARAMS.CURVE_TOKENS * 100n) / PARAMS.REF_SUPPLY);
  const poolPct = Number((PARAMS.POOL_TOKENS * 100n) / PARAMS.REF_SUPPLY);

  const [step, setStep] = useState(0);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [launchedAddr, setLaunchedAddr] = useState<string | null>(null);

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
      seedEth: '0.1',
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
      return parseEther(values.seedEth || '0.1');
    } catch {
      return PARAMS.MIN_SEED;
    }
  })();

  const floorRatioBps = estimatedGraduationFloorRatioBps(seedWei);
  const totalCostWei = seedWei + PARAMS.CREATION_FEE;

  const onLaunch = async () => {
    if (!address || !publicClient || !deployment) {
      pushToast({ kind: 'error', message: t('toastConnect') });
      return;
    }
    if (!values.disclosed) {
      pushToast({ kind: 'error', message: t('toastAcceptDisclosure') });
      return;
    }
    setSubmitting(true);
    try {
      let metadataURI = 'ipfs://bafkreidefault';
      let metadataHash: `0x${string}` =
        '0x0000000000000000000000000000000000000000000000000000000000000001';

      if (imageFile) {
        const fd = new FormData();
        fd.append('image', imageFile);
        fd.append('name', values.name);
        fd.append('symbol', cleanSymbol);
        fd.append('description', values.description);
        if (values.x) fd.append('x', values.x);
        if (values.telegram) fd.append('telegram', values.telegram);
        if (values.website) fd.append('website', values.website);
        const pinned = await uploadMetadata(fd);
        metadataURI = pinned.metadataURI;
        metadataHash = pinned.metadataHash;
      }

      const { request } = await publicClient.simulateContract({
        address: deployment.factory as `0x${string}`,
        abi: launchFactoryAbi,
        functionName: 'createLaunch',
        args: [
          {
            name: values.name,
            symbol: cleanSymbol,
            metadataURI,
            metadataHash,
            creatorAllocBps: values.creatorAllocBps,
          },
        ],
        value: totalCostWei,
        account: address,
      });

      const txHash = await writeContractAsync(request);
      pushToast({ kind: 'pending', message: t('toastLaunching') });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      const launchedToken = receipt.logs[0]?.address ?? deployment.factory;
      setLaunchedAddr(launchedToken);
      pushToast({ kind: 'success', message: t('toastLaunched', { symbol: cleanSymbol }) });
    } catch (err) {
      const decoded = decodeContractError(err, [launchFactoryAbi]);
      pushToast({ kind: 'error', message: decoded.errorName ?? t('toastFailed') });
    } finally {
      setSubmitting(false);
    }
  };

  if (launchedAddr) {
    return (
      <Card className="mx-auto flex max-w-xl flex-col items-center gap-5 p-8 text-center">
        <CheckCircle2 className="h-12 w-12 text-success-text" aria-hidden="true" />
        <h1 className="font-display text-2xl font-extrabold text-text">
          {t('liveHeading', { symbol: cleanSymbol })}
        </h1>
        <p className="text-sm text-muted">{t('liveSubtitle')}</p>
        <div className="flex flex-wrap gap-3">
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
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div className="tile-hero-pattern-ink rounded-md border border-border bg-ink px-5 py-4 text-cloud">
        <h1 className="font-display text-2xl font-extrabold text-cloud md:text-3xl">
          {t('title')}
        </h1>
        <p className="mt-1 text-sm text-[#B9C2CF]">{t('subtitle', { gradEth })}</p>
      </div>

      {/* Progress bar — responsive 2x2 on narrow mobile, 4-col on sm+ */}
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={t('stepsAria')}>
        {steps.map((label, idx) => (
          <li
            key={label}
            className={`flex min-h-[40px] items-center justify-center rounded-md border px-3 py-2 text-center text-xs font-medium ${
              idx === step
                ? 'border-primary bg-primary font-semibold text-on-primary'
                : idx < step
                  ? 'border-highlight/50 bg-highlight/20 font-semibold text-text'
                  : 'border-border bg-surface text-muted'
            }`}
          >
            {label}
          </li>
        ))}
      </ol>

      {step === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <Card className="flex flex-col gap-4 md:col-span-7">
            <FormField id="create-image" label={t('imageLabel')}>
              <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed border-border bg-surface-2 p-4 text-sm text-muted hover:text-text">
                <Upload className="h-5 w-5" aria-hidden="true" />
                <span>{imageFile ? imageFile.name : t('chooseImage')}</span>
                <input
                  id="create-image"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    setImageFile(f);
                    if (f) setImagePreview(URL.createObjectURL(f));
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
                className="h-[44px] rounded-sm border border-border bg-surface px-3 text-sm text-text"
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
                className="h-[44px] rounded-sm border border-border bg-surface px-3 font-mono text-sm text-text"
              />
            </FormField>

            <FormField id="create-desc" label={t('descriptionLabel')}>
              <textarea
                id="create-desc"
                rows={3}
                {...form.register('description')}
                className="rounded-sm border border-border bg-surface p-3 text-sm text-text"
              />
            </FormField>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField id="create-x" label={t('xLabel')}>
                <input
                  id="create-x"
                  {...form.register('x')}
                  placeholder="https://x.com/..."
                  className="h-[44px] rounded-sm border border-border bg-surface px-3 text-xs text-text"
                />
              </FormField>
              <FormField id="create-tg" label={t('telegramLabel')}>
                <input
                  id="create-tg"
                  {...form.register('telegram')}
                  placeholder="https://t.me/..."
                  className="h-[44px] rounded-sm border border-border bg-surface px-3 text-xs text-text"
                />
              </FormField>
              <FormField id="create-web" label={t('websiteLabel')}>
                <input
                  id="create-web"
                  {...form.register('website')}
                  placeholder="https://..."
                  className="h-[44px] rounded-sm border border-border bg-surface px-3 text-xs text-text"
                />
              </FormField>
            </div>
          </Card>

          <Card className="flex flex-col gap-3 md:col-span-5">
            <h2 className="font-display text-sm font-extrabold text-muted">
              {t('previewHeading')}
            </h2>
            <div className="rounded-lg border border-border bg-bg p-4">
              <div className="flex items-center gap-3">
                <TokenAvatar
                  symbol={cleanSymbol || 'TKN'}
                  name={values.name || t('previewDefaultName')}
                  imageUrl={imagePreview}
                  size={48}
                />
                <div>
                  <p className="font-display text-base font-extrabold text-text">
                    {values.name || t('previewDefaultName')}
                  </p>
                  <p className="font-mono text-xs text-muted">${cleanSymbol || 'TICKER'}</p>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted">
                {values.description || t('previewDefaultDesc')}
              </p>
              <div className="mt-3 flex items-center gap-2">
                <Badge tone="neutral">{t('preBondBadge')}</Badge>
                <SeedBadge tier={getSeedTier(seedWei)} />
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      {step === 1 ? (
        <Card className="flex flex-col gap-5">
          <h2 className="font-display text-lg font-extrabold text-text">{t('rulesHeading')}</h2>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <div className="rounded-md border border-border bg-surface-2 p-3">
              <p className="text-muted">{t('curveSupplyLabel')}</p>
              <p className="mt-1 font-mono text-base font-semibold text-text">
                {formatTokenCompact(PARAMS.CURVE_TOKENS, uiLocale)} ({curvePct}%)
              </p>
            </div>
            <div className="rounded-md border border-border bg-surface-2 p-3">
              <p className="text-muted">{t('poolSupplyLabel')}</p>
              <p className="mt-1 font-mono text-base font-semibold text-text">
                {formatTokenCompact(PARAMS.POOL_TOKENS, uiLocale)} ({poolPct}%)
              </p>
            </div>
            <div className="rounded-md border border-border bg-surface-2 p-3">
              <p className="text-muted">{t('gradRaiseLabel')}</p>
              <p className="mt-1 font-mono text-base font-semibold text-text">{gradEth} ETH</p>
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
              className="w-full accent-text"
            />
          </FormField>

          <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface-2 p-3 text-xs font-medium text-text">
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
              },
              {
                label: t('tierStandard'),
                eth: formatEth(PARAMS.SEED_TIER_STANDARD),
                tier: 'standard' as const,
              },
              {
                label: t('tierDeep'),
                eth: formatEth(PARAMS.SEED_TIER_DEEP),
                tier: 'deep' as const,
              },
            ].map((opt) => (
              <button
                key={opt.tier}
                type="button"
                onClick={() => form.setValue('seedEth', opt.eth)}
                className={`flex flex-col items-start gap-2 rounded-lg border p-4 text-left ${
                  values.seedEth === opt.eth
                    ? 'border-text bg-surface-2'
                    : 'border-border bg-surface'
                }`}
              >
                <SeedBadge tier={opt.tier} />
                <span className="font-mono text-xl font-semibold text-text">{opt.eth} ETH</span>
                <span className="text-xs text-muted">
                  {t('estFloorAtGrad', {
                    ratio: formatBpsPercent(estimatedGraduationFloorRatioBps(parseEther(opt.eth))),
                  })}
                </span>
              </button>
            ))}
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
              className="h-[44px] max-w-xs rounded-sm border border-border bg-surface px-3 font-mono text-base text-text"
            />
          </FormField>

          <div className="rounded-md border border-border bg-surface-2 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">{t('estFloorRow')}</span>
              <span className="font-mono font-semibold text-text">
                {formatBpsPercent(floorRatioBps)}
              </span>
            </div>
            <div className="mt-2 flex justify-between">
              <span className="text-muted">
                {t('totalUpfrontRow', { feeEth: formatEth(PARAMS.CREATION_FEE) })}
              </span>
              <span className="font-mono font-semibold text-text">
                {t('totalUpfrontVal', { totalEth: formatEth(totalCostWei) })}
              </span>
            </div>
          </div>
        </Card>
      ) : null}

      {step === 3 ? (
        <Card className="flex flex-col gap-5">
          <h2 className="font-display text-lg font-extrabold text-text">{t('reviewHeading')}</h2>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-muted">{t('reviewToken')}</dt>
            <dd className="text-right font-medium text-text">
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
            <dd className="text-right font-mono text-text">{formatEth(seedWei)} ETH</dd>
            <dt className="text-muted">{t('reviewFee')}</dt>
            <dd className="text-right font-mono text-text">{formatEth(PARAMS.CREATION_FEE)} ETH</dd>
            <dt className="text-muted">{t('reviewTotal')}</dt>
            <dd className="text-right font-mono font-semibold text-text">
              {formatEth(totalCostWei)} ETH
            </dd>
          </dl>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-border bg-surface-2 p-3 text-xs text-text">
            <input
              type="checkbox"
              checked={values.disclosed}
              onChange={(e) => form.setValue('disclosed', e.target.checked)}
              className="mt-0.5"
            />
            <span>{t('disclosureAck')}</span>
          </label>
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
              step === 0 && (!values.name || cleanSymbol.length < 2 || Boolean(symbolTaken))
            }
            onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))}
          >
            {t('next')}
          </Button>
        ) : (
          <Button variant="primary" size="lg" loading={submitting} onClick={onLaunch}>
            {t('launchBtn', { symbol: cleanSymbol || 'TOKEN' })}
          </Button>
        )}
      </div>
    </div>
  );
}
