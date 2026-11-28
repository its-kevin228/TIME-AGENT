import { chromium, expect } from '@playwright/test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AlarmStore } from '../server/store.ts';
import { createApp } from '../server/http.ts';

const dataDir = await mkdtemp(join(tmpdir(), 'time-browser-'));
let serverClock = new Date('2026-11-27T06:59:50Z').getTime();
const store = new AlarmStore(join(dataDir, 'time.sqlite'), () => serverClock);
const app = createApp(store, './dist');
await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
const baseURL = `http://127.0.0.1:${app.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--mute-audio'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'fr-FR', timezoneId: 'Africa/Sao_Tome', reducedMotion: 'reduce' });
const errors = [];
context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
await context.addInitScript(() => {
  window.__audioEvents = [];
  const ramp = AudioParam.prototype.linearRampToValueAtTime;
  AudioParam.prototype.linearRampToValueAtTime = function (value, time) {
    window.__audioEvents.push({ type: 'ramp', value, time });
    return ramp.call(this, value, time);
  };
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (time) {
    window.__audioEvents.push({ type: 'note', time });
    return start.call(this, time);
  };
});
const page = await context.newPage();
await page.clock.install({ time: new Date('2026-11-27T06:59:50Z') });
await mkdir('test-results', { recursive: true });

try {
  await page.goto(baseURL);
  await expect(page.locator('#hours')).toHaveText('06');
  await expect(page.locator('#minutes')).toHaveText('59');
  await expect(page.locator('#empty-state')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.locator('#clock').evaluate(el => getComputedStyle(el).fontFamily)).toContain('Instrument Sans');
  console.log('PASS live clock, empty state, locally loaded fonts');

  await page.locator('#format-12').click();
  await expect(page.locator('#period')).toHaveText('AM');
  await page.locator('#focus-mode').click();
  await expect(page.locator('body')).toHaveClass('night-mode');
  await expect(page.locator('.workspace')).not.toBeVisible();
  await page.locator('#exit-night').click();
  await page.locator('#format-24').click();
  console.log('PASS time formats and night mode');

  await page.locator('#preview-main').click();
  await expect(page.locator('#preview-main')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.__audioEvents.some(e => e.type === 'note'))).toBe(true);
  await page.locator('#preview-main').click();
  await expect(page.locator('#preview-main')).toHaveAttribute('aria-pressed', 'false');
  console.log('PASS real Web Audio preview and stop');

  await page.locator('#add-alarm').click();
  await page.locator('#alarm-time').fill('07:00');
  await page.locator('#alarm-label').fill('Bonjour');
  await page.locator('#save-alarm').click();
  await expect(page.locator('#alarm-editor')).not.toBeVisible();
  await expect(page.locator('.alarm-row')).toHaveCount(1);
  await expect(page.locator('.alarm-switch')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#next-summary')).toContainText('07:00');
  expect(store.state().alarms[0].label).toBe('Bonjour');
  console.log('PASS creation, schedule and persistence');

  serverClock += 11000;
  await page.clock.runFor(11000);
  await expect(page.locator('#ring-dialog')).toBeVisible();
  await expect(page.locator('#ring-label')).toHaveText('Bonjour');
  expect(await page.evaluate(() => window.__audioEvents.some(e => e.type === 'ramp' && e.value > 0.38 && e.time > 50))).toBe(true);
  expect(store.state().alarms[0].enabled).toBe(false);
  await page.screenshot({ path: 'test-results/ringing-desktop.png' });
  console.log('PASS scheduled trigger, 60-second gain ramp, one-shot disable');

  await page.locator('#snooze-alarm').click();
  await expect(page.locator('#ring-dialog')).not.toBeVisible();
  await expect(page.locator('.alarm-row')).toHaveCount(2);
  const snooze = store.state().alarms.find(a => a.enabled);
  const simulatedNow = await page.evaluate(() => Date.now());
  expect(snooze.nextAt - simulatedNow).toBeLessThanOrEqual(300000);
  expect(snooze.nextAt - simulatedNow).toBeGreaterThan(285000);
  serverClock += 300500;
  await page.clock.fastForward(300500);
  await expect(page.locator('#ring-dialog')).toBeVisible();
  await page.locator('#stop-alarm').click();
  await expect(page.locator('#ring-dialog')).not.toBeVisible();
  await page.clock.runFor(2000);
  await expect(page.locator('#ring-dialog')).not.toBeVisible();
  console.log('PASS five-minute snooze and permanent stop');

  await page.locator('.alarm-detail').first().click();
  await page.locator('#alarm-time').fill('08:00');
  await page.locator('#alarm-label').fill('<img src=x onerror=alert(1)>');
  await page.locator('input[name="day"][value="1"]').check({ force: true });
  await page.locator('input[name="day"][value="5"]').check({ force: true });
  await page.locator('#alarm-sound').selectOption('crystal');
  await page.locator('#save-alarm').click();
  await expect(page.locator('.alarm-row')).toHaveCount(2);
  await expect(page.locator('.alarm-row img')).toHaveCount(0);
  expect(store.state().alarms[0].days).toEqual([1, 5]);
  await page.locator('#focus-mode').click();
  await page.reload();
  await expect(page.locator('body')).toHaveClass('night-mode');
  await expect(page.locator('#audio-notice')).toBeVisible();
  await page.locator('#enable-audio').click();
  await expect(page.locator('#audio-notice')).not.toBeVisible();
  await page.locator('#exit-night').click();
  await expect(page.locator('.alarm-row')).toHaveCount(2);
  await page.locator('.alarm-switch').first().click();
  await expect(page.locator('.alarm-switch').first()).toHaveAttribute('aria-checked', 'false');
  await page.locator('.alarm-switch').first().click();
  await expect(page.locator('.alarm-switch').first()).toHaveAttribute('aria-checked', 'true');
  console.log('PASS editing, recurrence, safe text, reload audio activation and toggles');

  page.once('dialog', dialog => dialog.accept());
  await page.locator('[data-action="delete"]').last().click();
  await expect(page.locator('.alarm-row')).toHaveCount(1);
  for (const width of [320, 390, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('#add-alarm')).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/alarms-mobile.png', fullPage: true });
  await page.locator('#add-alarm').click();
  await expect(page.locator('#alarm-editor')).toBeVisible();
  expect(await page.locator('#alarm-editor').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/editor-mobile.png' });
  await page.keyboard.press('Escape');
  await expect(page.locator('#alarm-editor')).not.toBeVisible();
  console.log('PASS deletion, responsive layouts from 320 to 1920px and mobile form');

  // A completely independent browser profile has no localStorage from the first.
  const otherContext = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Africa/Sao_Tome' });
  const other = await otherContext.newPage();
  await other.clock.install({ time: new Date(await page.evaluate(() => Date.now())) });
  await other.goto(baseURL);
  await expect(other.locator('.alarm-row')).toHaveCount(1);
  expect(await other.evaluate(() => localStorage.getItem('time.alarms.v1'))).toBe(null);
  await page.locator('#format-12').click();
  await page.clock.runFor(1100); await other.clock.runFor(1100);
  await expect(other.locator('#format-12')).toHaveAttribute('aria-pressed', 'true');
  console.log('PASS alarms and settings shared between independent browser profiles');
  await other.locator('#enable-audio').click();
  const existing = store.state().alarms[0];
  const dueAt = serverClock + 1500;
  store.remove(existing.id, store.state().versions[existing.id]);
  store.import([{ ...existing, days: [], enabled: true, nextAt: dueAt }]);
  await page.reload();
  await page.locator('#enable-audio').click();
  serverClock += 2500;
  await Promise.all([page.clock.runFor(2500), other.clock.runFor(2500)]);
  await expect.poll(async () => await page.locator('#ring-dialog[open]').count() + await other.locator('#ring-dialog[open]').count()).toBe(1);
  console.log('PASS cross-browser duplicate prevention in SQLite');
  const activePage = await page.locator('#ring-dialog[open]').count() ? page : other;
  await activePage.route('**/api/events/**', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Serveur indisponible' }) }));
  await activePage.locator('#stop-alarm').click();
  await expect(activePage.locator('#ring-dialog')).not.toBeVisible();
  console.log('PASS ringing can be stopped even when the server is unavailable');
  await otherContext.close();

  // Legacy browser-only alarms migrate once without changing shared records.
  const migrationContext = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Africa/Sao_Tome' });
  await migrationContext.addInitScript(() => {
    localStorage.setItem('time.alarms.v1', JSON.stringify([{ id: 'legacy-browser', label: 'Ancienne alarme', time: '09:00', days: [], sound: 'dawn', volume: 60, gradual: true, enabled: false, nextAt: Date.now() + 60000 }]));
  });
  const migrationPage = await migrationContext.newPage();
  await migrationPage.goto(baseURL);
  await expect(migrationPage.locator('.alarm-row')).toHaveCount(2);
  expect(store.state().alarms.some(a => a.id === 'legacy-browser')).toBe(true);
  await migrationPage.reload();
  await expect(migrationPage.locator('.alarm-row')).toHaveCount(2);
  await migrationContext.close();
  console.log('PASS automatic idempotent migration from browser storage');

  await page.reload();
  await expect(page.locator('.alarm-row')).toHaveCount(2);
  await page.route('**/api/alarms', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Serveur indisponible' }) }));
  await page.locator('#add-alarm').click();
  await page.locator('#save-alarm').click();
  await expect(page.locator('#form-error')).toContainText('Serveur indisponible');
  await expect(page.locator('#alarm-editor')).toBeVisible();
  expect(store.state().alarms.length).toBe(2);
  await page.locator('#cancel-editor').click();
  console.log('PASS server failure keeps the form and never reports a false save');
  await page.unroute('**/api/alarms');
  let dropped = false;
  await page.route('**/api/alarms', async route => {
    if (!dropped) { dropped = true; await route.fetch(); await route.abort('failed'); }
    else await route.continue();
  });
  await page.locator('#add-alarm').click();
  await page.locator('#alarm-time').fill('10:00');
  await page.locator('#alarm-label').fill('Réessai après coupure');
  await page.locator('#save-alarm').click();
  await expect(page.locator('#form-error')).not.toBeEmpty();
  await page.locator('#save-alarm').click();
  await expect(page.locator('#alarm-editor')).not.toBeVisible();
  expect(store.state().alarms.filter(a => a.label === 'Réessai après coupure').length).toBe(1);
  console.log('PASS retry after a lost save response never duplicates an alarm');
  expect(errors).toEqual([]);
  console.log('PASS no browser JavaScript errors');
} finally { await browser.close(); await new Promise(resolve => app.close(resolve)); store.close(); await rm(dataDir, { recursive: true, force: true }); }
