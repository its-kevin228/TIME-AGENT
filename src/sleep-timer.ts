export const MUSIC_DURATIONS = [30, 60, 120, 240, 480] as const;
export type TimerStatus = 'idle' | 'playing' | 'paused' | 'ended';
export class SleepTimer {
  private deadline = 0;
  private held = 0;
  status: TimerStatus = 'idle';
  private now: () => number;
  constructor(now = Date.now) { this.now = now; }
  start(minutes: number): void {
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 480) throw new Error('La durée doit être comprise entre 1 minute et 8 heures.');
    this.held = minutes * 60000; this.deadline = this.now() + this.held; this.status = 'playing';
  }
  get remaining(): number { return Math.max(0, this.status === 'playing' ? this.deadline - this.now() : this.held); }
  get fade(): number { return Math.min(1, this.remaining / 60000); }
  pause(): void { if (this.status === 'playing') { this.held = this.remaining; this.status = 'paused'; } }
  resume(): void { if (this.status === 'paused' && this.held > 0) { this.deadline = this.now() + this.held; this.status = 'playing'; } }
  stop(ended = false): void { this.held = 0; this.status = ended ? 'ended' : 'idle'; }
}
export function remainingLabel(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds % 3600 / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}
