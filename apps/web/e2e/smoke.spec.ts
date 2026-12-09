import { expect, test } from '@playwright/test';
import { PARAMS } from '@funongiwa/config/params';

function formatEth(wei: bigint): string {
  if (wei === 0n) return '0';
  const num = Number(wei) / 1e18;
  if (num > 0 && num < 0.0001) return '<0.0001';
  return Number(num.toPrecision(4)).toString();
}

const BANNED_COPY = /\b(safe|guaranteed|rug-proof|risk-free|no-risk|sure thing)\b/i;
const GRADUATED_TOKEN = '0x1111111111111111111111111111111111111111';
const PREBOND_TOKEN = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const GRAD_VAULT_ETH =
  (PARAMS.GRAD_RAISE * BigInt(PARAMS.VAULT_SHARE_BPS)) / BigInt(PARAMS.BPS_DENOM);
const DEEP_UPFRONT_ETH = formatEth(PARAMS.SEED_TIER_DEEP + PARAMS.CREATION_FEE);
const STD_SIM_VAULT_ETH = formatEth(PARAMS.SEED_TIER_STANDARD + GRAD_VAULT_ETH);
const DEEP_SIM_VAULT_ETH = formatEth(PARAMS.SEED_TIER_DEEP + GRAD_VAULT_ETH);
const DEEP_SEED_ETH = formatEth(PARAMS.SEED_TIER_DEEP);

test.describe('FunOnGiwa Web E2E', () => {
  test('Discover page renders EN and KO locales, search, tabs, theme toggle, and zero banned words', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/en');
    await expect(page.getByRole('heading', { name: 'Discover launches on Giwa' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Giwa Roof Tile' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Celadon Cat' })).toBeVisible();

    // Filter by search
    await page.getByPlaceholder('Search by name, ticker, or address').fill('CLDN');
    await expect(page.getByRole('heading', { name: 'Celadon Cat' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Giwa Roof Tile' })).toHaveCount(0);
    await page.getByPlaceholder('Search by name, ticker, or address').fill('');

    // Toggle dark theme and verify data-theme attribute
    await page.getByRole('button', { name: /Switch to (dark|light) theme/ }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', /(dark|light)/);

    // Zero banned words on rendered DOM
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(BANNED_COPY);

    // Switch to Korean locale
    await page.getByRole('link', { name: 'Switch language' }).click();
    await expect(page).toHaveURL(/\/ko/);
    await expect(
      page.getByRole('heading', { name: 'Giwa에서 새로운 토큰 둘러보기' }),
    ).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });

  test('Graduated token page shows Trust Badge, chart/data-table toggle, FloorPanel, and Market vs Floor sell cards', async ({
    page,
  }) => {
    await page.goto(`/en/token/${GRADUATED_TOKEN}`);
    await expect(page.getByRole('heading', { name: 'Giwa Roof Tile' })).toBeVisible();
    await expect(page.getByText('Official pool')).toBeVisible();
    await expect(page.getByText('Reserve-backed exit value')).toBeVisible();

    // Accessible chart data-table toggle (Section 12.11)
    await page.getByRole('button', { name: 'Data table' }).click();
    await expect(page.getByRole('table')).toBeVisible();

    // Switch TradeBox to Sell and verify Market vs Floor comparison cards (Section 12.9)
    await page.getByRole('tab', { name: 'Sell' }).click();
    await expect(page.getByText('Market (Official pool)')).toBeVisible();
    await expect(page.getByText('Floor (Vault redeem)')).toBeVisible();

    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toMatch(BANNED_COPY);
  });

  test('Pre-bond token page shows Bonding progress and Floor opens at graduation notice', async ({
    page,
  }) => {
    await page.goto(`/en/token/${PREBOND_TOKEN}`);
    await expect(page.getByRole('heading', { name: 'Celadon Cat' })).toBeVisible();
    await expect(page.getByText('Floor opens at graduation')).toBeVisible();
    await expect(page.getByRole('progressbar', { name: 'Bonding curve progress' })).toBeVisible();
  });

  test('Create 4-step wizard progresses through Details, Rules, Seed, and Review with live floor preview', async ({
    page,
  }) => {
    await page.goto('/en/create');
    await expect(page.getByRole('heading', { name: 'Launch a token' })).toBeVisible();

    // Step 1: Details
    await page.getByLabel('Token name').fill('Test Roof Token');
    await page.getByLabel('Ticker symbol').fill('ROOF');
    await expect(page.getByText('$ROOF')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();

    // Step 2: Rules
    await expect(page.getByRole('heading', { name: 'Immutable launch rules' })).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();

    // Step 3: Seed
    await expect(
      page.getByRole('heading', { name: 'Floor vault seed (non-refundable)' }),
    ).toBeVisible();
    await page.getByRole('button', { name: /Deep floor/ }).click();
    await expect(page.getByText(`${DEEP_UPFRONT_ETH} ETH + gas`)).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();

    // Step 4: Review
    await expect(page.getByRole('heading', { name: 'Review & launch' })).toBeVisible();
    await expect(page.getByText('Test Roof Token ($ROOF)')).toBeVisible();
  });

  test('Help page, Leaderboards, and dynamic 1200x630 OG image endpoint work cleanly', async ({
    page,
    request,
  }) => {
    await page.goto('/en/help');
    await expect(page.getByRole('heading', { name: 'How FunOnGiwa works' })).toBeVisible();
    await expect(page.getByText('Floor vault worked example')).toBeVisible();
    const helpText = await page.locator('body').innerText();
    expect(helpText).not.toMatch(BANNED_COPY);

    await page.goto('/en/leaderboards');
    await expect(page.getByRole('heading', { name: 'Weekly leaderboards' })).toBeVisible();

    const ogRes = await request.get(`/api/og/${GRADUATED_TOKEN}`);
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()['content-type']).toContain('image/png');
    const pngBytes = await ogRes.body();
    // Verify PNG magic signature
    expect(pngBytes[0]).toBe(0x89);
    expect(pngBytes[1]).toBe(0x50);
    expect(pngBytes[2]).toBe(0x4e);
    expect(pngBytes[3]).toBe(0x47);
  });

  test('Docs page explains launchpad mechanics with interactive Floor and Retention simulators and zero banned words', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/en/docs');
    await expect(
      page.getByRole('heading', { name: 'How FunOnGiwa Works & Launchpad Mechanics' }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Bonding curve math/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Health state machine/i })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /Security boundaries & live protocol parameters/i }),
    ).toBeVisible();

    // Floor Vault Simulator updates live from Standard to Deep
    await expect(page.getByTestId('sim-vault-eth')).toHaveText(`${STD_SIM_VAULT_ETH} ETH`);
    await page.getByRole('button', { name: `Deep (${DEEP_SEED_ETH} ETH)` }).click();
    await expect(page.getByTestId('sim-vault-eth')).toHaveText(`${DEEP_SIM_VAULT_ETH} ETH`);
    await expect(page.getByTestId('sim-floor-ratio')).toHaveText('22.9%');

    // Retention Fee Split Simulator toggles to Days 0-30 fixed (15.0% creator, 30.0% floor incl. 15% redirect)
    await page.getByRole('button', { name: /Days 0–30 \(fixed\)/ }).click();
    await expect(page.getByTestId('sim-creator-share')).toHaveText('15.0%');
    await expect(page.getByTestId('sim-floor-share')).toHaveText('30.0%');

    const docsText = await page.locator('body').innerText();
    expect(docsText).not.toMatch(BANNED_COPY);
    expect(consoleErrors).toEqual([]);

    // Verify full Korean localization across Docs, Create, Leaderboards, and Help
    await page.goto('/ko/docs');
    await expect(
      page.getByRole('heading', { name: 'FunOnGiwa 작동 원리 및 런치패드 메커니즘' }),
    ).toBeVisible();
    await page.goto('/ko/create');
    await expect(page.getByRole('heading', { name: '토큰 런치하기' })).toBeVisible();
    await page.goto('/ko/leaderboards');
    await expect(page.getByRole('heading', { name: '주간 리더보드' })).toBeVisible();
    await page.goto('/ko/help');
    await expect(page.getByRole('heading', { name: 'FunOnGiwa 작동 방식' })).toBeVisible();
  });

  test('Connect Wallet button opens Reown AppKit modal cleanly', async ({ page }) => {
    await page.goto('/en', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Connect Wallet' }).click();
    const modal = page.locator('w3m-modal');
    await expect(modal).toBeAttached();
    await expect(modal).toHaveAttribute('class', /open/i);
  });
});
