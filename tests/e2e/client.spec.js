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
  await page.locator('#notes-close').click();
  await expect(page.locator('#notes-window')).toBeHidden();
  await expect(page.locator('[data-id="notes"]')).toBeVisible();
});

test('la fermeture des notes enregistre la dernière saisie', async ({page}) => {
  await page.locator('[data-id="notes"]').click();
  await page.locator('#notes-new').click();
  await page.locator('.note-textarea').fill('Chronologie 17');
  await page.locator('#notes-close').click();
  await expect(page.locator('#notes-window')).toBeHidden();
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
    results.push(await router.push('profile'), await first);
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

test('une sauvegarde restaure les pages et les liens sans écraser les notes locales', async ({page}) => {
  await page.locator('[data-id="notes"]').click();
  await page.locator('#notes-new').click();
  await page.locator('.note-textarea').fill('locale');
  const input = page.waitForEvent('filechooser');
  await page.locator('#notes-import').click();
  const book = {version:3, activePageId:'a', pages:[{
    id:'a', name:'Enquête', notes:[
      {id:'1',content:'départ',x:10,y:15}, {id:'2',content:'suite',x:300,y:15},
    ], connections:[{id:'l',fromId:'1',toId:'2',waypoints:[{x:100,y:80}]}],
  }]};
  await (await input).setFiles({name:'test.bccnotes', mimeType:'application/json',buffer:Buffer.from(JSON.stringify(book))});
  await expect(page.locator('.notes-page-tab')).toHaveCount(2);
  await expect(page.locator('.note-textarea')).toHaveCount(2);
  await expect(page.locator('.connections-svg path').first()).toBeAttached();
  await page.locator('.notes-page-tab').first().click();
  await expect(page.locator('.note-textarea')).toHaveValue('locale');
});

test('archives, rendu Markdown et retour du clavier', async ({page}) => {
  const item = {id:'a', filename:'rapport.md', folder:'home', githubPath:'home/rapport.md',
    allowedGroups:null, accessKey:'public', isMarkdown:true};
  await page.route('https://api.github.com/**', route => {
    const text = route.request().url().endsWith('_index.json') ? JSON.stringify([item]) : '# Chronologie';
    return route.fulfill({ json:{sha:'revision',encoding:'base64',content:Buffer.from(text).toString('base64')} });
  });
  await page.locator('[data-id="documents"]').click();
  await page.getByText('rapport.md',{exact:true}).click();
  await expect(page.locator('.doc-content h1')).toHaveText('Chronologie');
  await page.keyboard.press('Escape');
  await expect(page.locator('#doc-viewer-overlay')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-id="notes"]')).toBeVisible();
});

test('sortir pendant la lecture des archives annule le montage', async ({page}) => {
  await page.route('https://api.github.com/**', async route => {
    await new Promise(resolve => setTimeout(resolve, 1200));
    await route.abort().catch(() => {});
  });
  await page.locator('[data-id="documents"]').click();
  await expect(page.locator('.github-loader')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-id="notes"]')).toBeVisible();
  await page.waitForTimeout(1400);
  await page.keyboard.press('2');
  await expect(page.locator('#notes-view')).toBeVisible();
  await expect(page.locator('.github-loader')).toHaveCount(0);
});

test('quitter un prompt annule la saisie masquée', async ({page}) => {
  const terminal = page.locator('#terminal-input');
  await terminal.fill('login test');
  await terminal.press('Enter');
  await expect(terminal).toHaveAttribute('type','password');
  await terminal.fill('valeur fictive');
  await page.locator('#header-btn-home').click();
  await expect(terminal).toHaveAttribute('type','text');
  await expect(terminal).toHaveValue('');
});

test('compte MJ, jeton temporaire et préparation d’un renommage interrompu', async ({page}) => {
  const item = {id:'a', filename:'rapport.md', folder:'home', githubPath:'home/rapport.md',
    allowedGroups:null, accessKey:'public', isMarkdown:true};
  await page.route('https://api.github.com/**', route => {
    const url = route.request().url();
    if (url.endsWith('/commits/main')) return route.fulfill({ status:503, json:{} });
    if (url.endsWith('/bcc-docs')) return route.fulfill({ json:{default_branch:'main'} });
    const text = url.endsWith('_index.json') ? JSON.stringify([item]) : '# Chronologie';
    return route.fulfill({ json:{sha:'revision',encoding:'base64',content:Buffer.from(text).toString('base64')} });
  });
  await page.evaluate(async () => {
    const {auth} = await import('/src/services/auth.js');
    auth.login = async () => ({id:'1',username:'MJ',group:'admin'});
  });
  await page.locator('[data-id="profile"]').click();
  await page.locator('[data-action="login"]').click();
  await page.locator('#content input[type="text"]').fill('MJ');
  const password = page.locator('#content input[type="password"]');
  await password.fill('fictif');
  await password.press('Enter');
  await page.locator('[data-id="doc-import"]').click();
  await page.locator('#di-token-input').fill('fictif');
  await page.locator('#di-token-submit').click();
  await page.locator('.di-doc-edit').click();
  await expect(page.locator('#di-content')).toHaveValue('# Chronologie');
  await page.locator('#di-filename').fill('nouveau.md');
  await page.locator('#di-submit').click();
  await expect(page.locator('#di-feedback')).toContainText('503');
  await expect(page.locator('#di-content')).toHaveValue('# Chronologie');
  expect(await page.evaluate(() => localStorage.getItem('bcc_github-admin-token'))).toBeNull();
});

test('F2, réduction et agrandissement par-dessus une archive conservent la saisie', async ({page}) => {
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('bcc:open-viewer',
    { detail: { name: 'journal.md', content: '# Indice' } })));
  const frame = page.locator('#notes-window');
  const dock = page.locator('#notes-toggle');
  await dock.click();
  await page.locator('#notes-new').click();
  const note = frame.locator('textarea');
  await note.fill('Agent 21');
  const initial = await frame.boundingBox();
  await page.getByRole('button', { name:'Agrandir' }).click();
  expect((await frame.boundingBox()).width).toBeGreaterThan(initial.width);
  await page.getByRole('button', { name:'Réduire' }).click();
  await expect(frame).toBeHidden();
  await expect(page.locator('.doc-content')).toBeVisible();
  await page.keyboard.press('F2');
  await expect(note).toBeFocused();
  await page.keyboard.type(' : C');
  await expect(note).toHaveValue('Agent 21 : C');
  await page.getByRole('button', { name:'Restaurer' }).click();
  expect(await frame.boundingBox()).toEqual(initial);
  await page.keyboard.press('F2');
  await page.keyboard.press('Escape');
  await expect(page.locator('#doc-viewer-overlay')).toHaveCount(0);
  await dock.click();
  await expect(note).toHaveValue('Agent 21 : C');
});

test('déplacement, redimensionnement et changement de vue sans recréer les notes', async ({page}) => {
  const frame = page.locator('#notes-window');
  await page.keyboard.press('F2');
  await page.locator('.notes-page-add').click();
  const original = await frame.boundingBox();
  async function drag(selector, dx, dy) {
    const rect = await page.locator(selector).boundingBox();
    const x = rect.x + rect.width - 6, y = rect.y + rect.height - 6;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, {steps: 5});
    await page.mouse.up();
  }
  await drag('.notes-caption', -110, 12);
  await drag('.notes-grip', -90, -70);
  const moved = await frame.boundingBox();
  expect(moved.x).toBeLessThan(original.x);
  expect(moved.width).toBeLessThan(original.width);
  expect(moved.height).toBeLessThan(original.height);
  await page.locator('#notes-minimize').click();
  await page.locator('[data-id="settings"]').click();
  await expect(page.locator('#header-btn-home')).toBeVisible();
  await page.keyboard.press('F2');
  await expect(page.locator('.notes-page-tab.active')).toContainText('PAGE 2');
  expect(await frame.boundingBox()).toEqual(moved);
  await page.setViewportSize({width:800,height:600});
  await expect(page.locator('#notes-close')).toBeInViewport();
  await expect(page.locator('#notes-new')).toBeInViewport();
  await page.locator('#header-btn-home').click();
  await expect(page.locator('[data-id="notes"]')).toBeVisible();
  await expect(page.locator('.notes-page-tab.active')).toContainText('PAGE 2');
  await page.locator('#notes-close').click();
  await expect(frame).toBeHidden();
});

test('double-clic et touche Échap gardent le clavier dans la bonne fenêtre', async ({page}) => {
  await page.setViewportSize({width: 1024, height: 680});
  await page.keyboard.press('2');
  const caption = page.locator('.notes-caption');
  await caption.dblclick();
  await expect(page.locator('#notes-maximize')).toHaveAttribute('title','Restaurer');
  await caption.dblclick();
  await expect(page.locator('#notes-maximize')).toHaveAttribute('title','Agrandir');
  await page.locator('#notes-new').click();
  await page.keyboard.type('Incident 0091');
  await page.keyboard.press('Escape');
  await expect(page.locator('#notes-window')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#notes-window')).toBeHidden();
  await page.keyboard.press('2');
  await expect(page.locator('.note-textarea')).toHaveValue('Incident 0091');
});

test('les raccourcis restent dans Notes après la création d’une page', async ({page}) => {
  await page.keyboard.press('F2');
  await page.locator('.notes-page-add').click();
  await page.keyboard.press('c');
  await expect(page.locator('.connect-mode-indicator')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.connect-mode-indicator')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#notes-window')).toBeHidden();
});
