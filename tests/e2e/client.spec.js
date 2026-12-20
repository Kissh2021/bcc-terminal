import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('https://**', route => route.abort());
  await page.goto('/');
  await page.locator('#boot-view img').first().click();
  await page.locator('#boot-view img').waitFor({ state: 'detached' });
  await page.keyboard.press('Space');
  await expect(page.locator('[data-id="notes"]')).toBeVisible({ timeout: 15000 });
});

test('hors ligne, le menu et les notes restent accessibles', async ({page}) => {
  await page.locator('[data-id="notes"]').click();
  await page.locator('#notes-new').click();
  await expect(page.locator('.note-textarea')).toBeVisible();
  await page.locator('#header-btn-home').click();
  await expect(page.locator('[data-id="notes"]')).toBeVisible();
});
