import { ensureDailyState } from './dailySystem';
import { DEFAULT_UPGRADES, STARTING_CREDITS } from './progression';
import type {
  CustomizationConfig,
  DailySystemState,
  GhostRecording,
  LeaderboardEntry,
  UpgradeLevels,
} from './types';

const STORAGE_KEY = 'apex_drift_profile_v1';
const GHOST_KEY = 'apex_drift_ghost_v1';

export interface PlayerProfile {
  credits: number;
  bestScore: number;
  upgrades: UpgradeLevels;
  customization: CustomizationConfig;
  ghostEnabled: boolean;
  leaderboard: LeaderboardEntry[];
  missionsCompletedTotal: number;
  daily: DailySystemState;
}

export const DEFAULT_CUSTOMIZATION: CustomizationConfig = {
  finish: 'rosso',
  rim: 'twin',
  neon: 'none',
  decal: 'clean',
};

export function loadPlayerProfile(legacyBest = 0): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        credits: STARTING_CREDITS,
        bestScore: legacyBest,
        upgrades: { ...DEFAULT_UPGRADES },
        customization: { ...DEFAULT_CUSTOMIZATION },
        ghostEnabled: true,
        leaderboard: [],
        missionsCompletedTotal: 0,
        daily: ensureDailyState(undefined),
      };
    }
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      credits: typeof parsed.credits === 'number' && Number.isFinite(parsed.credits) ? Math.max(0, Math.floor(parsed.credits)) : STARTING_CREDITS,
      bestScore: typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore) ? Math.max(legacyBest, Math.floor(parsed.bestScore)) : legacyBest,
      upgrades: {
        grip: clampInt(parsed.upgrades?.grip, 0, 4),
        brake: clampInt(parsed.upgrades?.brake, 0, 4),
        turbo: clampInt(parsed.upgrades?.turbo, 0, 4),
        handling: clampInt(parsed.upgrades?.handling, 0, 4),
      },
      customization: {
        finish: parsed.customization?.finish ?? 'rosso',
        rim: parsed.customization?.rim ?? 'twin',
        neon: parsed.customization?.neon ?? 'none',
        decal: parsed.customization?.decal ?? 'clean',
      },
      ghostEnabled: typeof parsed.ghostEnabled === 'boolean' ? parsed.ghostEnabled : true,
      leaderboard: Array.isArray(parsed.leaderboard) ? parsed.leaderboard.slice(0, 8) : [],
      missionsCompletedTotal: typeof parsed.missionsCompletedTotal === 'number' ? Math.max(0, Math.floor(parsed.missionsCompletedTotal)) : 0,
      daily: ensureDailyState(parsed.daily),
    };
  } catch {
    return {
      credits: STARTING_CREDITS,
      bestScore: legacyBest,
      upgrades: { ...DEFAULT_UPGRADES },
      customization: { ...DEFAULT_CUSTOMIZATION },
      ghostEnabled: true,
      leaderboard: [],
      missionsCompletedTotal: 0,
      daily: ensureDailyState(undefined),
    };
  }
}

export function savePlayerProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota / privacy failures
  }
}

export function loadGhostRecording(): GhostRecording | null {
  try {
    const raw = localStorage.getItem(GHOST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GhostRecording;
    if (!parsed || !Array.isArray(parsed.samples) || parsed.samples.length < 4) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveGhostRecording(recording: GhostRecording): void {
  try {
    // Keep up to 1200 samples (~2 minutes at 10Hz) so localStorage stays lean
    const trimmed: GhostRecording = {
      ...recording,
      samples: recording.samples.slice(0, 1200),
    };
    localStorage.setItem(GHOST_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota / privacy failures
  }
}

function clampInt(val: unknown, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.floor(val)));
}
