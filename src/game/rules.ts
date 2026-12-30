import type { CarFinishPreset, TrafficEntityState } from './types';

export const ROAD_WIDTH = 16;
export const HALF_ROAD = ROAD_WIDTH / 2;
export const LANE_WIDTH = 3.5;
export const LANE_CENTERS = [-5.25, -1.75, 1.75, 5.25] as const;
export const LANE_BASE_SPEEDS = [24, 31, 39, 48] as const;

export const MIN_SPEED = 14;
export const CRUISE_SPEED = 56;
export const MAX_SPEED = 114;
export const BOOST_SPEED = 168;
export const SPEED_TO_KMH = 1.98;

export const PLAYER_HALF_W = 0.88;
export const PLAYER_HALF_L = 2.02;
export const PLAYER_MAX_X = HALF_ROAD - 1.55;

export const COMBO_DURATION = 4.2;
export const MAX_COMBO = 5;

export const CAR_FINISHES: CarFinishPreset[] = [
  {
    id: 'rosso',
    label: 'Rosso Corsa',
    hex: 0xb91c1c,
    swatch: '#dc2626',
    caliperHex: 0xf59e0b,
    metalness: 0.72,
    roughness: 0.22,
  },
  {
    id: 'silver',
    label: 'GT Silver',
    hex: 0xc8d0d8,
    swatch: '#cbd5e1',
    caliperHex: 0xdc2626,
    metalness: 0.88,
    roughness: 0.18,
  },
  {
    id: 'sapphire',
    label: 'Sapphire Blue',
    hex: 0x1d4ed8,
    swatch: '#2563eb',
    caliperHex: 0xfbbf24,
    metalness: 0.78,
    roughness: 0.2,
  },
  {
    id: 'copper',
    label: 'Sunset Copper',
    hex: 0xc2410c,
    swatch: '#ea580c',
    caliperHex: 0xe2e8f0,
    metalness: 0.82,
    roughness: 0.22,
  },
];

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function clampPlayerX(x: number): number {
  return clamp(x, -PLAYER_MAX_X, PLAYER_MAX_X);
}

/**
 * Exponential frame-rate independent smoothing helper (mirrors THREE.MathUtils.damp).
 */
export function expDamp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/**
 * Computes realistic 6-speed automatic gear and RPM ratio (0.18..0.99) from internal speed.
 */
export function computeGearAndRpm(speed: number): { gear: number; rpmRatio: number } {
  const kmh = Math.max(0, speed * SPEED_TO_KMH);
  const thresholds = [0, 48, 92, 138, 190, 248, 345];
  let gear = 1;
  for (let i = 1; i <= 6; i++) {
    if (kmh >= thresholds[i - 1]) {
      gear = i;
    }
  }
  const low = thresholds[gear - 1];
  const high = thresholds[gear];
  const normalized = clamp((kmh - low) / Math.max(1, high - low), 0, 1);
  // Natural lower RPM floor after upshifting
  const rpmRatio = gear === 1 ? clamp(0.16 + normalized * 0.82, 0.16, 0.99) : clamp(0.42 + normalized * 0.56, 0.42, 0.99);
  return { gear, rpmRatio };
}

/**
 * Pure collision check between player car (at px, 0) and a traffic vehicle.
 */
export function isColliding(
  px: number,
  pz: number,
  traffic: Pick<TrafficEntityState, 'x' | 'z' | 'halfW' | 'halfL'>
): boolean {
  const dx = Math.abs(px - traffic.x);
  const dz = Math.abs(pz - traffic.z);
  return dx < PLAYER_HALF_W + traffic.halfW && dz < PLAYER_HALF_L + traffic.halfL;
}

/**
 * Pure near-miss check: vehicle has just passed the player closely at high speed without colliding.
 */
export function isNearMiss(
  px: number,
  pz: number,
  speed: number,
  traffic: Pick<TrafficEntityState, 'x' | 'z' | 'halfW' | 'halfL' | 'nearMissed'>
): boolean {
  if (traffic.nearMissed || speed <= 52) return false;
  const dx = Math.abs(px - traffic.x);
  const dz = Math.abs(pz - traffic.z);
  return traffic.z > pz + 1.2 && dz < 6.8 && dx < traffic.halfW + PLAYER_HALF_W + 1.45;
}

export function calculateNearMissBonus(combo: number, isBoosting: boolean): number {
  const base = isBoosting ? 140 : 80;
  return Math.round(base * clamp(combo, 1, MAX_COMBO));
}

/**
 * Anti-wall lane picker: guarantees at least one lane remains open in the spawn band
 * and enforces minimum spacing inside the selected lane.
 */
export function pickSpawnLane(
  existing: Pick<TrafficEntityState, 'laneIdx' | 'z'>[],
  spawnZ: number,
  rngValue: number
): number | null {
  const blockedInBand = new Set<number>();
  for (const t of existing) {
    if (t.z < spawnZ + 52 && t.z > spawnZ - 26) {
      blockedInBand.add(t.laneIdx);
    }
  }
  // Always leave at least one lane open across the highway
  if (blockedInBand.size >= LANE_CENTERS.length - 1) {
    return null;
  }

  const openLanes: number[] = [];
  for (let i = 0; i < LANE_CENTERS.length; i++) {
    if (!blockedInBand.has(i)) {
      const tooClose = existing.some((t) => t.laneIdx === i && Math.abs(t.z - spawnZ) < 42);
      if (!tooClose) openLanes.push(i);
    }
  }

  if (openLanes.length === 0) return null;
  const idx = Math.floor(clamp(rngValue, 0, 0.9999) * openLanes.length);
  return openLanes[idx];
}

export function computeSpawnInterval(score: number, rngValue: number): number {
  const difficulty = Math.min(score / 4800, 0.52);
  const base = 0.88 - difficulty;
  return Math.max(0.32, base + clamp(rngValue, 0, 1) * 0.28);
}

/**
 * Calculates deterministic score step for a frame tick.
 */
export function computeScoreStep(speed: number, dt: number, isBoosting: boolean, combo: number): number {
  const boostMult = isBoosting ? 1.65 : 1.0;
  const comboMult = 1 + (clamp(combo, 1, MAX_COMBO) - 1) * 0.12;
  return speed * dt * boostMult * comboMult;
}
