import { SleepTimer, remainingLabel } from './sleep-timer.ts';
import type { AmbienceSettings } from './alarm.ts';
import { icon } from './icons.ts';

export class AmbiencePlayer {
  private media: HTMLAudioElement;
  private timer = new SleepTimer();
  private settings: AmbienceSettings = { volume: 25, durationMinutes: 480 };
  private ducked = false;
  private busy = false;
  private generation = 0;
  private sessionDuration = 480 * 60000;
  private onSettings: (settings: AmbienceSettings) => void;
  private onPlay: () => Promise<void>;
  private notify: (message: string) => void;
  constructor(options: { onSettings: (settings: AmbienceSettings) => void; onPlay: () => Promise<void>; notify: (message: string) => void }) {
    this.onSettings = options.onSettings; this.onPlay = options.onPlay; this.notify = options.notify;
    this.media = document.getElementById('background-audio') as HTMLAudioElement;
    this.element('music-play').addEventListener('click', () => { if (this.timer.status === 'playing') this.pause(); else void this.play(); });
    this.element('music-stop').addEventListener('click', () => this.stop());
    this.element<HTMLSelectElement>('music-duration').addEventListener('change', event => {
      this.settings = { ...this.settings, durationMinutes: Number((event.target as HTMLSelectElement).value) };
      this.onSettings({ ...this.settings }); this.render();
    });
    this.element<HTMLInputElement>('music-volume').addEventListener('input', event => {
      this.settings = { ...this.settings, volume: Number((event.target as HTMLInputElement).value) };
      this.applyVolume(); this.render();
    });
    this.element<HTMLInputElement>('music-volume').addEventListener('change', () => this.onSettings({ ...this.settings }));
    this.media.addEventListener('error', () => { if (this.busy || this.timer.status === 'playing') { this.stop(); this.notify('La musique n’a pas pu être chargée. Vérifiez la connexion à TIME et réessayez.'); } });
    this.media.addEventListener('pause', () => { if (this.timer.status === 'playing') { this.timer.pause(); this.render(); } });
    document.addEventListener('visibilitychange', () => this.tick());
    window.addEventListener('pagehide', () => this.stop());
    setInterval(() => this.tick(), 500);
    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => { void this.play(); });
      navigator.mediaSession.setActionHandler('pause', () => this.pause());
      navigator.mediaSession.setActionHandler('stop', () => this.stop());
    }
    this.render();
  }
  private element<T extends HTMLElement = HTMLElement>(id: string): T { return document.getElementById(id) as T; }
  applySettings(settings: AmbienceSettings): void {
    this.settings = { ...settings };
    this.element<HTMLSelectElement>('music-duration').value = String(settings.durationMinutes);
    this.element<HTMLInputElement>('music-volume').value = String(settings.volume);
    this.applyVolume(); this.render();
  }
  setDucked(ducked: boolean): void { if (ducked !== this.ducked) { this.ducked = ducked; this.applyVolume(); } }
  private applyVolume(): void { this.media.volume = this.settings.volume / 100 * (this.ducked ? .1 : 1) * (this.timer.status === 'playing' ? this.timer.fade : 1); }
  private async play(): Promise<void> {
    if (this.busy || this.timer.status === 'playing') return;
    this.busy = true; const generation = ++this.generation; this.render();
    try {
      // Both audio permissions are acquired inside the same explicit play gesture.
      const unlock = this.onPlay();
      this.applyVolume();
      await Promise.all([unlock, this.media.play()]);
      if (generation !== this.generation) { this.media.pause(); return; }
      if (this.timer.status === 'paused' && this.timer.remaining > 0) this.timer.resume();
      else { this.sessionDuration = this.settings.durationMinutes * 60000; this.timer.start(this.settings.durationMinutes); }
      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: 'Nocturne', artist: 'TIME', album: 'Musique de nuit', artwork: [{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
        navigator.mediaSession.playbackState = 'playing';
      }
    } catch { this.media.pause(); if (generation === this.generation) this.notify('La lecture est bloquée. Autorisez le son dans cette fenêtre, puis réessayez.'); }
    finally { this.busy = false; this.render(); }
  }
  private pause(): void {
    this.timer.pause(); this.media.pause();
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
    this.render();
  }
  stop(ended = false): void {
    this.generation++; this.timer.stop(ended); this.media.pause(); this.media.currentTime = 0;
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
    this.render();
  }
  private tick(): void {
    if (this.timer.status === 'playing' && this.timer.remaining <= 0) { this.stop(true); return; }
    this.applyVolume(); this.render();
  }
  private render(): void {
    const running = this.timer.status === 'playing';
    const paused = this.timer.status === 'paused';
    const duration = this.settings.durationMinutes < 60 ? `${this.settings.durationMinutes} min` : `${this.settings.durationMinutes / 60} h`;
    const play = this.element<HTMLButtonElement>('music-play');
    play.innerHTML = icon(running ? 'pause' : 'play') + `<span>${this.busy ? 'Chargement…' : running ? 'Pause' : paused ? 'Reprendre' : 'Écouter'}</span>`;
    play.disabled = this.busy; play.setAttribute('aria-pressed', String(running)); play.setAttribute('aria-busy', String(this.busy));
    this.element<HTMLButtonElement>('music-stop').disabled = !running && !paused && !this.busy;
    this.element<HTMLSelectElement>('music-duration').disabled = running || paused || this.busy;
    this.element('music-volume-value').textContent = `${this.settings.volume} %`;
    this.element('music-remaining').textContent = running || paused ? remainingLabel(this.timer.remaining) : duration;
    this.element('music-state').textContent = running ? 'Arrêt dans' : paused ? 'En pause' : this.timer.status === 'ended' ? 'Session terminée' : 'Arrêt automatique après';
    this.element('sleep-player').dataset.state = this.timer.status;
    const elapsed = this.timer.status === 'ended' ? 1 : running || paused
      ? 1 - this.timer.remaining / this.sessionDuration : 0;
    this.element('session-progress').style.transform = `scaleX(${Math.max(0, Math.min(1, elapsed))})`;
  }
}
