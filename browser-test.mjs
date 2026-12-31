// Exercise the production build with an empty Chrome profile and no third-party requests.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1' } });
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  const url = server.resolvedUrls.local[0];
  await page.route('**/*', route => route.request().url().startsWith(url)
    ? route.continue() : route.abort());
  await page.goto(url);
  await page.locator('.builder-mode').waitFor();
  const keys = page.keyboard;
  await keys.down('a');
  await keys.press('x');
  await keys.up('a');
  await page.locator('.cap-held').waitFor({ state: 'hidden' });
  await keys.press('z');
  await keys.down('a');
  await keys.down('k');
  await keys.press('Enter');
  assert.equal(await page.locator('.chord-name').count(), 0);
  await keys.up('a');
  await keys.up('k');

  await page.locator('.builder-mode').click();
  for (const key of ['z', 'a', 'g', 'x', 'd', 'k']) await keys.press(key);
  assert.equal(await page.locator('.capture-cand.top .cand-conf').innerText(), 'exact notes');
  await keys.press('Enter');
  assert.equal(await page.locator('.chord-name').innerText(), 'C');
  const badge = page.locator('.from-library .next-chip-src').first();
  assert.match(await badge.textContent(), /^\d+ reference$/);

  await page.locator('.btn-save').click();
  await page.locator('.modal-input').first().fill('Wide chord test');
  await page.locator('.modal-actions .btn-primary').click();
  await page.locator('.modal-actions').waitFor({ state: 'hidden' });
  await page.reload();
  await page.locator('button[title^="Library"]').click();
  await page.locator('.lib-tab').filter({ hasText: 'songs' }).click();
  await page.getByText('Wide chord test', { exact: true }).click();
  await page.keyboard.press('Escape');
  const download = page.waitForEvent('download');
  await page.locator('button[title*="MIDI"]').click();
  const bytes = await readFile(await (await download).path());
  // The first four note-on events must still be C3, G3, E4, C5.
  assert.deepEqual([...bytes.subarray(29,45)], [0,144,48,80, 0,144,55,80, 0,144,64,80, 0,144,72,80]);
  assert.deepEqual(errors, []);
  console.log('Chrome passed keyboard capture, library attribution, save/reload and MIDI download.');
} finally {
  await browser?.close();
  server.httpServer.close();
}
