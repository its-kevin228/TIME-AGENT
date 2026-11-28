export const SOUNDS = { dawn: 'Aube', crystal: 'Cristal', rain: 'Pluie légère' } as const;
export type Sound = keyof typeof SOUNDS;
export interface Alarm {
  id: string;
  time: string;
  label: string;
  days: number[];
  sound: Sound;
  volume: number;
  gradual: boolean;
  enabled: boolean;
  nextAt: number;
}
export interface AmbienceSettings { volume: number; durationMinutes: number; }
export const DEFAULT_AMBIENCE: AmbienceSettings = { volume: 25, durationMinutes: 480 };
export interface Preferences { format: 12 | 24; night: boolean; ambience?: AmbienceSettings; }
export const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const DAY_SHORT = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
export const STORAGE_KEY = 'time.alarms.v1';

export function nextOccurrence(time: string, days: number[], now = new Date()): number {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Heure invalide');
  const [hours, minutes] = time.split(':').map(Number);
  for (let offset = 0; offset <= 7; offset++) {
    const target = new Date(now);
    target.setDate(now.getDate() + offset);
    target.setHours(hours, minutes, 0, 0);
    if (target.getTime() > now.getTime() && (!days.length || days.includes(target.getDay()))) return target.getTime();
  }
  throw new Error('Jours de répétition invalides');
}

export function afterTrigger(alarm: Alarm, now: Date): Alarm {
  return alarm.days.length
    ? { ...alarm, nextAt: nextOccurrence(alarm.time, alarm.days, now) }
    : { ...alarm, enabled: false };
}

export function repeatLabel(days: number[]): string {
  if (!days.length) return 'Une seule fois';
  if (days.length === 7) return 'Tous les jours';
  if (days.length === 5 && [1, 2, 3, 4, 5].every(day => days.includes(day))) return 'En semaine';
  if (days.length === 2 && days.includes(0) && days.includes(6)) return 'Le week-end';
  return [1, 2, 3, 4, 5, 6, 0].filter(day => days.includes(day)).map(day => DAY_SHORT[day]).join(', ');
}

export function countdown(target: number, now: number): string {
  const remaining = Math.max(0, Math.ceil((target - now) / 60000));
  if (!remaining) return 'dans quelques instants';
  const days = Math.floor(remaining / 1440);
  const hours = Math.floor((remaining % 1440) / 60);
  const minutes = remaining % 60;
  return 'dans ' + [days ? `${days} j` : '', hours ? `${hours} h` : '', minutes ? `${minutes} min` : ''].filter(Boolean).join(' ');
}

export function parseAlarms(raw: string | null): Alarm[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const ids = new Set<string>();
    return value.filter((entry): entry is Alarm => {
      if (!entry || typeof entry !== 'object') return false;
      const a = entry as Record<string, unknown>;
      const valid = typeof a.id === 'string' && a.id.length > 0 && !ids.has(a.id)
        && typeof a.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time)
        && typeof a.label === 'string' && a.label.length <= 48
        && Array.isArray(a.days) && a.days.every((day: unknown) => typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6)
        && new Set(a.days).size === a.days.length
        && typeof a.sound === 'string' && Object.hasOwn(SOUNDS, a.sound)
        && typeof a.volume === 'number' && Number.isFinite(a.volume) && a.volume >= 10 && a.volume <= 100
        && typeof a.gradual === 'boolean' && typeof a.enabled === 'boolean'
        && typeof a.nextAt === 'number' && Number.isFinite(a.nextAt) && a.nextAt > 0 && a.nextAt <= 8.64e15;
      if (valid) ids.add(a.id as string);
      return valid;
    });
  } catch { return []; }
}
