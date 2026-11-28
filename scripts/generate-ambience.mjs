import { mkdir, writeFile } from 'node:fs/promises';

// Original, deterministic instrumental loop. No external recording or download.
const sampleRate = 22050;
const duration = 64;
const tail = 8;
const length = sampleRate * (duration + tail);
const left = new Float32Array(length);
const right = new Float32Array(length);
const hz = midi => 440 * 2 ** ((midi - 69) / 12);
function note(midi, at, sustain, amplitude, pad = false) {
  const frequency = hz(midi);
  const release = pad ? 4 : 3.5;
  const seconds = sustain + release;
  const first = Math.floor(at * sampleRate);
  for (let i = 0; i < seconds * sampleRate && first + i < length; i++) {
    const t = i / sampleRate;
    const attack = Math.min(1, t / (pad ? 1.5 : .045));
    const envelope = attack * Math.exp(-t / (pad ? 5 : 1.5)) * Math.min(1, (seconds - t) / release);
    const fundamental = 2 * Math.PI * frequency * t;
    const tone = Math.sin(fundamental) + .16 * Math.sin(fundamental * 2) * Math.exp(-t * 1.5) + .035 * Math.sin(fundamental * 3) * Math.exp(-t * 2);
    const other = Math.sin(fundamental * 1.0008) + .14 * Math.sin(fundamental * 2.0004) * Math.exp(-t * 1.5);
    left[first + i] += tone * amplitude * envelope;
    right[first + i] += other * amplitude * envelope;
  }
}
const harmony = [[48, 55, 60, 64, 71], [45, 52, 57, 60, 67], [41, 48, 53, 60, 64], [43, 50, 55, 60, 62]];
const melody = [[76, 79, 83, 79], [76, 72, 79, 76], [77, 76, 72, 76], [74, 79, 76, 74]];
for (let bar = 0; bar < 8; bar++) {
  const chord = bar % 4;
  harmony[chord].forEach((pitch, index) => note(pitch, bar * 8 + index * .11, 5, .025, true));
  melody[chord].forEach((pitch, index) => note(pitch, bar * 8 + .7 + index * 1.8, 1, .052));
}
// A quiet stereo echo. Wrap the rendered tail onto the beginning for a seamless loop.
for (let i = 0; i < length; i++) {
  const echo = i - Math.floor(sampleRate * .43);
  if (echo >= 0) { left[i] += right[echo] * .21; right[i] += left[echo] * .18; }
}
const frames = sampleRate * duration;
for (let i = frames; i < length; i++) { left[i - frames] += left[i]; right[i - frames] += right[i]; }
const data = Buffer.alloc(44 + frames * 4);
data.write('RIFF', 0); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8);
data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22);
data.writeUInt32LE(sampleRate, 24); data.writeUInt32LE(sampleRate * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34);
data.write('data', 36); data.writeUInt32LE(frames * 4, 40);
for (let i = 0; i < frames; i++) {
  data.writeInt16LE(Math.round(Math.tanh(left[i] * 1.7) * 27000), 44 + i * 4);
  data.writeInt16LE(Math.round(Math.tanh(right[i] * 1.7) * 27000), 46 + i * 4);
}
await mkdir('public/audio', { recursive: true });
await writeFile('public/audio/nocturne.wav', data);
console.log(`Nocturne: ${duration}s original stereo loop, ${(data.length / 1048576).toFixed(1)} MB.`);
