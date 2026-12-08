import { defineConfig, devices } from '@playwright/test';

const useSystemBrowser = process.env['PLAYWRIGHT_CHANNEL'] as 'chrome' | 'msedge' | undefined;
const port = Number(process.env['E2E_PORT'] ?? '3005');
const baseURL = process.env['E2E_BASE_URL'] ?? `http://localhost:${port}`;

const baseEnv: Record<string, string> = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  ),
);

export default defineConfig({
  testDir: './e2e',
  snapshotPathTemplate: '{testDir}/__snapshots__/{arg}{ext}',
  timeout: 45_000,
  retries: 0,
  expect: {
    toHaveScreenshot: {
      animations: 'disabled',
      maxDiffPixelRatio: 0.04,
    },
  },
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'on-first-retry',
    ...(useSystemBrowser ? { channel: useSystemBrowser } : {}),
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(useSystemBrowser ? { channel: useSystemBrowser } : {}),
      },
    },
  ],
  webServer: process.env['E2E_SKIP_WEBSERVER']
    ? undefined
    : [
        {
          command: 'pnpm --dir ../.. --filter @funongiwa/api start',
          url: 'http://127.0.0.1:4000/healthz',
          reuseExistingServer: true,
          timeout: 30_000,
          env: {
            ...baseEnv,
            PORT: '4000',
            API_SEED_DEMO: 'true',
            NO_PROXY: '127.0.0.1,localhost',
            HTTP_PROXY: '',
            HTTPS_PROXY: '',
          },
        },
        {
          command: `pnpm exec next start -p ${port}`,
          url: `${baseURL}/en`,
          reuseExistingServer: false,
          timeout: 60_000,
          env: {
            ...baseEnv,
            NO_PROXY: '127.0.0.1,localhost',
            HTTP_PROXY: '',
            HTTPS_PROXY: '',
          },
        },
      ],
});
