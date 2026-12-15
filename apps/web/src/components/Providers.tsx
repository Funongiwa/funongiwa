'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createAppKit, useAppKitTheme } from '@reown/appkit/react';
import { cookieToInitialState, WagmiProvider, type Config } from 'wagmi';
import { NetworkBanner, ToastList, type ToastItem } from '@funongiwa/ui';
import {
  appKitMetadata,
  appKitNetworks,
  REOWN_PROJECT_ID,
  wagmiAdapter,
  wagmiConfig,
} from '../lib/chain.js';
import { useVerifiedNetwork } from '../hooks/useVerifiedNetwork.js';

// Initialize Reown AppKit once at module scope (per Next.js + Wagmi best practice)
// Disable mainnet-only cloud widgets (onramp/swaps/send/history/analytics) so wallet connect loads fast on Giwa Sepolia.
createAppKit({
  adapters: [wagmiAdapter],
  networks: appKitNetworks,
  defaultNetwork: appKitNetworks[0],
  projectId: REOWN_PROJECT_ID,
  metadata: appKitMetadata,
  themeMode: 'dark',
  themeVariables: {
    '--w3m-accent': '#7ED6BE',
    '--w3m-border-radius-master': '2px',
  },
  enableWalletGuide: false,
  features: {
    analytics: false,
    email: false,
    socials: false,
    swaps: false,
    onramp: false,
    send: false,
    history: false,
  },
});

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

function AppKitThemeSync({ theme }: { theme: 'light' | 'dark' }) {
  const { setThemeMode } = useAppKitTheme();
  useEffect(() => {
    setThemeMode(theme);
  }, [setThemeMode, theme]);
  return null;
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

export function Providers({
  children,
  cookies = null,
}: {
  children: ReactNode;
  cookies?: string | null;
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: 2,
          },
        },
      }),
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const initialState = cookieToInitialState(wagmiConfig as Config, cookies);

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
    <WagmiProvider config={wagmiConfig as Config} initialState={initialState}>
      <QueryClientProvider client={queryClient}>
        <ThemeContext.Provider value={{ theme, toggleTheme }}>
          <ToastContext.Provider value={{ pushToast }}>
            <AppKitThemeSync theme={theme} />
            <NetworkGuardMount />
            {children}
            <ToastList toasts={toasts} onDismiss={dismissToast} />
          </ToastContext.Provider>
        </ThemeContext.Provider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
