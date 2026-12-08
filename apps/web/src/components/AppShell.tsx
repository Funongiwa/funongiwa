'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { BookOpen, Compass, Moon, PlusCircle, Sun, Trophy, Wallet } from 'lucide-react';
import { useAccount, useConnect, useDisconnect } from 'wagmi';
import { Button, ModalSheet, shortAddress, Wordmark } from '@funongiwa/ui';
import { useTheme } from './Providers.js';

export function AppShell({ locale, children }: { locale: string; children: ReactNode }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const { address, isConnected } = useAccount();
  const { connect, connectors } = useConnect();
  const { disconnect } = useDisconnect();
  const [walletModalOpen, setWalletModalOpen] = useState(false);

  const otherLocale = locale === 'ko' ? 'en' : 'ko';
  const switchedPath = pathname.replace(/^\/(en|ko)/, `/${otherLocale}`) || `/${otherLocale}`;

  const navLinks = [
    { href: `/${locale}`, label: t('discover') },
    { href: `/${locale}/create`, label: t('create') },
    { href: `/${locale}/portfolio`, label: t('portfolio') },
    { href: `/${locale}/creator`, label: t('creator') },
    { href: `/${locale}/leaderboards`, label: t('leaderboards') },
    { href: `/${locale}/docs`, label: t('docs') },
    { href: `/${locale}/help`, label: t('help') },
  ];

  const mobileLinks = [
    { href: `/${locale}`, label: t('discover'), icon: Compass },
    { href: `/${locale}/create`, label: t('create'), icon: PlusCircle },
    { href: `/${locale}/portfolio`, label: t('portfolio'), icon: Wallet },
    { href: `/${locale}/leaderboards`, label: t('leaderboards'), icon: Trophy },
    { href: `/${locale}/docs`, label: t('docs'), icon: BookOpen },
  ];

  return (
    <div className="min-h-screen bg-bg pb-20 text-text md:pb-0">
      <header className="sticky top-0 z-sticky border-b border-border bg-surface/95 backdrop-blur">
        {/* Three-tile FunOnGiwa brand strip: Celadon · Tile Coral · Sun */}
        <div className="flex h-[3px] w-full" aria-hidden="true">
          <span className="flex-1 bg-celadon" />
          <span className="flex-1 bg-coral" />
          <span className="flex-1 bg-sun" />
        </div>

        <div className="mx-auto flex h-14 max-w-content items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href={`/${locale}`}
              className="inline-flex min-h-[44px] shrink-0 items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <Wordmark />
            </Link>
            <nav aria-label="Main navigation" className="hidden items-center gap-0.5 lg:flex">
              {navLinks.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex min-h-[44px] items-center whitespace-nowrap rounded-md px-2.5 text-sm font-medium transition-colors ${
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

            {isConnected && address ? (
              <Button variant="secondary" size="md" onClick={() => disconnect()}>
                <Wallet className="h-4 w-4" aria-hidden="true" />
                <span className="font-mono">{shortAddress(address)}</span>
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                aria-label={t('connectWallet')}
                onClick={() => {
                  if (connectors.length > 1) {
                    setWalletModalOpen(true);
                  } else if (connectors[0]) {
                    connect({ connector: connectors[0] });
                  }
                }}
              >
                <Wallet className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{t('connectWallet')}</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-content px-4 py-4 md:py-5">{children}</main>

      {/* Mobile bottom nav with >=44px touch targets and active state indicator */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-sticky grid grid-cols-5 border-t border-border bg-surface/95 px-1 py-1 backdrop-blur md:hidden"
      >
        {mobileLinks.map((item) => {
          const active = pathname === item.href;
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

      <ModalSheet
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        title={t('connectWallet')}
      >
        <div className="flex flex-col gap-2">
          {connectors.map((c) => (
            <Button
              key={c.uid}
              variant="secondary"
              size="lg"
              onClick={() => {
                connect({ connector: c });
                setWalletModalOpen(false);
              }}
            >
              {c.name}
            </Button>
          ))}
        </div>
      </ModalSheet>
    </div>
  );
}
