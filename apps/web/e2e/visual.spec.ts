import { expect, test } from '@playwright/test';

const SNAPSHOT_CASES = [
  { name: 'discover-en-light', path: '/en', theme: 'light' as const },
  { name: 'discover-en-dark', path: '/en', theme: 'dark' as const },
  { name: 'discover-ko-light', path: '/ko', theme: 'light' as const },
  { name: 'docs-en-light', path: '/en/docs', theme: 'light' as const },
  { name: 'docs-en-dark', path: '/en/docs', theme: 'dark' as const },
  { name: 'docs-ko-dark', path: '/ko/docs', theme: 'dark' as const },
  { name: 'create-en-light', path: '/en/create', theme: 'light' as const },
  { name: 'create-ko-dark', path: '/ko/create', theme: 'dark' as const },
] as const;

test.describe('Section 13 Visual Snapshots (Themes & Locales)', () => {
  for (const item of SNAPSHOT_CASES) {
    test(`visual snapshot: ${item.name}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.addInitScript((t) => {
        window.localStorage.setItem('fog-theme', t);
        document.documentElement.setAttribute('data-theme', t);
      }, item.theme);

      await page.goto(item.path, { waitUntil: 'networkidle' });
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, item.theme);
      // Let CSS theme transitions and webfonts settle completely before capture
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);

      await expect(page).toHaveScreenshot(`${item.name}.png`);
    });
  }
});
