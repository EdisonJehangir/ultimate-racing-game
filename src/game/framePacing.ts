import { HALF_ROAD, clamp } from './rules';

export const FIXED_STEP_DT = 1 / 60;
export const MAX_RAW_DT = 0.05;
export const MAX_SUBSTEPS = 3;

export interface FramePacerState {
  accumulator: number;
  emaMs: number;
  sampleTimer: number;
  pixelRatioScale: number; // 0.65 .. 1.0 multiplier applied to devicePixelRatio
  cooldown: number;
}

export function createFramePacerState(): FramePacerState {
  return {
    accumulator: 0,
    emaMs: 16.67,
    sampleTimer: 0,
    pixelRatioScale: 1.0,
    cooldown: 0,
  };
}

/**
 * Computes how many deterministic 60Hz physics substeps to execute this frame
 * while clamping raw delta spikes so frame hitches never teleport the vehicle.
 */
export function advanceFrameAccumulator(
  state: FramePacerState,
  rawDt: number,
  fixedDt = FIXED_STEP_DT,
  maxSubsteps = MAX_SUBSTEPS
): { steps: number; clampedDt: number; alpha: number } {
  const clampedDt = clamp(Number.isFinite(rawDt) ? rawDt : fixedDt, 0.001, MAX_RAW_DT);
  state.accumulator += clampedDt;

  // Exponentially smoothed frame time in milliseconds
  const ms = clampedDt * 1000;
  state.emaMs = state.emaMs * 0.88 + ms * 0.12;

  let steps = 0;
  while (state.accumulator >= fixedDt && steps < maxSubsteps) {
    state.accumulator -= fixedDt;
    steps += 1;
  }

  // Prevent runaway backlog on sustained slow frames
  if (steps === maxSubsteps && state.accumulator > fixedDt) {
    state.accumulator = 0;
  }

  const alpha = clamp(state.accumulator / fixedDt, 0, 1);
  return { steps, clampedDt, alpha };
}

/**
 * Smooth adaptive resolution scaler: lowers pixelRatio slightly when average frame time
 * exceeds 21ms (<47 FPS) to prioritize rock-solid 60 FPS input responsiveness, and gently
 * restores sharpness once the device stays comfortably above 60 FPS (<13.5ms).
 */
export function stepAdaptiveQuality(
  state: FramePacerState,
  dt: number,
  basePixelRatio: number,
  isSoftwareGl: boolean
): { changed: boolean; pixelRatio: number } {
  if (isSoftwareGl) {
    return { changed: false, pixelRatio: 1 };
  }

  state.cooldown = Math.max(0, state.cooldown - dt);
  state.sampleTimer += dt;
  if (state.sampleTimer < 1.2 || state.cooldown > 0) {
    return { changed: false, pixelRatio: Math.max(0.85, basePixelRatio * state.pixelRatioScale) };
  }
  state.sampleTimer = 0;

  let nextScale = state.pixelRatioScale;
  if (state.emaMs > 21.5 && state.pixelRatioScale > 0.65) {
    nextScale = Math.max(0.65, Number((state.pixelRatioScale - 0.12).toFixed(2)));
  } else if (state.emaMs < 13.5 && state.pixelRatioScale < 1.0) {
    nextScale = Math.min(1.0, Number((state.pixelRatioScale + 0.08).toFixed(2)));
  }

  const changed = nextScale !== state.pixelRatioScale;
  if (changed) {
    state.pixelRatioScale = nextScale;
    state.cooldown = 2.0;
  }
  return { changed, pixelRatio: Math.max(0.85, basePixelRatio * state.pixelRatioScale) };
}

/**
 * Maps highway world coordinates (x across road, z ahead/behind player) into normalized
 * radar minimap coordinates (u: 0..1 left-to-right, v: 0..1 far-ahead top to behind bottom).
 */
export function projectToMinimap(
  worldX: number,
  worldZ: number,
  aheadMeters = 155,
  behindMeters = 18
): { u: number; v: number; visible: boolean } {
  const visible = worldZ >= -aheadMeters && worldZ <= behindMeters;
  const u = clamp((worldX + HALF_ROAD) / (HALF_ROAD * 2), 0.06, 0.94);
  const v = clamp((worldZ + aheadMeters) / (aheadMeters + behindMeters), 0.02, 0.98);
  return { u, v, visible };
}
