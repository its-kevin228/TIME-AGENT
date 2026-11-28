import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { SleepTimer, remainingLabel } from '../src/sleep-timer.ts';

test('an eight-hour session reaches zero and never becomes negative', () => {
  let now = 1000; const timer = new SleepTimer(() => now);
  timer.start(480); assert.equal(timer.remaining, 8 * 3600000);
  now += 8 * 3600000 - 1; assert.equal(timer.remaining, 1);
  now += 2; assert.equal(timer.remaining, 0); assert.equal(timer.fade, 0);
  timer.stop(true); assert.equal(timer.status, 'ended');
});
test('pause freezes the remaining listening time, resume preserves it', () => {
  let now = 0; const timer = new SleepTimer(() => now);
  timer.start(480); now += 3600000; timer.pause();
  now += 3 * 3600000; assert.equal(timer.remaining, 7 * 3600000);
  timer.resume(); now += 3600000; assert.equal(timer.remaining, 6 * 3600000);
});
test('only the last minute fades and stopping resets the session', () => {
  let now = 0; const timer = new SleepTimer(() => now);
  timer.start(30); assert.equal(timer.fade, 1);
  now = 30 * 60000 - 30000; assert.equal(timer.fade, .5);
  timer.stop(); assert.equal(timer.status, 'idle'); assert.equal(timer.remaining, 0);
});
test('invalid durations cannot create an unbounded or zero-length session', () => {
  const timer = new SleepTimer();
  for (const minutes of [0, -1, 481, Infinity, NaN]) assert.throws(() => timer.start(minutes));
  assert.equal(remainingLabel(8 * 3600000), '08:00:00');
  assert.equal(remainingLabel(3601000), '01:00:01');
});
test('the original music is a non-silent stereo loop without clipping or a seam click', () => {
  const wav = readFileSync('public/audio/nocturne.wav');
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt16LE(22), 2);
  assert.equal((wav.length - 44) / wav.readUInt32LE(28), 64);
  let peak = 0, square = 0;
  for (let i = 44; i < wav.length; i += 2) { const value = wav.readInt16LE(i) / 32768; peak = Math.max(peak, Math.abs(value)); square += value * value; }
  const rms = Math.sqrt(square / ((wav.length - 44) / 2));
  assert.ok(rms > .005 && rms < .3, `RMS ${rms}`);
  assert.ok(peak < .9, `Peak ${peak}`);
  assert.ok(Math.abs(wav.readInt16LE(44) - wav.readInt16LE(wav.length - 4)) < 1000);
  assert.ok(Math.abs(wav.readInt16LE(46) - wav.readInt16LE(wav.length - 2)) < 1000);
});
