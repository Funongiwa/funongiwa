'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WagmiProvider } from 'wagmi';
import { NetworkBanner, ToastList, type ToastItem } from '@funongiwa/ui';
import { wagmiConfig } from '../lib/chain.js';
import { useVerifiedNetwork } from '../hooks/useVerifiedNetwork.js';

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue>({ pushToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

interface ThemeContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  toggleTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

function NetworkGuardMount() {
  const {
    wrongNetwork,
    expectedChain,
    switchToVerifiedChain,
    disconnectWallet,
    switchError,
    switching,
  } = useVerifiedNetwork();
  return (
    <NetworkBanner
      wrongNetwork={wrongNetwork}
      expectedChainName={expectedChain.name}
      expectedChainId={expectedChain.id}
      onSwitchNetwork={switchToVerifiedChain}
      onDisconnect={disconnectWallet}
      errorMessage={switchError}
      switching={switching}
    />
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    const stored = window.localStorage.getItem('fog-theme');
    if (stored === 'light' || stored === 'dark') {
      setTheme(stored);
      document.documentElement.setAttribute('data-theme', stored);
    } else {
      setTheme('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      window.localStorage.setItem('fog-theme', next);
      return next;
    });
  }, []);

  const pushToast = useCallback((t: Omit<ToastItem, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { ...t, id }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <ThemeContext.Provider value={{ theme, toggleTheme }}>
          <ToastContext.Provider value={{ pushToast }}>
            <NetworkGuardMount />
            {children}
            <ToastList toasts={toasts} onDismiss={dismissToast} />
          </ToastContext.Provider>
        </ThemeContext.Provider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
