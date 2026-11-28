import type { Alarm, Preferences } from './alarm.ts';
export interface SharedState { alarms: Alarm[]; versions: Record<string, number>; preferences: Preferences; revision: number; installationId: string; missed: number; }
export interface Claim { alarm: Alarm; eventId: string; }
export interface Mutation { state: SharedState; claim?: Claim | null; imported?: number; }
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api/' + path, {
    method, cache: 'no-store', signal: AbortSignal.timeout(8000),
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'Le serveur est indisponible. Réessayez.');
  return result as T;
}
