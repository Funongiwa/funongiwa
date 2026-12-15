'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useAppKit } from '@reown/appkit/react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Compass,
  Copy,
  Droplets,
  ExternalLink,
  LogOut,
  Moon,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trophy,
  Wallet,
} from 'lucide-react';
import { useAccount, useBalance, useDisconnect } from 'wagmi';
import {
  Button,
  formatEth,
  formatUsd,
  formatWeiAsUsd,
  ModalSheet,
  shortAddress,
  Wordmark,
} from '@funongiwa/ui';
import { EXPECTED_CHAIN_ID, getActiveDeployment, getExpectedChain } from '../lib/chain.js';
import { useEthUsdPrice } from '../hooks/useEthUsdPrice.js';
import { useVerifiedNetwork } from '../hooks/useVerifiedNetwork.js';
import { useTheme } from './Providers.js';

const FAUCET_URL = 'https://faucet.giwa.io';
const GITHUB_URL = 'https://github.com/Funongiwa/funongiwa';

export function AppShell({ locale, children }: { locale: string; children: ReactNode }) {
  const t = useTranslations('nav');
  const tFooter = useTranslations('footer');
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { open } = useAppKit();
  const { address, isConnected, connector } = useAccount();
  const { disconnect } = useDisconnect();
  const { data: ethBalance } = useBalance({ address, chainId: EXPECTED_CHAIN_ID });
  const { ethUsd } = useEthUsdPrice();
  const { wrongNetwork, switching, switchToVerifiedChain } = useVerifiedNetwork();
  const [walletSheetOpen, setWalletSheetOpen] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);

  const walletBalanceUsd = ethBalance ? formatWeiAsUsd(ethBalance.value, ethUsd) : null;
  const ethPriceFormatted = ethUsd ? formatUsd(ethUsd) : null;

  const expectedChain = getExpectedChain();
  const deployment = getActiveDeployment();
  const explorerUrl =
    expectedChain.blockExplorers?.default.url ?? 'https://sepolia-explorer.giwa.io';
  const isLiveTestnet = EXPECTED_CHAIN_ID === 91342;
  const networkLabel = isLiveTestnet ? t('networkLive') : t('networkLocal');

  const otherLocale = locale === 'ko' ? 'en' : 'ko';
  const switchedPath = pathname.replace(/^\/(en|ko)/, `/${otherLocale}`) || `/${otherLocale}`;

  const navLinks = [
    { href: `/${locale}`, label: t('discover') },
    { href: `/${locale}/create`, label: t('create') },
    { href: `/${locale}/portfolio`, label: t('portfolio') },
    { href: `/${locale}/creator`, label: t('creator') },
    { href: `/${locale}/leaderboards`, label: t('leaderboards') },
    { href: `/${locale}/docs`, label: t('docs') },
  ];

  const mobileLinks = [
    { href: `/${locale}`, label: t('discover'), icon: Compass },
    { href: `/${locale}/create`, label: t('create'), icon: PlusCircle },
    { href: `/${locale}/portfolio`, label: t('portfolio'), icon: Wallet },
    { href: `/${locale}/leaderboards`, label: t('leaderboards'), icon: Trophy },
    { href: `/${locale}/docs`, label: t('docs'), icon: BookOpen },
  ];

  const isNavActive = (href: string): boolean => {
    if (href === `/${locale}`) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="flex min-h-screen flex-col bg-bg pb-20 text-text md:pb-0">
      <header className="sticky top-0 z-sticky border-b border-border bg-surface/90 backdrop-blur-md">
        {/* Three-tile FunOnGiwa brand strip: Celadon · Tile Coral · Sun */}
        <div className="flex h-[3px] w-full" aria-hidden="true">
          <span className="flex-1 bg-celadon" />
          <span className="flex-1 bg-coral" />
          <span className="flex-1 bg-sun" />
        </div>

        <div className="mx-auto flex min-h-[60px] max-w-content items-center justify-between gap-3 px-4 py-2">
          <div className="flex min-w-0 items-center gap-4">
            <Link
              href={`/${locale}`}
              className="inline-flex min-h-[44px] shrink-0 items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <Wordmark />
            </Link>
            <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
              {navLinks.map((item) => {
                const active = isNavActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex min-h-[44px] items-center whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-primary/20 font-semibold text-text'
                        : 'text-muted hover:bg-surface-2 hover:text-text'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="hidden items-center gap-1.5 rounded-pill border border-border bg-surface-2 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-text xl:inline-flex">
              <span className="h-2 w-2 rounded-full bg-celadon" aria-hidden="true" />
              <span>{networkLabel}</span>
            </span>

            <Link
              href={switchedPath}
              className="inline-flex h-[44px] min-w-[44px] items-center justify-center rounded-md border border-border bg-surface px-2.5 font-mono text-xs font-semibold text-text transition-colors hover:bg-surface-2"
              aria-label={`${locale.toUpperCase()} — Switch language`}
            >
              {locale.toUpperCase()}
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-md border border-border bg-surface text-text transition-colors hover:bg-surface-2"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {wrongNetwork ? (
              <Button
                variant="danger-trade"
                size="md"
                loading={switching}
                onClick={switchToVerifiedChain}
              >
                <span className="text-xs font-bold">{t('switchNetwork')}</span>
              </Button>
            ) : isConnected && address ? (
              <Button variant="secondary" size="md" onClick={() => setWalletSheetOpen(true)}>
                <Wallet className="h-4 w-4" aria-hidden="true" />
                {ethBalance ? (
                  <span className="hidden font-mono text-xs text-muted sm:inline">
                    {formatEth(ethBalance.value)} ETH
                    {walletBalanceUsd ? ` (${walletBalanceUsd})` : ''} ·
                  </span>
                ) : null}
                <span className="font-mono text-xs font-semibold">{shortAddress(address)}</span>
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                aria-label={t('connectWallet')}
                onClick={() => void open({ view: 'Connect' })}
              >
                <Wallet className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{t('connectWallet')}</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Subtle network utility strip — live chain status, verified factory & faucet */}
      <div className="border-b border-border/70 bg-surface-2/60">
        <div className="mx-auto flex max-w-content flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-1 text-xs">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-text">
              <span className="h-1.5 w-1.5 rounded-full bg-celadon" aria-hidden="true" />
              <span>
                {networkLabel} · #{EXPECTED_CHAIN_ID}
              </span>
            </span>
            {deployment?.factory &&
            deployment.factory !== '0x0000000000000000000000000000000000000000' ? (
              <a
                href={`${explorerUrl}/address/${deployment.factory}`}
                target="_blank"
                rel="noreferrer noopener"
                className="hidden min-h-[28px] items-center gap-1 font-mono text-[11px] text-muted transition-colors hover:text-text sm:inline-flex"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                <span>
                  {t('networkBarFactory')}: {shortAddress(deployment.factory)}
                </span>
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : null}
          </div>

          <div className="flex items-center gap-3">
            {ethPriceFormatted ? (
              <span className="hidden items-center gap-1 font-mono text-[11px] font-semibold text-text sm:inline-flex">
                <span className="text-muted">ETH</span>
                <span>{ethPriceFormatted}</span>
              </span>
            ) : null}
            <a
              href={FAUCET_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex min-h-[28px] items-center gap-1 font-medium text-muted transition-colors hover:text-text"
            >
              <Droplets className="h-3.5 w-3.5 text-info-text" aria-hidden="true" />
              <span>{t('faucet')}</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
            <a
              href={explorerUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="hidden min-h-[28px] items-center gap-1 font-medium text-muted transition-colors hover:text-text md:inline-flex"
            >
              <span>{tFooter('explorer')}</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-content flex-1 px-4 py-5 md:py-6">{children}</main>

      {/* Site-wide footer */}
      <footer className="mt-10 border-t border-border bg-surface/80 pb-8 pt-8">
        <div className="mx-auto flex max-w-content flex-col gap-8 px-4">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
            <div className="flex flex-col gap-3 md:col-span-5">
              <div className="flex items-center gap-3">
                <Wordmark />
              </div>
              <p className="font-display text-sm font-bold text-text">{tFooter('tagline')}</p>
              <p className="max-w-sm text-xs leading-relaxed text-muted">
                {tFooter('description')}
              </p>
              <div className="flex items-center gap-1.5 pt-1" aria-hidden="true">
                <span className="h-1.5 w-6 rounded-pill bg-celadon" />
                <span className="h-1.5 w-4 rounded-pill bg-coral" />
                <span className="h-1.5 w-3 rounded-pill bg-sun" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 md:col-span-7">
              <div className="flex flex-col gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-text">
                  {tFooter('colProduct')}
                </p>
                <ul className="flex flex-col gap-1 text-xs text-muted">
                  <li>
                    <Link
                      href={`/${locale}`}
                      className="inline-flex min-h-[32px] items-center transition-colors hover:text-text"
                    >
                      {t('discover')}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={`/${locale}/create`}
                      className="inline-flex min-h-[32px] items-center transition-colors hover:text-text"
                    >
                      {t('create')}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={`/${locale}/leaderboards`}
                      className="inline-flex min-h-[32px] items-center transition-colors hover:text-text"
                    >
                      {t('leaderboards')}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={`/${locale}/portfolio`}
                      className="inline-flex min-h-[32px] items-center transition-colors hover:text-text"
                    >
                      {t('portfolio')}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={`/${locale}/creator`}
                      className="inline-flex min-h-[32px] items-center transition-colors hover:text-text"
                    >
                      {t('creator')}
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="flex flex-col gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-text">
                  {tFooter('colProtocol')}
                </p>
                <ul className="flex flex-col gap-1 text-xs text-muted">
                  <li>
                    <Link
                      href={`/${locale}/docs`}
                      className="inline-flex min-h-[32px] items-center transition-colors hover:text-text"
                    >
                      {t('docs')}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={`/${locale}/help`}
                      className="inline-flex min-h-[32px] items-center transition-colors hover:text-text"
                    >
                      {t('help')}
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="flex flex-col gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-text">
                  {tFooter('colNetwork')}
                </p>
                <ul className="flex flex-col gap-1 text-xs text-muted">
                  <li>
                    <a
                      href={explorerUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex min-h-[32px] items-center gap-1 transition-colors hover:text-text"
                    >
                      <span>{tFooter('explorer')}</span>
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </li>
                  <li>
                    <a
                      href={FAUCET_URL}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex min-h-[32px] items-center gap-1 transition-colors hover:text-text"
                    >
                      <span>{tFooter('faucet')}</span>
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </li>
                  <li>
                    <a
                      href={GITHUB_URL}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex min-h-[32px] items-center gap-1 transition-colors hover:text-text"
                    >
                      <span>{tFooter('github')}</span>
                      <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-border/70 pt-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
            <p>{tFooter('riskNote')}</p>
            <p className="shrink-0 font-mono text-[11px]">{tFooter('copyright')}</p>
          </div>
        </div>
      </footer>

      {/* Mobile bottom nav with >=44px touch targets and active state indicator */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-sticky grid grid-cols-5 border-t border-border bg-surface/95 px-1 py-1 backdrop-blur-md md:hidden"
      >
        {mobileLinks.map((item) => {
          const active = isNavActive(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-sm px-2 text-[11px] font-medium transition-colors ${
                active ? 'bg-primary/20 font-semibold text-text' : 'text-muted hover:text-text'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Instant FunOnGiwa Wallet Account Sheet with live ETH + USD balance */}
      {isConnected && address ? (
        <ModalSheet
          open={walletSheetOpen}
          onClose={() => setWalletSheetOpen(false)}
          title={connector?.name ? `${connector.name} · ${networkLabel}` : networkLabel}
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-col items-center gap-1.5 rounded-lg border border-border bg-surface-2/80 p-5 text-center">
              <span className="inline-flex items-center gap-1.5 rounded-pill border border-border bg-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-text">
                <span className="h-2 w-2 rounded-full bg-celadon" aria-hidden="true" />
                <span>{shortAddress(address)}</span>
              </span>
              <p className="mt-2 font-mono text-3xl font-extrabold tabular-nums text-text">
                {ethBalance ? `${formatEth(ethBalance.value)} ETH` : '0 ETH'}
              </p>
              {walletBalanceUsd ? (
                <p className="font-mono text-sm font-semibold tabular-nums text-primary">
                  ≈ {walletBalanceUsd} USD
                </p>
              ) : null}
              {ethPriceFormatted ? (
                <p className="mt-0.5 font-mono text-[11px] text-muted">
                  1 ETH = {ethPriceFormatted} USD
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(address);
                  setCopiedAddr(true);
                  setTimeout(() => setCopiedAddr(false), 1800);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-semibold text-text transition-colors hover:bg-surface-2"
              >
                {copiedAddr ? (
                  <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                )}
                <span>{copiedAddr ? 'Copied' : 'Copy address'}</span>
              </button>
              <a
                href={`${explorerUrl}/address/${address}`}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-semibold text-text transition-colors hover:bg-surface-2"
              >
                <span>{tFooter('explorer')}</span>
                <ExternalLink className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              </a>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Link
                href={`/${locale}/portfolio`}
                onClick={() => setWalletSheetOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-border bg-surface-2/70 px-3 text-xs font-semibold text-text transition-colors hover:bg-surface-2"
              >
                <Wallet className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                <span>{t('portfolio')}</span>
              </Link>
              <a
                href={FAUCET_URL}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border border-border bg-surface-2/70 px-3 text-xs font-semibold text-text transition-colors hover:bg-surface-2"
              >
                <Droplets className="h-3.5 w-3.5 text-info-text" aria-hidden="true" />
                <span>{t('faucet')}</span>
              </a>
            </div>

            <div className="flex items-center gap-2 border-t border-border pt-3">
              <Button
                variant="secondary"
                size="md"
                className="flex-1"
                onClick={() => {
                  setWalletSheetOpen(false);
                  void open({ view: 'Connect' });
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Switch wallet</span>
              </Button>
              <Button
                variant="danger-trade"
                size="md"
                className="flex-1"
                onClick={() => {
                  setWalletSheetOpen(false);
                  disconnect();
                }}
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('disconnect')}</span>
              </Button>
            </div>
          </div>
        </ModalSheet>
      ) : null}
    </div>
  );
}
