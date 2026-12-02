import type { InstrumentState } from '../../../lib/instrument/state';

const TAU = Math.PI * 2;
const MAX_TILT = 8 * Math.PI / 180;
const RETURN_SECONDS = 0.22;
const TRANSITION_SECONDS = 0.26;
const ACCENT_SECONDS = 0.92;

export type DisplayMode = 'ascii' | 'dither';
type Profile = { speed: number; aperture: number; light: number; ivory: number; warmth: number };

const profiles: Record<InstrumentState, Profile> = {
  idle:          { speed: 0.32, aperture: 0,     light: 0,    ivory: 0,    warmth: 0 },
  'input-focus': { speed: 0.35, aperture: 0.025, light: 0.06, ivory: 0.18, warmth: 0 },
  running:       { speed: 0.49, aperture: 0.12,  light: 0.12, ivory: 0.28, warmth: 0 },
  success:       { speed: 0.34, aperture: 0.065, light: 0.16, ivory: 0.90, warmth: 0 },
  error:         { speed: 0.26, aperture: 0,     light: 0.04, ivory: 0,    warmth: 0.85 },
};

export type Pose = Profile & { pitch: number; yaw: number; roll: number };

const rest = { pitch: 0.21, yaw: -0.55, roll: -0.025 };
const ease = (x: number) => x * x * (3 - 2 * x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function stillPose(state: InstrumentState): Pose {
  return { ...profiles[state], ...rest };
}

export function createAsciiModel() {
  const pose = stillPose('idle');
  const from = { ...profiles.idle };
  let state: InstrumentState = 'idle';
  let target = profiles.idle;
  let transitionAge = TRANSITION_SECONDS;
  let stateAge = 0;
  let angle = rest.yaw;
  let pitch = 0;
  let yaw = 0;
  let targetPitch = 0;
  let targetYaw = 0;
  let releasePitch = 0;
  let releaseYaw = 0;
  let releaseAge = RETURN_SECONDS;

  function transition(profile: Profile) {
    from.speed = pose.speed;
    from.aperture = pose.aperture;
    from.light = pose.light;
    from.ivory = pose.ivory;
    from.warmth = pose.warmth;
    target = profile;
    transitionAge = 0;
  }

  return {
    pose,
    setState(next: InstrumentState, immediate = false) {
      if (next === state) return;
      state = next;
      stateAge = 0;
      transition(profiles[state]);
      if (immediate) {
        Object.assign(pose, target);
        transitionAge = TRANSITION_SECONDS;
      }
    },
    point(x: number, y: number) {
      const scale = MAX_TILT / Math.max(1, Math.hypot(x, y));
      targetPitch = -y * scale;
      targetYaw = x * scale;
      releaseAge = RETURN_SECONDS;
    },
    releasePointer() {
      targetPitch = 0;
      targetYaw = 0;
      releasePitch = pitch;
      releaseYaw = yaw;
      releaseAge = 0;
    },
    advance(seconds: number) {
      // Bound the jump after a stalled frame. Suspension resets the clock in the canvas driver.
      const dt = Math.max(0, Math.min(seconds, 0.15));
      const previousStateAge = stateAge;
      stateAge += dt;
      if ((state === 'success' || state === 'error') && previousStateAge < ACCENT_SECONDS && stateAge >= ACCENT_SECONDS) {
        transition(profiles.idle);
      }
      transitionAge = Math.min(TRANSITION_SECONDS, transitionAge + dt);
      const blend = ease(transitionAge / TRANSITION_SECONDS);
      const previousSpeed = pose.speed;
      pose.speed = mix(from.speed, target.speed, blend);
      pose.aperture = mix(from.aperture, target.aperture, blend);
      pose.light = mix(from.light, target.light, blend);
      pose.ivory = mix(from.ivory, target.ivory, blend);
      pose.warmth = mix(from.warmth, target.warmth, blend);

      if (releaseAge < RETURN_SECONDS) {
        releaseAge = Math.min(RETURN_SECONDS, releaseAge + dt);
        const remaining = 1 - ease(releaseAge / RETURN_SECONDS);
        pitch = releasePitch * remaining;
        yaw = releaseYaw * remaining;
      } else {
        const follow = 1 - Math.exp(-dt / 0.063);
        pitch = mix(pitch, targetPitch, follow);
        yaw = mix(yaw, targetYaw, follow);
      }

      angle = (angle + (previousSpeed + pose.speed) * 0.5 * dt) % TAU;
      pose.yaw = angle + yaw;
      pose.pitch = rest.pitch + 0.04 * Math.sin(angle - rest.yaw) + pitch;
    },
  };
}
