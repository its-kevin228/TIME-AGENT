import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AlarmStore, ApiError } from '../server/store.ts';
import type { Alarm } from '../src/alarm.ts';

const now = new Date(2026, 10, 27, 6, 59, 59).getTime();
const alarm: Alarm = { id: 'wake', label: 'Réveil', time: '07:00', days: [], sound: 'dawn', volume: 60, gradual: true, enabled: true, nextAt: now + 1000 };
test('music settings are shared, validated, and preserved by older clients', () => {
  const store = new AlarmStore(':memory:', () => now);
  try {
    store.preferences({ format: 24, night: false, ambience: { volume: 35, durationMinutes: 240 } });
    assert.deepEqual(store.state().preferences.ambience, { volume: 35, durationMinutes: 240 });
    store.preferences({ format: 12, night: true });
    assert.deepEqual(store.state().preferences.ambience, { volume: 35, durationMinutes: 240 });
    assert.throws(() => store.preferences({ format: 24, night: false, ambience: { volume: 200, durationMinutes: 480 } }));
    assert.throws(() => store.preferences({ format: 24, night: false, ambience: { volume: 20, durationMinutes: 900 } }));
  } finally { store.close(); }
});
function temporary(run: (path: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'time-store-'));
  try { run(join(dir, 'time.sqlite')); } finally { rmSync(dir, { recursive: true, force: true }); }
}
test('SQLite preserves alarms and shared preferences after closing and reopening', () => temporary(path => {
  let store = new AlarmStore(path, () => now);
  store.save(alarm); store.preferences({ format: 12, night: true });
  const before = store.state(); store.close();
  store = new AlarmStore(path, () => now);
  assert.deepEqual(store.state(), before); store.close();
}));
test('independent clients see the same rows without overwriting unrelated edits', () => temporary(path => {
  const a = new AlarmStore(path, () => now), b = new AlarmStore(path, () => now);
  try {
    a.save(alarm); b.save({ ...alarm, id: 'other' });
    assert.equal(a.state().alarms.length, 2);
    a.save({ ...alarm, label: 'Premier navigateur' }, 1);
    assert.equal(b.state().alarms[0].label, 'Premier navigateur');
    assert.throws(() => b.save({ ...alarm, label: 'Version périmée' }, 1), (e: unknown) => e instanceof ApiError && e.status === 409);
    assert.equal(a.state().alarms.length, 2);
  } finally { a.close(); b.close(); }
}));
test('deleted alarms cannot be resurrected by a stale editing client', () => {
  const store = new AlarmStore(':memory:', () => now);
  try {
    store.save(alarm); store.remove(alarm.id, 1);
    assert.throws(() => store.save(alarm, 1), (e: unknown) => e instanceof ApiError && e.status === 409);
    assert.equal(store.state().alarms.length, 0);
  } finally { store.close(); }
});
test('retrying creation after a lost response is idempotent', () => {
  const store = new AlarmStore(':memory:', () => now);
  try {
    store.save(alarm); const before = store.state(); store.save(alarm);
    assert.deepEqual(store.state(), before);
    assert.throws(() => store.save({ ...alarm, label: 'Autre contenu' }), (e: unknown) => e instanceof ApiError && e.status === 409);
  } finally { store.close(); }
});
test('only one SQLite connection can claim an occurrence', () => temporary(path => {
  let clock = now;
  const a = new AlarmStore(path, () => clock), b = new AlarmStore(path, () => clock);
  try {
    a.save(alarm); assert.equal(a.claim(alarm.id, alarm.nextAt), null);
    clock += 2000;
    const first = a.claim(alarm.id, alarm.nextAt);
    assert.ok(first); assert.equal(b.claim(alarm.id, alarm.nextAt), null);
    assert.equal(a.state().alarms[0].enabled, false);
  } finally { a.close(); b.close(); }
}));
test('a wrong occurrence cannot consume a due alarm', () => {
  let clock = now; const store = new AlarmStore(':memory:', () => clock);
  try {
    store.save(alarm); clock += 2000;
    assert.equal(store.claim(alarm.id, now - 1), null);
    assert.equal(store.state().alarms[0].enabled, true);
  } finally { store.close(); }
});
test('snoozing is durable and retrying the same request creates only one reminder', () => temporary(path => {
  let clock = now; let store = new AlarmStore(path, () => clock);
  store.save(alarm); clock += 2000;
  const event = store.claim(alarm.id, alarm.nextAt)!;
  store.finish(event.eventId, 'snooze'); store.finish(event.eventId, 'snooze');
  assert.equal(store.state().alarms.length, 2);
  assert.equal(store.state().alarms.find(a => a.enabled)!.nextAt, clock + 300000);
  store.close(); store = new AlarmStore(path, () => clock);
  store.finish(event.eventId, 'snooze');
  assert.equal(store.state().alarms.length, 2); store.close();
}));
test('recurring alarms keep their schedule when an independent reminder is added', () => {
  let clock = now; const store = new AlarmStore(':memory:', () => clock);
  try {
    store.save({ ...alarm, days: [1, 2, 3, 4, 5] }); clock += 2000;
    const event = store.claim(alarm.id, alarm.nextAt)!;
    const next = store.state().alarms[0].nextAt;
    store.finish(event.eventId, 'snooze');
    assert.equal(store.state().alarms[0].nextAt, next);
    assert.equal(new Date(next).getDay(), 1);
  } finally { store.close(); }
});
test('legacy migration merges IDs and never overwrites existing server data', () => {
  const store = new AlarmStore(':memory:', () => now);
  try {
    store.save({ ...alarm, label: 'Donnée partagée' });
    assert.equal(store.import([alarm, { ...alarm, id: 'legacy' }]), 1);
    assert.equal(store.import([alarm, { ...alarm, id: 'legacy' }]), 0);
    assert.equal(store.state().alarms[0].label, 'Donnée partagée');
    assert.equal(store.state().alarms.length, 2);
  } finally { store.close(); }
});
test('invalid imports fail without partially changing the database', () => {
  const store = new AlarmStore(':memory:', () => now);
  try {
    assert.throws(() => store.import([alarm, { ...alarm, id: 'invalid', volume: 999 }]));
    assert.equal(store.state().alarms.length, 0);
    assert.throws(() => store.preferences({ format: 99, night: false }));
  } finally { store.close(); }
});
test('after an outage, overdue one-shot alarms are recorded as missed and disabled', () => {
  let clock = now; const store = new AlarmStore(':memory:', () => clock);
  try {
    store.save(alarm); clock += 10 * 60000;
    assert.equal(store.state().missed, 1);
    assert.equal(store.state().alarms[0].enabled, false);
    assert.equal(store.state().missed, 0);
  } finally { store.close(); }
});
