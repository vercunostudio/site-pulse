import type { InstrumentState } from '../../../lib/instrument/state';

const SAMPLE_HZ = 240;
const SAMPLE_SECONDS = 1 / SAMPLE_HZ;
export const SWEEP_SAMPLES = 4.8 * SAMPLE_HZ;
export const TRAIL_SAMPLES = SWEEP_SAMPLES / 2.4;
const PROFILE_BLEND = 1 - Math.exp(-SAMPLE_SECONDS / 0.07);
const BEAT_VARIATION = [1, 1.018, 0.987, 1.009, 0.978, 1.014] as const;

const PROFILES = {
  idle: { seconds: 1.10, brightness: 0.76, height: 0.9 },
  'input-focus': { seconds: 1.00, brightness: 0.91, height: 0.97 },
  running: { seconds: 0.78, brightness: 1.05, height: 1.04 },
  success: { seconds: 0.92, brightness: 1.18, height: 1.04 },
  error: { seconds: 1.25, brightness: 0.77, height: 0.89 },
} satisfies Record<InstrumentState, { seconds: number; brightness: number; height: number }>;

const WAVE_SAMPLES = 1024;
const waveform = new Float32Array(WAVE_SAMPLES + 1);

// P, Q, R, S and T use independent lobes around an isoelectric baseline.
const lobes = [
  [0.17, 0.035, 0.16],
  [0.37, 0.016, -0.16],
  [0.413, 0.014, 1],
  [0.464, 0.022, -0.31],
  [0.69, 0.067, 0.33],
] as const;

for (let index = 0; index <= WAVE_SAMPLES; index++) {
  const phase = index / WAVE_SAMPLES;
  for (const [center, spread, amplitude] of lobes) {
    const distance = (phase - center) / spread;
    waveform[index] += amplitude * Math.exp(-0.5 * distance * distance);
  }
}

export function sampleWaveform(phase: number): number {
  const position = phase * WAVE_SAMPLES;
  const index = Math.floor(position);
  const next = Math.min(index + 1, WAVE_SAMPLES);
  return waveform[index] + (waveform[next] - waveform[index]) * (position - index);
}

export function createEcgModel() {
  const trail = new Float32Array(TRAIL_SAMPLES + 1);
  let sample = Math.round(SWEEP_SAMPLES * 0.83);
  let phase = 0.91;
  let beat = 0;
  let pendingSeconds = 0;
  let state: InstrumentState = 'idle';
  let stateStart = sample;
  let secondsPerBeat = PROFILES.idle.seconds;
  let brightness = PROFILES.idle.brightness;
  let height = PROFILES.idle.height;
  let orange = 0;

  for (let age = 0; age <= TRAIL_SAMPLES; age++) {
    const earlierPhase = phase - age * SAMPLE_SECONDS / secondsPerBeat;
    trail[(sample - age) % trail.length] = sampleWaveform(earlierPhase - Math.floor(earlierPhase)) * height;
  }

  return {
    get headSample() { return sample; },
    get phase() { return phase; },
    get secondsPerBeat() { return secondsPerBeat; },
    get brightness() { return brightness; },
    get orange() { return orange; },
    valueAt(index: number) { return trail[index % trail.length]; },
    setState(next: InstrumentState) {
      if (next === state) return;
      state = next;
      stateStart = sample;
    },
    advance(deltaSeconds: number) {
      // A long main-thread stall should not replay unbounded work or advance
      // through several decorative beats on the first frame back.
      pendingSeconds += Math.min(deltaSeconds, 0.25);
      while (pendingSeconds + 1e-10 >= SAMPLE_SECONDS) {
        pendingSeconds -= SAMPLE_SECONDS;
        const age = (sample - stateStart) * SAMPLE_SECONDS;
        const profile = state === 'success' && age >= PROFILES.success.seconds
          ? PROFILES.idle
          : PROFILES[state];
        const warmHead = state === 'error' && age < PROFILES.error.seconds
          ? Math.min(1, (PROFILES.error.seconds - age) / 0.3)
          : 0;
        secondsPerBeat += (profile.seconds - secondsPerBeat) * PROFILE_BLEND;
        brightness += (profile.brightness - brightness) * PROFILE_BLEND;
        height += (profile.height - height) * PROFILE_BLEND;
        orange += (warmHead - orange) * PROFILE_BLEND;

        phase += SAMPLE_SECONDS / (secondsPerBeat * BEAT_VARIATION[beat]);
        if (phase >= 1) {
          phase -= 1;
          beat = (beat + 1) % BEAT_VARIATION.length;
        }

        sample++;
        trail[sample % trail.length] = sampleWaveform(phase) * height;
      }
    },
  };
}

export type EcgModel = ReturnType<typeof createEcgModel>;
