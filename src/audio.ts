import type { Sound } from './alarm.ts';

/** Audio is created/resumed only by an explicit user action. */
export class GentleAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private sources: AudioScheduledSourceNode[] = [];
  private timer: ReturnType<typeof setInterval> | undefined;
  private noise: AudioBuffer | null = null;
  private generation = 0;
  get ready(): boolean { return this.context?.state === 'running'; }

  async unlock(): Promise<void> {
    if (!this.context || this.context.state === 'closed') this.context = new AudioContext();
    if (this.context.state !== 'running') await this.context.resume();
    if (this.context.state !== 'running') throw new Error('Le son est bloqué. Autorisez le son dans votre navigateur.');
  }

  async play(sound: Sound, volume: number, gradual: boolean, preview = false): Promise<void> {
    this.stop();
    const generation = this.generation;
    await this.unlock();
    if (generation !== this.generation) return;
    const ctx = this.context!;
    const master = ctx.createGain();
    master.connect(ctx.destination);
    this.master = master;
    const ceiling = Math.min(0.65, Math.max(0.02, volume / 100 * 0.65));
    master.gain.setValueAtTime(gradual && !preview ? ceiling * 0.025 : ceiling * 0.5, ctx.currentTime);
    master.gain.linearRampToValueAtTime(preview ? ceiling * 0.7 : ceiling, ctx.currentTime + (gradual && !preview ? 60 : 0.8));
    const cycle = () => {
      if (sound === 'rain') this.rain(ctx, master);
      else this.melody(ctx, master, sound);
    };
    cycle();
    this.timer = setInterval(cycle, 8000);
  }

  private track(source: AudioScheduledSourceNode): void {
    this.sources.push(source);
    source.addEventListener('ended', () => {
      source.disconnect();
      this.sources = this.sources.filter(item => item !== source);
    }, { once: true });
  }

  private melody(ctx: AudioContext, master: GainNode, sound: 'dawn' | 'crystal'): void {
    const notes = sound === 'dawn' ? [261.63, 329.63, 392, 329.63] : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((frequency, index) => {
      [1, 2, 3].forEach((harmonic) => {
        const oscillator = ctx.createOscillator();
        const envelope = ctx.createGain();
        const start = ctx.currentTime + 0.05 + index * 1.8;
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency * harmonic;
        envelope.gain.setValueAtTime(0, start);
        envelope.gain.linearRampToValueAtTime(0.22 / (harmonic * harmonic), start + 0.08);
        envelope.gain.exponentialRampToValueAtTime(0.0001, start + 3.2);
        oscillator.connect(envelope);
        envelope.connect(master);
        oscillator.start(start);
        oscillator.stop(start + 3.3);
        this.track(oscillator);
        oscillator.addEventListener('ended', () => envelope.disconnect(), { once: true });
      });
    });
  }

  private rain(ctx: AudioContext, master: GainNode): void {
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 9, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        last = (last + (Math.random() * 2 - 1) * 0.02) / 1.02;
        data[i] = last * 3.5;
      }
    }
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2200;
    const envelope = ctx.createGain();
    const now = ctx.currentTime;
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(0.8, now + 0.8);
    envelope.gain.setValueAtTime(0.8, now + 8);
    envelope.gain.linearRampToValueAtTime(0, now + 9);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(master);
    source.start();
    source.stop(now + 9);
    this.track(source);
    source.addEventListener('ended', () => { filter.disconnect(); envelope.disconnect(); }, { once: true });
  }

  stop(): void {
    this.generation++;
    clearInterval(this.timer);
    const master = this.master;
    const ctx = this.context;
    if (master && ctx) {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.025);
      setTimeout(() => master.disconnect(), 180);
    }
    for (const source of this.sources) { try { source.stop((ctx?.currentTime ?? 0) + 0.15); } catch { /* Already stopped. */ } }
    this.sources = [];
    this.master = null;
  }
}
