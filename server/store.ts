import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { afterTrigger, nextOccurrence, parseAlarms, DEFAULT_AMBIENCE } from '../src/alarm.ts';
import type { Alarm, Preferences } from '../src/alarm.ts';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
export interface SharedState {
  alarms: Alarm[];
  versions: Record<string, number>;
  preferences: Preferences;
  revision: number;
  installationId: string;
  missed: number;
}
type Row = { data: string; version: number };

export function validateAlarm(input: unknown): Alarm {
  const alarm = parseAlarms(JSON.stringify([input]))[0];
  if (!alarm || alarm.id.length > 100) throw new ApiError(400, 'Les paramètres de l’alarme sont invalides.');
  return alarm;
}

export class AlarmStore {
  private db: DatabaseSync;
  private now: () => number;
  constructor(path: string, now = Date.now) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.now = now;
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS alarms (id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY CHECK(id = 1), revision INTEGER NOT NULL, preferences TEXT NOT NULL, installation_id TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, alarm_id TEXT NOT NULL, occurrence INTEGER NOT NULL, data TEXT NOT NULL, action TEXT, UNIQUE(alarm_id, occurrence));`);
    this.db.prepare('INSERT OR IGNORE INTO meta VALUES (1, 0, ?, ?)').run(JSON.stringify({ format: 24, night: false }), randomUUID());
  }
  close(): void { this.db.close(); }
  healthy(): void { this.db.prepare('SELECT 1').get(); }
  private transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = work(); this.db.exec('COMMIT'); return result; }
    catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  private bump(): void { this.db.exec('UPDATE meta SET revision = revision + 1 WHERE id = 1'); }
  private row(id: string): Row | undefined {
    return this.db.prepare('SELECT data, version FROM alarms WHERE id = ?').get(id) as Row | undefined;
  }
  private update(alarm: Alarm): void {
    this.db.prepare('UPDATE alarms SET data = ?, version = version + 1 WHERE id = ?').run(JSON.stringify(alarm), alarm.id);
  }
  state(): SharedState {
    return this.transaction(() => {
      let missed = 0;
      const alarms: Alarm[] = [];
      const versions: Record<string, number> = Object.create(null);
      for (const row of this.db.prepare('SELECT data, version FROM alarms ORDER BY rowid').all() as Row[]) {
        let alarm = JSON.parse(row.data) as Alarm;
        let version = row.version;
        if (alarm.enabled && alarm.nextAt < this.now() - 5 * 60000) {
          alarm = afterTrigger(alarm, new Date(this.now()));
          this.update(alarm); version++; missed++;
        }
        alarms.push(alarm); versions[alarm.id] = version;
      }
      if (missed) this.bump();
      const meta = this.db.prepare('SELECT * FROM meta WHERE id = 1').get() as { revision: number; preferences: string; installation_id: string };
      const preferences = JSON.parse(meta.preferences) as Preferences;
      preferences.ambience ??= { ...DEFAULT_AMBIENCE };
      return { alarms, versions, preferences, revision: meta.revision, installationId: meta.installation_id, missed };
    });
  }
  save(input: unknown, expectedVersion?: number): void {
    const alarm = validateAlarm(input);
    alarm.nextAt = alarm.enabled ? nextOccurrence(alarm.time, alarm.days, new Date(this.now())) : alarm.nextAt;
    this.transaction(() => {
      const existing = this.row(alarm.id);
      if (existing && expectedVersion === undefined) {
        const stored = JSON.parse(existing.data) as Alarm;
        const fields: (keyof Alarm)[] = ['id', 'time', 'label', 'days', 'sound', 'volume', 'gradual', 'enabled'];
        if (fields.every(key => JSON.stringify(stored[key]) === JSON.stringify(alarm[key]))) return;
      }
      if (existing && existing.version !== expectedVersion) throw new ApiError(409, 'Cette alarme a changé dans un autre navigateur. Rechargez-la avant de la modifier.');
      if (!existing && expectedVersion !== undefined) throw new ApiError(409, 'Cette alarme a été supprimée dans un autre navigateur.');
      if (existing) this.update(alarm);
      else {
        if ((this.db.prepare('SELECT count(*) AS total FROM alarms').get() as { total: number }).total >= 500) throw new ApiError(400, 'La limite de 500 alarmes est atteinte.');
        this.db.prepare('INSERT INTO alarms (id, data) VALUES (?, ?)').run(alarm.id, JSON.stringify(alarm));
      }
      this.bump();
    });
  }
  remove(id: string, version: number): void {
    this.transaction(() => {
      const row = this.row(id);
      if (!row) return;
      if (row.version !== version) throw new ApiError(409, 'Cette alarme a changé dans un autre navigateur. Actualisez puis réessayez.');
      this.db.prepare('DELETE FROM alarms WHERE id = ?').run(id); this.bump();
    });
  }
  preferences(input: unknown): void {
    if (!input || typeof input !== 'object') throw new ApiError(400, 'Réglages invalides.');
    const p = input as Preferences;
    if (![12, 24].includes(p.format) || typeof p.night !== 'boolean') throw new ApiError(400, 'Réglages invalides.');
    if (p.ambience && (!Number.isFinite(p.ambience.volume) || p.ambience.volume < 0 || p.ambience.volume > 100 || ![30, 60, 120, 240, 480].includes(p.ambience.durationMinutes))) throw new ApiError(400, 'Réglages de musique invalides.');
    const old = JSON.parse((this.db.prepare('SELECT preferences FROM meta WHERE id = 1').get() as { preferences: string }).preferences) as Preferences;
    this.db.prepare('UPDATE meta SET preferences = ?, revision = revision + 1 WHERE id = 1').run(JSON.stringify({ format: p.format, night: p.night, ambience: p.ambience ?? old.ambience ?? DEFAULT_AMBIENCE }));
  }
  import(input: unknown): number {
    if (!Array.isArray(input) || input.length > 500) throw new ApiError(400, 'Import invalide.');
    const alarms = input.map(validateAlarm);
    return this.transaction(() => {
      let imported = 0;
      for (const alarm of alarms) {
        if (this.row(alarm.id)) continue;
        if ((this.db.prepare('SELECT count(*) AS total FROM alarms').get() as { total: number }).total >= 500) throw new ApiError(400, 'La limite de 500 alarmes est atteinte.');
        if (alarm.enabled && alarm.nextAt < this.now()) alarm.nextAt = nextOccurrence(alarm.time, alarm.days, new Date(this.now()));
        this.db.prepare('INSERT INTO alarms (id, data) VALUES (?, ?)').run(alarm.id, JSON.stringify(alarm)); imported++;
      }
      if (imported) this.bump();
      return imported;
    });
  }
  claim(id: string, expectedAt: number): { alarm: Alarm; eventId: string } | null {
    return this.transaction(() => {
      const row = this.row(id);
      if (!row) return null;
      const alarm = JSON.parse(row.data) as Alarm;
      if (!alarm.enabled || alarm.nextAt !== expectedAt || alarm.nextAt > this.now()) return null;
      if (alarm.nextAt < this.now() - 5 * 60000) { this.update(afterTrigger(alarm, new Date(this.now()))); this.bump(); return null; }
      const eventId = randomUUID();
      this.db.prepare('INSERT INTO events (id, alarm_id, occurrence, data) VALUES (?, ?, ?, ?)').run(eventId, alarm.id, alarm.nextAt, JSON.stringify(alarm));
      this.update(afterTrigger(alarm, new Date(this.now()))); this.bump();
      return { alarm, eventId };
    });
  }
  finish(eventId: string, action: unknown): void {
    if (action !== 'snooze' && action !== 'dismiss') throw new ApiError(400, 'Action invalide.');
    this.transaction(() => {
      const event = this.db.prepare('SELECT data, action FROM events WHERE id = ?').get(eventId) as { data: string; action: string | null } | undefined;
      if (!event) throw new ApiError(404, 'Déclenchement introuvable.');
      if (event.action) {
        if (event.action !== action) throw new ApiError(409, 'Cette sonnerie a déjà été traitée.');
        return;
      }
      if (action === 'snooze') {
        const alarm = JSON.parse(event.data) as Alarm;
        const nextAt = this.now() + 5 * 60000;
        const snooze = { ...alarm, id: randomUUID(), label: `Rappel : ${alarm.label}`.slice(0, 48), days: [], enabled: true, time: new Date(nextAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), nextAt };
        this.db.prepare('INSERT INTO alarms (id, data) VALUES (?, ?)').run(snooze.id, JSON.stringify(snooze));
      }
      this.db.prepare('UPDATE events SET action = ? WHERE id = ?').run(action, eventId); this.bump();
    });
  }
}
