import { chromium, expect } from '@playwright/test';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AlarmStore } from '../server/store.ts';
import { createApp } from '../server/http.ts';
const dir = await mkdtemp(join(tmpdir(), 'time-experience-'));
const store = new AlarmStore(join(dir, 'time.sqlite'));
const app = createApp(store, './dist');
await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${app.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--mute-audio'] });
const context = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1440, height: 1000 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.clock.install({ time: new Date() });
await mkdir('test-results', { recursive: true });
try {
  await page.goto(base);
  await expect(page.locator('#add-alarm')).toBeEnabled();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const manifest = await (await fetch(base + '/manifest.webmanifest')).json();
  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) {
    const response = await fetch(base + icon.src);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.ok).toBe(true);
  }
  const cdp = await context.newCDPSession(page);
  const installability = await cdp.send('Page.getInstallabilityErrors');
  expect(installability.installabilityErrors.filter(error => error.errorId !== 'in-incognito')).toEqual([]);
  const normalProfile = await chromium.launchPersistentContext(join(dir, 'chrome-profile'), { executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true });
  try {
    const installPage = await normalProfile.newPage(); await installPage.goto(base);
    await installPage.evaluate(() => navigator.serviceWorker.ready);
    const installCDP = await normalProfile.newCDPSession(installPage);
    await expect.poll(async () => (await installCDP.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([]);
  } finally { await normalProfile.close(); }
  console.log('PASS actual Chrome PWA installability in a non-private profile, manifest, icons and service worker');

  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt');
    event.prompt = async () => { window.__promptOpened = true; };
    event.userChoice = Promise.resolve({ outcome: 'dismissed' });
    window.dispatchEvent(event);
  });
  await page.locator('#install-app').click();
  expect(await page.evaluate(() => window.__promptOpened)).toBe(true);
  await page.locator('#install-app').click();
  await expect(page.locator('#install-dialog')).toBeVisible();
  await page.locator('#close-install').click();
  console.log('PASS installation action and fallback instructions without claiming OS installation');

  const range = await fetch(base + '/audio/nocturne.wav', { headers: { Range: 'bytes=0-43' } });
  expect(range.status).toBe(206); expect((await range.arrayBuffer()).byteLength).toBe(44);
  const invalidRange = await fetch(base + '/audio/nocturne.wav', { headers: { Range: 'bytes=999999999-' } });
  expect(invalidRange.status).toBe(416);
  await page.locator('#music-volume').evaluate(input => { input.value = '35'; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); });
  await expect.poll(() => store.state().preferences.ambience.volume).toBe(35);
  await page.locator('#music-play').click();
  await expect(page.locator('#sleep-player')).toHaveAttribute('data-state', 'playing');
  await expect.poll(() => page.locator('#background-audio').evaluate(audio => !audio.paused && audio.duration === 64 && audio.loop)).toBe(true);
  expect(await page.locator('#background-audio').evaluate(audio => audio.volume)).toBe(.35);
  await page.locator('#background-audio').evaluate(audio => { audio.currentTime = 63.8; });
  await expect.poll(() => page.locator('#background-audio').evaluate(audio => audio.currentTime < 5 && !audio.paused)).toBe(true);
  console.log('PASS real media playback, volume, byte ranges and looping beyond the end of the track');

  await page.locator('#music-play').click();
  await expect(page.locator('#sleep-player')).toHaveAttribute('data-state', 'paused');
  const remaining = await page.locator('#music-remaining').textContent();
  await page.clock.fastForward(3600000);
  await expect(page.locator('#music-remaining')).toHaveText(remaining);
  await page.locator('#music-play').click();
  await expect(page.locator('#sleep-player')).toHaveAttribute('data-state', 'playing');
  await page.clock.fastForward(8 * 3600000 + 1000);
  await expect(page.locator('#sleep-player')).toHaveAttribute('data-state', 'ended');
  expect(await page.locator('#background-audio').evaluate(audio => audio.paused)).toBe(true);
  console.log('PASS pause/resume and automatic end after a simulated eight-hour session');

  await page.clock.setSystemTime(new Date());
  await page.locator('#music-play').click();
  await expect(page.locator('#sleep-player')).toHaveAttribute('data-state', 'playing');
  const nextAt = Date.now() + 1200;
  store.import([{ id: 'experience-alarm', label: 'Priorité au réveil', time: '07:00', days: [], sound: 'dawn', volume: 60, gradual: true, enabled: true, nextAt }]);
  await page.clock.runFor(3000);
  await expect(page.locator('#ring-dialog')).toBeVisible();
  await expect.poll(() => page.locator('#background-audio').evaluate(audio => audio.volume)).toBeCloseTo(.035, 3);
  await page.locator('#stop-alarm').click();
  await expect(page.locator('#ring-dialog')).not.toBeVisible();
  await expect.poll(() => page.locator('#background-audio').evaluate(audio => audio.volume)).toBeCloseTo(.35, 3);
  console.log('PASS alarm priority ducks music and restores the chosen volume');

  const other = await browser.newContext({ locale: 'fr-FR' });
  const otherPage = await other.newPage(); await otherPage.goto(base);
  await expect(otherPage.locator('#music-volume')).toHaveValue('35');
  await expect(otherPage.locator('#music-duration')).toHaveValue('480');
  expect(await otherPage.locator('#background-audio').evaluate(audio => audio.paused)).toBe(true);
  await other.close();
  console.log('PASS shared music settings and no autoplay in another profile');

  const normalSize = await page.locator('#clock').evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  await page.locator('#cinema-mode').click();
  await expect(page.locator('body')).toHaveClass(/cinema-mode/);
  expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  expect(await page.locator('#clock').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(normalSize * 1.5);
  await page.screenshot({ path: 'test-results/music-cinema-desktop.png' });
  for (const width of [320, 390, 768, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const box = await page.locator('#clock').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width);
    await expect(page.locator('#music-play')).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/music-cinema-mobile.png', fullPage: true });
  await page.locator('#exit-cinema').click();
  await expect(page.locator('body')).not.toHaveClass(/cinema-mode/);
  await page.locator('#music-stop').click();
  console.log('PASS native full screen, enlarged clock and usable controls from 320 to 1920px');

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#hours')).not.toHaveText('--');
  await expect(page.locator('#add-alarm')).toBeDisabled();
  await page.locator('#music-play').click();
  await expect(page.locator('#sleep-player')).toHaveAttribute('data-state', 'playing');
  const cachedAPI = await page.evaluate(async () => {
    const keys = await caches.keys();
    for (const key of keys) for (const request of await (await caches.open(key)).keys()) if (new URL(request.url).pathname.startsWith('/api/')) return true;
    return false;
  });
  expect(cachedAPI).toBe(false);
  await page.locator('#music-stop').click();
  await context.setOffline(false);
  console.log('PASS offline clock and music, with no cached or fabricated server data');
  expect(errors).toEqual([]);
} finally {
  await browser.close(); await new Promise(resolve => app.close(resolve)); store.close(); await rm(dir, { recursive: true, force: true });
}
