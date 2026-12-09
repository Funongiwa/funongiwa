import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const __dirname = dirname(fileURLToPath(import.meta.url));
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

function extractOrigin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

const dynamicConnectOrigins = [
  extractOrigin(process.env['NEXT_PUBLIC_API_URL']),
  extractOrigin(process.env['NEXT_PUBLIC_WS_URL']),
  extractOrigin(process.env['NEXT_PUBLIC_RPC_URL']),
].filter((v): v is string => Boolean(v));

const connectSources = Array.from(
  new Set([
    "'self'",
    'http://127.0.0.1:*',
    'ws://127.0.0.1:*',
    'http://localhost:*',
    'ws://localhost:*',
    'https://sepolia-rpc.giwa.io',
    'https://*.giwa.io',
    'wss://*.giwa.io',
    'https://*.up.railway.app',
    'wss://*.up.railway.app',
    'https://funongiwa.fun',
    'https://*.funongiwa.fun',
    'wss://*.funongiwa.fun',
    'https://*.walletconnect.com',
    'wss://*.walletconnect.com',
    'https://*.walletconnect.org',
    'wss://*.walletconnect.org',
    'https://*.reown.com',
    'wss://*.reown.com',
    'https://*.web3modal.org',
    'https://*.web3modal.com',
    'https://cca-lite.coinbase.com',
    ...dynamicConnectOrigins,
  ]),
).join(' ');

const cspHeader = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' https://fonts.gstatic.com https://fonts.reown.com data:",
  `connect-src ${connectSources}`,
  "frame-src 'self' https://verify.walletconnect.org https://verify.walletconnect.com https://secure.walletconnect.org https://secure.walletconnect.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const nextConfig: NextConfig = {
  outputFileTracingRoot: resolve(__dirname, '../..'),
  transpilePackages: ['@funongiwa/ui', '@funongiwa/sdk', '@funongiwa/config'],
  experimental: {
    optimizePackageImports: ['lucide-react', '@funongiwa/ui'],
  },
  webpack: (config) => {
    config.externals = Array.isArray(config.externals)
      ? [...config.externals, 'pino-pretty', 'lokijs', 'encoding']
      : config.externals;
    config.resolve.extensionAlias = {
      '.js': ['.ts', '.tsx', '.js'],
      '.mjs': ['.mts', '.mjs'],
    };
    config.resolve.alias = {
      ...config.resolve.alias,
      '@react-native-async-storage/async-storage': false,
      'pino-pretty': false,
      '@coinbase/cdp-sdk': false,
      '@base-org/account': false,
    };
    return config;
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: cspHeader },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
