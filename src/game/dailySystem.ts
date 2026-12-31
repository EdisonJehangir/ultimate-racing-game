import type { ChallengeMetric, ChallengeMission, DailySystemState } from './types';

export const DAILY_STREAK_REWARDS = [200, 300, 450, 600, 800, 1000, 1500] as const;
export const DAILY_SWEEP_BONUS = 500;
export const CHALLENGE_REROLL_COST = 100;

interface ChallengeTemplate {
  id: string;
  title: string;
  desc: string;
  metric: ChallengeMetric;
  target: number;
  rewardCredits: number;
}

export const CHALLENGE_POOL: readonly ChallengeTemplate[] = [
  {
    id: 'ch_near_miss_8',
    title: 'Close Shave',
    desc: 'Pull off 8 near misses',
    metric: 'near_misses',
    target: 8,
    rewardCredits: 320,
  },
  {
    id: 'ch_dist_25',
    title: 'Highway Tour',
    desc: 'Cover 2.5 km total',
    metric: 'distance_km',
    target: 2.5,
    rewardCredits: 350,
  },
  {
    id: 'ch_score_4000',
    title: 'High Roller',
    desc: 'Earn 4,000 total score',
    metric: 'score_total',
    target: 4000,
    rewardCredits: 400,
  },
  {
    id: 'ch_drift_900',
    title: 'Tire Smoker',
    desc: 'Score 900 drift points',
    metric: 'drift_points',
    target: 900,
    rewardCredits: 380,
  },
  {
    id: 'ch_stunts_3',
    title: 'Airborne Ace',
    desc: 'Land 3 ramps or express clears',
    metric: 'stunts',
    target: 3,
    rewardCredits: 420,
  },
  {
    id: 'ch_checkpoints_3',
    title: 'Storm Chaser',
    desc: 'Cross 3 weather checkpoints',
    metric: 'checkpoints',
    target: 3,
    rewardCredits: 450,
  },
  {
    id: 'ch_speed_260',
    title: 'Redline Run',
    desc: 'Reach 260 KM/H top speed',
    metric: 'top_speed_kmh',
    target: 260,
    rewardCredits: 360,
  },
  {
    id: 'ch_express_2',
    title: 'Shortcut Pro',
    desc: 'Clear 2 Express lanes',
    metric: 'express_runs',
    target: 2,
    rewardCredits: 480,
  },
];

export function getLocalDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDayDiff(prevKey: string | null, nextKey: string): number {
  if (!prevKey) return 999;
  const parse = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    return Date.UTC(y || 1970, (m || 1) - 1, d || 1);
  };
  const diffMs = parse(nextKey) - parse(prevKey);
  return Math.round(diffMs / (24 * 60 * 60 * 1000));
}

function hashDaySeed(dayKey: string, offset: number): number {
  let h = 2166136261 ^ offset;
  for (let i = 0; i < dayKey.length; i++) {
    h ^= dayKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Deterministically picks 3 distinct challenge missions for the given day & rotation offset.
 */
export function generateRotatingChallenges(dayKey: string, rotationOffset = 0): ChallengeMission[] {
  const pool = [...CHALLENGE_POOL];
  const seed = hashDaySeed(dayKey, rotationOffset * 97 + 13);
  const picked: ChallengeMission[] = [];
  let cursor = seed % pool.length;

  for (let i = 0; i < 3 && pool.length > 0; i++) {
    const idx = (cursor + i * 2 + Math.floor(seed / (i + 3))) % pool.length;
    const tpl = pool.splice(idx, 1)[0];
    picked.push({
      id: `${dayKey}_r${rotationOffset}_${tpl.id}`,
      title: tpl.title,
      desc: tpl.desc,
      metric: tpl.metric,
      target: tpl.target,
      progress: 0,
      rewardCredits: tpl.rewardCredits,
      claimed: false,
    });
    cursor = (cursor + 3) % Math.max(1, pool.length);
  }
  return picked;
}

export function createInitialDailyState(todayKey = getLocalDayKey()): DailySystemState {
  return {
    lastClaimDay: null,
    streakDay: 1, // 1..7 next claimable day slot
    totalDailyClaims: 0,
    challengeDay: todayKey,
    rotationOffset: 0,
    sweepClaimed: false,
    challenges: generateRotatingChallenges(todayKey, 0),
  };
}

/**
 * Syncs stored daily state to the current calendar day:
 * - Resets challenge missions if the day rolled over.
 * - Preserves/advances login streak properly (consecutive day continues, missed day resets to Day 1).
 */
export function ensureDailyState(
  raw: Partial<DailySystemState> | undefined,
  todayKey = getLocalDayKey()
): DailySystemState {
  if (!raw || typeof raw !== 'object') {
    return createInitialDailyState(todayKey);
  }

  const lastClaimDay = typeof raw.lastClaimDay === 'string' ? raw.lastClaimDay : null;
  const diff = getDayDiff(lastClaimDay, todayKey);
  let streakDay = typeof raw.streakDay === 'number' && raw.streakDay >= 1 && raw.streakDay <= 7 ? Math.floor(raw.streakDay) : 1;

  if (lastClaimDay && diff > 1) {
    // Missed at least one full day — streak resets to Day 1
    streakDay = 1;
  }

  const needsNewChallenges =
    raw.challengeDay !== todayKey || !Array.isArray(raw.challenges) || raw.challenges.length === 0;
  const rotationOffset = needsNewChallenges
    ? 0
    : typeof raw.rotationOffset === 'number' && Number.isFinite(raw.rotationOffset)
    ? Math.max(0, Math.floor(raw.rotationOffset))
    : 0;

  return {
    lastClaimDay,
    streakDay,
    totalDailyClaims: typeof raw.totalDailyClaims === 'number' ? Math.max(0, Math.floor(raw.totalDailyClaims)) : 0,
    challengeDay: todayKey,
    rotationOffset,
    sweepClaimed: needsNewChallenges ? false : Boolean(raw.sweepClaimed),
    challenges: needsNewChallenges
      ? generateRotatingChallenges(todayKey, 0)
      : raw.challenges!.slice(0, 3),
  };
}

export function canClaimDailyReward(state: DailySystemState, todayKey = getLocalDayKey()): boolean {
  return state.lastClaimDay !== todayKey;
}

export function getTodayDailyRewardCredits(state: DailySystemState): number {
  const idx = Math.max(0, Math.min(DAILY_STREAK_REWARDS.length - 1, state.streakDay - 1));
  return DAILY_STREAK_REWARDS[idx];
}

export function claimDailyRewardState(
  state: DailySystemState,
  todayKey = getLocalDayKey()
): { next: DailySystemState; creditsAwarded: number } {
  if (!canClaimDailyReward(state, todayKey)) {
    return { next: state, creditsAwarded: 0 };
  }
  const diff = getDayDiff(state.lastClaimDay, todayKey);
  const currentClaimDay = state.lastClaimDay && diff > 1 ? 1 : state.streakDay;
  const idx = Math.max(0, Math.min(DAILY_STREAK_REWARDS.length - 1, currentClaimDay - 1));
  const creditsAwarded = DAILY_STREAK_REWARDS[idx];
  const nextStreakDay = currentClaimDay >= 7 ? 1 : currentClaimDay + 1;

  return {
    next: {
      ...state,
      lastClaimDay: todayKey,
      streakDay: nextStreakDay,
      totalDailyClaims: state.totalDailyClaims + 1,
    },
    creditsAwarded,
  };
}

export type ChallengeDelta = Partial<Record<ChallengeMetric, number>>;

/**
 * Applies gameplay metric increments (or max value for peak metrics like top_speed_kmh)
 * to all active unclaimed challenges. Returns newly completed challenge titles for subtle popups.
 */
export function applyChallengeDelta(
  challenges: ReadonlyArray<ChallengeMission>,
  delta: ChallengeDelta
): { next: ChallengeMission[]; newlyCompleted: ChallengeMission[] } {
  const newlyCompleted: ChallengeMission[] = [];
  const next = challenges.map((ch) => {
    const val = delta[ch.metric];
    if (ch.claimed || val === undefined || val <= 0) return ch;
    const wasDone = ch.progress >= ch.target;
    const updated =
      ch.metric === 'top_speed_kmh'
        ? Math.max(ch.progress, val)
        : Math.min(ch.target, ch.progress + val);
    const out = { ...ch, progress: Number(updated.toFixed(2)) };
    if (!wasDone && out.progress >= out.target) {
      newlyCompleted.push(out);
    }
    return out;
  });
  return { next, newlyCompleted };
}

export function claimChallengeState(
  state: DailySystemState,
  challengeId: string
): { next: DailySystemState; creditsAwarded: number } {
  const target = state.challenges.find((c) => c.id === challengeId);
  if (!target || target.claimed || target.progress < target.target) {
    return { next: state, creditsAwarded: 0 };
  }
  return {
    next: {
      ...state,
      challenges: state.challenges.map((c) =>
        c.id === challengeId ? { ...c, claimed: true } : c
      ),
    },
    creditsAwarded: target.rewardCredits,
  };
}

export function canClaimDailySweep(state: DailySystemState): boolean {
  return (
    !state.sweepClaimed &&
    state.challenges.length === 3 &&
    state.challenges.every((c) => c.claimed)
  );
}

export function claimDailySweepState(
  state: DailySystemState
): { next: DailySystemState; creditsAwarded: number } {
  if (!canClaimDailySweep(state)) {
    return { next: state, creditsAwarded: 0 };
  }
  return {
    next: { ...state, sweepClaimed: true },
    creditsAwarded: DAILY_SWEEP_BONUS,
  };
}

export function countClaimableRewards(state: DailySystemState, todayKey = getLocalDayKey()): number {
  let count = canClaimDailyReward(state, todayKey) ? 1 : 0;
  for (const ch of state.challenges) {
    if (!ch.claimed && ch.progress >= ch.target) count += 1;
  }
  if (canClaimDailySweep(state)) count += 1;
  return count;
}

export function rotateChallengesState(
  state: DailySystemState,
  todayKey = getLocalDayKey()
): DailySystemState {
  const nextOffset = state.rotationOffset + 1;
  return {
    ...state,
    challengeDay: todayKey,
    rotationOffset: nextOffset,
    sweepClaimed: false,
    challenges: generateRotatingChallenges(todayKey, nextOffset),
  };
}

export function getTimeUntilResetLabel(now = new Date()): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const diffMin = Math.max(1, Math.floor((tomorrow.getTime() - now.getTime()) / 60000));
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return `${hrs}h ${mins}m`;
}
