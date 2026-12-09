import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const GRADUATED_TOKEN = '0x1111111111111111111111111111111111111111';
const PREBOND_TOKEN = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

const ALL_ROUTES = [
  '/en',
  '/ko',
  `/en/token/${GRADUATED_TOKEN}`,
  `/en/token/${PREBOND_TOKEN}`,
  '/en/create',
  '/en/portfolio',
  '/en/creator',
  '/en/leaderboards',
  '/en/docs',
  '/ko/docs',
  '/en/help',
] as const;

test.describe('Section 12.11 / 12.12 Accessibility & 360px Responsive Checks', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`every route passes axe WCAG 2.2 AA in ${theme} theme`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.addInitScript((t) => {
        window.localStorage.setItem('fog-theme', t);
        document.documentElement.setAttribute('data-theme', t);
      }, theme);

      for (const route of ALL_ROUTES) {
        await page.goto(route, { waitUntil: 'networkidle' });
        await page.evaluate((t) => {
          document.documentElement.setAttribute('data-theme', t);
        }, theme);

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag22aa'])
          .analyze();

        expect(
          results.violations,
          `Axe violations on ${route} (${theme} theme): ${JSON.stringify(results.violations, null, 2)}`,
        ).toEqual([]);
      }
    });
  }

  test('every route renders without horizontal overflow at 360px mobile width', async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
    const page = await context.newPage();

    for (const route of ALL_ROUTES) {
      await page.goto(route, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(() => {
        return {
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        };
      });
      expect(
        overflow.scrollWidth,
        `Horizontal overflow on ${route} at 360px: scrollWidth=${overflow.scrollWidth} > clientWidth=${overflow.clientWidth}`,
      ).toBeLessThanOrEqual(overflow.clientWidth);
    }

    await page.goto('/en', { waitUntil: 'networkidle' });
    await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();
    await context.close();
  });

  test('tabs and chart data-table operate with keyboard only', async ({ page }) => {
    await page.goto('/en', { waitUntil: 'networkidle' });
    const trendingTab = page.getByRole('tab', { name: 'Trending' });
    await trendingTab.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'New' })).toHaveAttribute('aria-selected', 'true');

    await page.goto(`/en/token/${GRADUATED_TOKEN}`, { waitUntil: 'networkidle' });
    const tableToggle = page.getByRole('button', { name: 'Data table' });
    await tableToggle.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('table')).toBeVisible();
  });
});
