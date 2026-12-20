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

test('une modification est vidée avant le changement de vue', async ({page}) => {
  await page.locator('[data-id="notes"]').click();
  await page.locator('#notes-new').click();
  await page.locator('.note-textarea').fill('Chronologie 17');
  await page.locator('#header-btn-home').click();
  await page.locator('[data-id="notes"]').click();
  await expect(page.locator('.note-textarea')).toHaveValue('Chronologie 17');
  await page.locator('.notes-page-add').click();
  await expect(page.locator('.notes-page-tab')).toHaveCount(2);
  const download = page.waitForEvent('download');
  await page.locator('#notes-export').click();
  const file = await download;
  const { readFile } = await import('node:fs/promises');
  const book = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(book.pages).toHaveLength(2);
  expect(book.pages[0].notes[0].blocks[0].value).toBe('Chronologie 17');
});

test('montages échoués, navigation concurrente, historique et focus', async ({page}) => {
  const result = await page.evaluate(async () => {
    const { router } = await import('/src/core/router.js');
    const { focusManager } = await import('/src/core/focusManager.js');
    router.register('failure', () => { throw Error('sync'); });
    router.register('rejection', async () => { throw Error('async'); });
    const results = [];
    for (const name of ['failure','rejection']) {
      results.push(await router.push(name), await router.replace('main-menu'));
    }
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    router.register('slow', async host => { await gate; host.textContent = 'périmé'; });
    const slow = router.push('slow');
    while (router.current() !== 'slow') await new Promise(resolve => setTimeout(resolve, 20));
    const first = router.replace('main-menu');
    results.push(await router.push('notes'), await first);
    release();
    results.push(await slow, router.current(), focusManager.current().id);
    return results;
  });
  expect(result).toEqual([false,true,false,true,false,true,false,'main-menu','main-menu']);
  await expect(page.getByText('périmé')).toHaveCount(0);
});

test('stockage saturé, alerte puis récupération sans recharger', async ({page}) => {
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === 'bcc_notes-data' && !window.retry) throw Error('quota');
      write.call(this,key,value);
    };
  });
  await page.locator('[data-id="notes"]').click();
  await page.locator('#notes-new').click();
  await expect(page.locator('.notes-warning')).toBeVisible();
  await page.evaluate(() => { window.retry = true; });
  await page.locator('.notes-warning').click();
  await expect(page.locator('.notes-warning')).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage['bcc_notes-data']).pages[0].notes.length)).toBe(1);
});
