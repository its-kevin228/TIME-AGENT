import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const base = 'http://127.0.0.1:5173/api/';
async function request(path, method = 'GET', body) {
  const response = await fetch(base + path, { method, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  const data = await response.json();
  assert.ok(response.ok, JSON.stringify(data)); return data;
}
async function waitReady() {
  for (let attempt = 0; attempt < 40; attempt++) {
    try { await request('health'); return; } catch { await new Promise(resolve => setTimeout(resolve, 500)); }
  }
  throw new Error('TIME ne répond pas après redémarrage.');
}
const baseline = await request('state');
const id = 'docker-qa-' + randomUUID();
const alarm = { id, label: 'Vérification temporaire Docker', time: '07:00', days: [], sound: 'dawn', volume: 60, gradual: true, enabled: false, nextAt: Date.now() + 86400000 };
try {
  await request('alarms', 'POST', { alarm });
  execFileSync('docker', ['compose', 'restart', 'app'], { stdio: 'pipe' });
  await waitReady();
  assert.deepEqual((await request('state')).alarms.find(a => a.id === id), alarm);
  console.log('PASS persistent data after Docker restart');
  execFileSync('docker', ['compose', 'up', '-d', '--force-recreate', '--wait', 'app'], { stdio: 'pipe' });
  await waitReady();
  const state = await request('state');
  assert.deepEqual(state.alarms.find(a => a.id === id), alarm);
  assert.equal(state.installationId, baseline.installationId);
  assert.deepEqual(state.preferences, baseline.preferences);
  for (const a of baseline.alarms) assert.ok(state.alarms.some(current => current.id === a.id));
  console.log('PASS persistent data and preferences after container recreation');
  const inspect = JSON.parse(execFileSync('docker', ['inspect', 'time-app-1'], { encoding: 'utf8' }))[0];
  assert.equal(inspect.HostConfig.RestartPolicy.Name, 'always');
  assert.ok(inspect.Mounts.some(m => m.Type === 'volume' && m.Destination === '/data'));
  console.log('PASS restart policy always and durable named volume');
} finally {
  const state = await request('state');
  if (state.alarms.some(a => a.id === id)) await request('alarms/' + id, 'DELETE', { version: state.versions[id] });
  console.log('Temporary QA alarm removed; existing alarms preserved.');
}
