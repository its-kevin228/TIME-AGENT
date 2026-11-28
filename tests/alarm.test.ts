import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { afterTrigger, countdown, nextOccurrence, parseAlarms, repeatLabel } from '../src/alarm.ts';
import type { Alarm } from '../src/alarm.ts';

const alarm: Alarm = { id: 'wake', label: 'Réveil', time: '07:00', days: [], sound: 'dawn', volume: 60, gradual: true, enabled: true, nextAt: new Date(2026, 10, 27, 7).getTime() };

test('a future time is scheduled today, at zero seconds', () => {
  const result = new Date(nextOccurrence('07:00', [], new Date(2026, 10, 27, 6, 30, 45)));
  assert.equal(result.getDate(), 27);
  assert.equal(result.getHours(), 7);
  assert.equal(result.getSeconds(), 0);
});
test('a passed time rolls over to tomorrow, including month/year boundaries', () => {
  const result = new Date(nextOccurrence('07:00', [], new Date(2026, 11, 31, 23, 59)));
  assert.equal(result.getFullYear(), 2027);
  assert.equal(result.getMonth(), 0);
  assert.equal(result.getDate(), 1);
});
test('the current minute is not scheduled in the past', () => {
  assert.equal(new Date(nextOccurrence('07:00', [], new Date(2026, 10, 27, 7, 0, 20))).getDate(), 28);
});
test('weekdays skip a Friday evening to Monday', () => {
  const result = new Date(nextOccurrence('07:00', [1, 2, 3, 4, 5], new Date(2026, 10, 27, 8)));
  assert.equal(result.getDay(), 1);
  assert.equal(result.getDate(), 30);
});
test('a weekly alarm at the trigger time advances a full week', () => {
  const result = new Date(nextOccurrence('07:00', [5], new Date(2026, 10, 27, 7)));
  assert.equal(result.getDay(), 5);
  assert.equal(result.getMonth(), 11);
  assert.equal(result.getDate(), 4);
});
test('triggering disables a one-shot alarm and preserves its configuration', () => {
  assert.deepEqual(afterTrigger(alarm, new Date(alarm.nextAt)), { ...alarm, enabled: false });
});
test('triggering a repeating alarm reschedules it without duplicate immediate ringing', () => {
  const repeating = { ...alarm, days: [1, 2, 3, 4, 5] };
  const next = afterTrigger(repeating, new Date(alarm.nextAt + 1000));
  assert.equal(next.enabled, true);
  assert.ok(next.nextAt > alarm.nextAt);
  assert.equal(new Date(next.nextAt).getDay(), 1);
  assert.deepEqual(next.days, repeating.days);
});
test('storage rejects malformed values and keeps valid records', () => {
  assert.deepEqual(parseAlarms(null), []);
  assert.deepEqual(parseAlarms('{broken'), []);
  assert.deepEqual(parseAlarms('{}'), []);
  for (const patch of [{ time: '24:00' }, { time: '7:00' }, { volume: 0 }, { days: [8] }, { days: [1, 1] }, { sound: '__proto__' }, { nextAt: -1 }, { nextAt: 9e15 }, { gradual: 'yes' }, { enabled: 'true' }]) {
    assert.deepEqual(parseAlarms(JSON.stringify([{ ...alarm, ...patch }, alarm])), [alarm]);
  }
});
test('storage deduplicates alarm IDs', () => {
  assert.deepEqual(parseAlarms(JSON.stringify([alarm, alarm])), [alarm]);
});
test('repeat labels are deterministic regardless of selection order', () => {
  assert.equal(repeatLabel([5, 1, 3, 4, 2]), 'En semaine');
  assert.equal(repeatLabel([0, 6]), 'Le week-end');
  assert.equal(repeatLabel([0, 1]), 'Lun, Dim');
  assert.equal(repeatLabel([]), 'Une seule fois');
});
test('countdown never shows a negative delay and rounds up seconds', () => {
  assert.equal(countdown(0, 1000), 'dans quelques instants');
  assert.equal(countdown(30000, 0), 'dans 1 min');
  assert.equal(countdown((24 * 60 + 61) * 60000, 0), 'dans 1 j 1 h 1 min');
});
test('invalid times and repeat days fail explicitly', () => {
  assert.throws(() => nextOccurrence('99:99', []));
  assert.throws(() => nextOccurrence('07:00', [9]));
});
