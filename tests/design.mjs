import { chromium, expect } from '@playwright/test';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AlarmStore } from '../server/store.ts';
import { createApp } from '../server/http.ts';

const directory = await mkdtemp(join(tmpdir(), 'time-design-test-'));
const store = new AlarmStore(join(directory, 'time.sqlite'));
const app = createApp(store, './dist');
await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${app.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, args: ['--mute-audio'] });
const context = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1440, height: 1000 }, reducedMotion: 'no-preference', timezoneId: 'Africa/Sao_Tome' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await mkdir('test-results', { recursive: true });
try {
  await page.clock.install({ time: new Date('2026-11-28T08:30:58Z') });
  await page.goto(base);
  await expect(page.locator('#add-alarm')).toBeEnabled();
  const display = name => page.locator(`[data-led="${name}"]`);
  await expect(display('hours')).toHaveAttribute('data-value', '08');
  await expect(display('minutes')).toHaveAttribute('data-value', '30');
  await expect(display('seconds')).toHaveAttribute('data-value', '58');
  await expect(display('day')).toHaveAttribute('data-value', '28');
  await expect(display('month')).toHaveAttribute('data-value', '11');
  expect(await display('hours').locator('.led-lit.is-lit').count()).toBe(13);
  await page.clock.runFor(2400);
  await expect(display('minutes')).toHaveAttribute('data-value', '31');
  await expect(display('seconds')).toHaveAttribute('data-value', '00');
  await page.clock.setSystemTime(new Date('2026-11-28T13:00:00Z'));
  await page.locator('#format-12').click();
  await expect(display('hours')).toHaveAttribute('data-value', '01');
  await expect(page.locator('#period')).toHaveText('PM');
  await page.locator('#format-24').click();
  await expect(display('hours')).toHaveAttribute('data-value', '13');
  await expect(page.locator('#period')).toBeHidden();
  await page.clock.setSystemTime(new Date('2026-11-30T23:59:59Z'));
  await page.clock.runFor(1500);
  await expect(display('hours')).toHaveAttribute('data-value', '00');
  await expect(display('day')).toHaveAttribute('data-value', '01');
  await expect(display('month')).toHaveAttribute('data-value', '12');
  await page.clock.setSystemTime(new Date('2026-11-28T08:30:00Z'));
  await page.clock.runFor(500);
  await page.locator('#motion-toggle').click();
  await expect(page.locator('#motion-toggle')).toHaveAttribute('aria-pressed', 'true');
  const seconds = await page.locator('#seconds').textContent();
  await page.clock.runFor(2000);
  expect(await page.locator('#seconds').textContent()).not.toBe(seconds);
  await expect(display('seconds')).toHaveAttribute('data-value', await page.locator('#seconds').textContent());
  expect(await page.locator('.led-lit').first().evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s');
  await page.locator('#add-alarm').click();
  await expect(page.locator('#alarm-editor')).toBeVisible();
  expect(await page.locator('#alarm-editor').evaluate(el => getComputedStyle(el).opacity)).toBe('1');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  console.log('PASS actual LED segments, 12/24-hour formats, minute/month rollover and clock updates while animations are paused');

  await page.locator('#music-play').click();
  await expect(page.locator('#sleep-player')).toHaveAttribute('data-state', 'playing');
  await page.clock.fastForward(30 * 60000);
  const progress = () => page.locator('#session-progress').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a);
  await expect.poll(progress).toBeGreaterThan(.06);
  await expect.poll(progress).toBeLessThan(.07);
  expect(await page.locator('.music-wave i').first().evaluate(el => getComputedStyle(el).animationPlayState)).toBe('paused');
  expect(await page.locator('#background-audio').evaluate(audio => !audio.paused)).toBe(true);
  await page.locator('#music-play').click();
  const frozenProgress = await progress();
  await page.clock.fastForward(60000);
  expect(await progress()).toBeCloseTo(frozenProgress, 3);
  await page.locator('#music-stop').click();
  await page.clock.runFor(600);
  await expect.poll(progress).toBe(0);
  console.log('PASS visual pause preserves audio; session progress follows elapsed listening, freezes on pause and resets on stop');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('#motion-toggle')).toBeDisabled();
  await expect(page.locator('#motion-label')).toHaveText('Animations réduites');
  expect(await page.locator('.led-lit').first().evaluate(el => getComputedStyle(el).transitionDuration)).toBe('0s');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('#motion-toggle')).toBeEnabled();
  await expect(page.locator('#motion-toggle')).toHaveAttribute('aria-pressed', 'false');
  console.log('PASS dynamic OS reduced-motion preference disables animation and restores it when the preference changes');

  for (const width of [320, 375, 540, 768, 820, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.clock.runFor(100);
    for (const selector of ['#clock', '.navigation', '#add-alarm', '#music-play', '#music-duration', '#music-volume']) {
      const box = await page.locator(selector).boundingBox();
      expect(box.x, `${selector} at ${width}px`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${selector} at ${width}px`).toBeLessThanOrEqual(width + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if ([375, 1440].includes(width)) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ path: `test-results/led-${width}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 375, height: 844 });
  await page.locator('a[href="#sleep-player"]').click();
  await expect(page.locator('a[href="#sleep-player"]')).toHaveAttribute('aria-current', 'location');
  await page.locator('#add-alarm').click();
  await expect(page.locator('#alarm-editor')).toBeVisible();
  await expect.poll(() => page.locator('#alarm-editor').evaluate(el => getComputedStyle(el).opacity)).toBe('1');
  await page.screenshot({ path: 'test-results/led-editor-mobile.png' });
  await page.keyboard.press('Escape');
  await expect(page.locator('#alarm-editor')).not.toBeVisible();
  expect(errors).toEqual([]);
  console.log('PASS controls fit 320–1920px; fragment navigation, mobile dialog and Escape work without JavaScript errors');
} finally {
  await browser.close();
  await new Promise(resolve => app.close(resolve));
  store.close();
  await rm(directory, { recursive: true, force: true });
}
