import { clamp } from './rules';
import type {
  DecalPreset,
  GhostRecording,
  GhostSample,
  LeaderboardEntry,
  MissionDef,
  NeonPreset,
  PhotoFilterId,
  RimPreset,
  UpgradeKey,
  UpgradeLevels,
  UpgradeSpec,
} from './types';

export const STARTING_CREDITS = 650;
export const MAX_UPGRADE_LEVEL = 4;
export const MAX_LEADERBOARD_ENTRIES = 8;

export const DEFAULT_UPGRADES: UpgradeLevels = {
  grip: 0,
  brake: 0,
  turbo: 0,
  handling: 0,
};

export const UPGRADE_SPECS: UpgradeSpec[] = [
  {
    key: 'grip',
    label: 'Grip',
    desc: 'Wet traction & drift hold',
    costs: [250, 450, 750, 1200],
  },
  {
    key: 'brake',
    label: 'Brake',
    desc: 'Shorter stops & bite',
    costs: [220, 420, 700, 1100],
  },
  {
    key: 'turbo',
    label: 'Turbo Spool',
    desc: 'Faster spool & boost pull',
    costs: [280, 520, 860, 1350],
  },
  {
    key: 'handling',
    label: 'Handling',
    desc: 'Sharper lane-snap & roll',
    costs: [240, 440, 720, 1150],
  },
];

export const RIM_PRESETS: RimPreset[] = [
  { id: 'twin', label: 'Twin Chrome', swatch: '#cbd5e1', spokeHex: 0xe2e8f0, barrelHex: 0x3b424d },
  { id: 'gold_mesh', label: 'Gold Mesh', swatch: '#d97706', spokeHex: 0xd4a03a, barrelHex: 0x2c2419 },
  { id: 'aero', label: 'Aero Carbon', swatch: '#334155', spokeHex: 0x1e293b, barrelHex: 0x0f172a },
  { id: 'red_lip', label: 'Apex Red', swatch: '#dc2626', spokeHex: 0x1f2937, barrelHex: 0x111827, accentHex: 0xef4444 },
];

export const NEON_PRESETS: NeonPreset[] = [
  { id: 'none', label: 'Off', hex: 0x000000, swatch: '#1e293b' },
  { id: 'cyan', label: 'Cyan', hex: 0x22d3ee, swatch: '#22d3ee' },
  { id: 'amber', label: 'Amber', hex: 0xfbbf24, swatch: '#fbbf24' },
  { id: 'crimson', label: 'Crimson', hex: 0xf43f5e, swatch: '#f43f5e' },
  { id: 'emerald', label: 'Emerald', hex: 0x34d399, swatch: '#34d399' },
];

export const DECAL_PRESETS: DecalPreset[] = [
  { id: 'clean', label: 'Clean', swatch: '#475569' },
  { id: 'stripe', label: 'Twin Stripe', swatch: '#f8fafc' },
  { id: 'side_apex', label: 'Apex Blade', swatch: '#f59e0b' },
  { id: 'carbon_hood', label: 'Carbon Hood', swatch: '#1e293b' },
];

export const PHOTO_FILTERS: { id: PhotoFilterId; label: string; css: string }[] = [
  { id: 'natural', label: 'Natural', css: 'none' },
  { id: 'sunset', label: 'Warm Film', css: 'contrast(1.08) saturate(1.24) sepia(0.18)' },
  { id: 'cyber', label: 'Cyber Night', css: 'contrast(1.16) saturate(1.38) hue-rotate(-14deg)' },
  { id: 'noir', label: 'Noir B&W', css: 'grayscale(1) contrast(1.28) brightness(0.95)' },
];

export const MISSIONS: MissionDef[] = [
  {
    id: 'weave_3',
    title: 'Traffic Weaver',
    objective: '3 Near Misses',
    type: 'near_miss',
    target: 3,
    durationSec: 35,
    rewardCredits: 350,
  },
  {
    id: 'clean_sector',
    title: 'Clean Sector',
    objective: 'Drive 0.70 km',
    type: 'clean_dist',
    target: 0.7,
    durationSec: 40,
    rewardCredits: 400,
  },
  {
    id: 'drift_line',
    title: 'Drift Line',
    objective: '450 Drift Pts',
    type: 'drift_score',
    target: 450,
    durationSec: 45,
    rewardCredits: 450,
  },
  {
    id: 'speed_demon',
    title: 'Speed Demon',
    objective: 'Hold 220+ KM/H (6s)',
    type: 'high_speed_time',
    target: 6,
    durationSec: 30,
    rewardCredits: 380,
  },
  {
    id: 'risk_taker',
    title: 'Risk Taker',
    objective: '2 Risk Bonus / Stunts',
    type: 'risk_combo',
    target: 2,
    durationSec: 50,
    rewardCredits: 520,
  },
];

export interface UpgradePhysicsProfile {
  gripBonus: number;       // 0..0.32 added to effective tire grip
  slipMultiplier: number;  // 0.68..1.0 tighter rear slip control
  brakeRateMult: number;   // 1.0..1.65 sharper braking response
  brakeDiveMult: number;   // 1.0..1.25 crisp suspension pitch cue
  accelRateMult: number;   // 1.0..1.48 faster turbo spool up
  boostSpeedBonus: number; // 0..18 extra boost top speed feel
  nitroRegenMult: number;  // 1.0..1.42 faster nitro recovery
  steerRateMult: number;   // 1.0..1.45 snappier turn-in & reversal
  lateralSpeedMult: number;// 1.0..1.24 crisper lane-change authority
  bodyRollMult: number;    // 0.72..1.0 flatter chassis cornering
}

/**
 * Computes physically distinct handling characteristics from player upgrade levels
 * so each upgrade visibly changes how the car feels rather than adding flat "Speed +1".
 */
export function getUpgradePhysics(upgrades: UpgradeLevels): UpgradePhysicsProfile {
  const grip = clamp(upgrades.grip, 0, MAX_UPGRADE_LEVEL);
  const brake = clamp(upgrades.brake, 0, MAX_UPGRADE_LEVEL);
  const turbo = clamp(upgrades.turbo, 0, MAX_UPGRADE_LEVEL);
  const handling = clamp(upgrades.handling, 0, MAX_UPGRADE_LEVEL);

  return {
    gripBonus: grip * 0.08,
    slipMultiplier: 1 - grip * 0.08,
    brakeRateMult: 1 + brake * 0.16,
    brakeDiveMult: 1 + brake * 0.06,
    accelRateMult: 1 + turbo * 0.12,
    boostSpeedBonus: turbo * 4.5,
    nitroRegenMult: 1 + turbo * 0.105,
    steerRateMult: 1 + handling * 0.115,
    lateralSpeedMult: 1 + handling * 0.06,
    bodyRollMult: 1 - handling * 0.07,
  };
}

export function getUpgradeCost(key: UpgradeKey, currentLevel: number): number | null {
  const spec = UPGRADE_SPECS.find((s) => s.key === key);
  if (!spec || currentLevel < 0 || currentLevel >= MAX_UPGRADE_LEVEL) return null;
  return spec.costs[currentLevel];
}

export function computeRunCredits(
  score: number,
  nearMisses: number,
  missionsCleared: number,
  checkpoints: number
): number {
  const scoreCr = Math.floor(Math.max(0, score) * 0.09);
  const missCr = Math.max(0, nearMisses) * 28;
  const missionCr = Math.max(0, missionsCleared) * 60;
  const cpCr = Math.max(0, checkpoints) * 45;
  return Math.max(25, scoreCr + missCr + missionCr + cpCr);
}

/**
 * Pure linear interpolation over recorded ghost car samples at elapsed run time `t`.
 * Returns null if the recording is empty or the run time is well past the recording end.
 */
export function sampleGhostAtTime(
  samples: ReadonlyArray<GhostSample>,
  t: number
): GhostSample | null {
  if (samples.length === 0) return null;
  if (t <= samples[0].t) return samples[0];
  const last = samples[samples.length - 1];
  if (t >= last.t) return last;

  // Binary search segment containing t
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= t) lo = mid;
    else hi = mid;
  }

  const a = samples[lo];
  const b = samples[hi];
  const span = Math.max(0.0001, b.t - a.t);
  const alpha = clamp((t - a.t) / span, 0, 1);

  return {
    t,
    x: a.x + (b.x - a.x) * alpha,
    distKm: a.distKm + (b.distKm - a.distKm) * alpha,
    airH: a.airH + (b.airH - a.airH) * alpha,
    yaw: a.yaw + (b.yaw - a.yaw) * alpha,
  };
}

/**
 * Checks whether a finished run qualifies to replace the stored ghost replay.
 */
export function shouldSaveGhost(
  existing: GhostRecording | null,
  score: number,
  sampleCount: number
): boolean {
  if (sampleCount < 8) return false;
  if (!existing) return true;
  return score > existing.score;
}

/**
 * Inserts a new leaderboard run, sorts descending by score, and keeps the top entries.
 */
export function insertLeaderboardEntry(
  entries: ReadonlyArray<LeaderboardEntry>,
  next: LeaderboardEntry
): LeaderboardEntry[] {
  return [...entries, next]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_LEADERBOARD_ENTRIES);
}

/**
 * Picks the next cycling 30–60s mission without repeating the immediate previous mission.
 */
export function pickMission(index: number): MissionDef {
  return MISSIONS[((index % MISSIONS.length) + MISSIONS.length) % MISSIONS.length];
}
