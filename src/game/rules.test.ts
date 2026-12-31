import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LANE_CENTERS,
  PLAYER_MAX_X,
  calculateDriftBonus,
  calculateNearMissBonus,
  canTrafficChangeLane,
  clampPlayerX,
  computeGearAndRpm,
  computeScoreStep,
  computeSpawnInterval,
  getNextCheckpointCondition,
  getWeatherGripMultiplier,
  isColliding,
  isNearMiss,
  pickSpawnLane,
  stepAirbornePhysics,
  stepSteeringAssist,
  stepSuspensionSpring,
} from './rules';

test('clampPlayerX keeps vehicle inside guardrails', () => {
  assert.equal(clampPlayerX(0), 0);
  assert.equal(clampPlayerX(99), PLAYER_MAX_X);
  assert.equal(clampPlayerX(-99), -PLAYER_MAX_X);
});

test('computeGearAndRpm scales monotonically across 6 gears', () => {
  const low = computeGearAndRpm(14);
  const mid = computeGearAndRpm(62);
  const top = computeGearAndRpm(160);

  assert.equal(low.gear, 1);
  assert.ok(low.rpmRatio >= 0.16 && low.rpmRatio <= 0.99);
  assert.ok(mid.gear >= 2 && mid.gear <= 4);
  assert.equal(top.gear, 6);
  assert.ok(top.rpmRatio > 0.75);
});

test('isColliding detects overlaps accurately and ignores safe clearances', () => {
  assert.equal(
    isColliding(1.75, 0, { x: 1.75, z: 1.2, halfW: 0.95, halfL: 2.15 }),
    true
  );
  assert.equal(
    isColliding(1.75, 0, { x: -1.75, z: 0, halfW: 0.95, halfL: 2.15 }),
    false
  );
  assert.equal(
    isColliding(1.75, 0, { x: 1.75, z: -6.5, halfW: 1.15, halfL: 3.3 }),
    false
  );
});

test('isNearMiss awards passing closely at speed only once', () => {
  const passing = { x: 0.45, z: 2.4, halfW: 0.95, halfL: 2.15, nearMissed: false };
  assert.equal(isNearMiss(3.0, 0, 78, passing), true);
  assert.equal(isNearMiss(3.0, 0, 30, passing), false);
  assert.equal(isNearMiss(3.0, 0, 78, { ...passing, nearMissed: true }), false);
  assert.equal(isNearMiss(7.0, 0, 78, passing), false);
});

test('calculateNearMissBonus multiplies with combo and boost', () => {
  assert.equal(calculateNearMissBonus(1, false), 90);
  assert.equal(calculateNearMissBonus(3, false), 270);
  assert.equal(calculateNearMissBonus(5, true), 750);
});

test('stepSteeringAssist snaps reversals faster and auto-counter-steers on release', () => {
  const normal = stepSteeringAssist(0, 1, 0, 0.016);
  const reverse = stepSteeringAssist(-0.8, 1, 0, 0.016);
  assert.ok(normal > 0.15);
  assert.ok(reverse > -0.8 + 0.5);

  const counter = stepSteeringAssist(0.1, 0, 0.14, 0.04);
  assert.ok(counter < 0.1);
});

test('stepSuspensionSpring dips under downward impulse and stays bounded', () => {
  const s1 = stepSuspensionSpring(0, -1.6, 0, 110, 10, 0.03);
  assert.ok(s1.y < 0);
  const s2 = stepSuspensionSpring(s1.y, s1.velY, 0, 110, 10, 0.05);
  assert.ok(s2.y >= -0.18 && s2.y <= 0.24);
});

test('calculateDriftBonus scales with duration, combo, and boost', () => {
  const shortDrift = calculateDriftBonus(0.5, 1, false);
  const longDrift = calculateDriftBonus(2.0, 3, true);
  assert.ok(shortDrift.points >= 90);
  assert.ok(shortDrift.nitroRefill >= 10);
  assert.ok(longDrift.points > shortDrift.points * 3);
  assert.ok(longDrift.nitroRefill <= 26);
});

test('pickSpawnLane never creates an impassable 4-lane wall', () => {
  const threeBlocked = [
    { laneIdx: 0, z: -195 },
    { laneIdx: 1, z: -190 },
    { laneIdx: 2, z: -185 },
  ];
  assert.equal(pickSpawnLane(threeBlocked, -195, 0.5), null);

  const twoBlocked = [
    { laneIdx: 0, z: -195 },
    { laneIdx: 2, z: -195 },
  ];
  const chosen = pickSpawnLane(twoBlocked, -195, 0.1);
  assert.ok(chosen === 1 || chosen === 3);
  assert.ok(chosen !== null && chosen >= 0 && chosen < LANE_CENTERS.length);
});

test('computeSpawnInterval speeds up with score and stays bounded', () => {
  const early = computeSpawnInterval(0, 0.5);
  const late = computeSpawnInterval(9000, 0.5);
  assert.ok(late < early);
  assert.ok(late >= 0.32);
});

test('computeScoreStep rewards boost, combo, and express route multipliers', () => {
  const base = computeScoreStep(60, 0.1, false, 1);
  const boosted = computeScoreStep(60, 0.1, true, 1);
  const combo = computeScoreStep(60, 0.1, false, 4);
  const express = computeScoreStep(60, 0.1, false, 1, 1.5);
  assert.ok(boosted > base);
  assert.ok(combo > base);
  assert.ok(express > base);
});

test('getWeatherGripMultiplier reduces grip in rain and storm', () => {
  assert.equal(getWeatherGripMultiplier('clear'), 1.0);
  assert.ok(getWeatherGripMultiplier('rain') < 1.0);
  assert.ok(getWeatherGripMultiplier('storm') < getWeatherGripMultiplier('rain'));
});

test('getNextCheckpointCondition cycles through dynamic weather and time presets', () => {
  const c1 = getNextCheckpointCondition(1);
  const c2 = getNextCheckpointCondition(2);
  const c6 = getNextCheckpointCondition(6);
  assert.equal(c1.weather, 'rain');
  assert.equal(c2.weather, 'storm');
  assert.deepEqual(c6, c1);
});

test('canTrafficChangeLane prevents unfair cuts near player and blocked lane merges', () => {
  const others = [{ laneIdx: 2, z: -65, halfL: 2.2 }];
  assert.equal(canTrafficChangeLane(-12, 2, others, 0), false); // too close to player
  assert.equal(canTrafficChangeLane(-60, 2, others, 0), false); // blocked by car in target lane
  assert.equal(canTrafficChangeLane(-60, 3, others, 0), true); // safe open lane
  assert.equal(canTrafficChangeLane(-60, 4, others, 0), false); // out of bounds
});

test('stepAirbornePhysics arcs upward then detects landing with negative impactVel', () => {
  const mid = stepAirbornePhysics(0, 9.0, 0.2);
  assert.ok(mid.height > 0 && !mid.landed);
  const down = stepAirbornePhysics(0.15, -6.0, 0.1);
  assert.equal(down.height, 0);
  assert.equal(down.landed, true);
  assert.ok(down.impactVel < -6.0);
});

import {
  MAX_LEADERBOARD_ENTRIES,
  computeRunCredits,
  getUpgradeCost,
  getUpgradePhysics,
  insertLeaderboardEntry,
  pickMission,
  sampleGhostAtTime,
  shouldSaveGhost,
} from './progression';

test('getUpgradePhysics gives each upgrade distinct physical feel', () => {
  const base = getUpgradePhysics({ grip: 0, brake: 0, turbo: 0, handling: 0 });
  const gripMax = getUpgradePhysics({ grip: 4, brake: 0, turbo: 0, handling: 0 });
  const brakeMax = getUpgradePhysics({ grip: 0, brake: 4, turbo: 0, handling: 0 });
  const turboMax = getUpgradePhysics({ grip: 0, brake: 0, turbo: 4, handling: 0 });
  const handleMax = getUpgradePhysics({ grip: 0, brake: 0, turbo: 0, handling: 4 });

  assert.ok(gripMax.gripBonus > base.gripBonus && gripMax.slipMultiplier < base.slipMultiplier);
  assert.ok(brakeMax.brakeRateMult > base.brakeRateMult && brakeMax.brakeDiveMult > base.brakeDiveMult);
  assert.ok(turboMax.accelRateMult > base.accelRateMult && turboMax.boostSpeedBonus > base.boostSpeedBonus);
  assert.ok(handleMax.steerRateMult > base.steerRateMult && handleMax.bodyRollMult < base.bodyRollMult);
});

test('getUpgradeCost returns tiered costs and null at max level', () => {
  const c0 = getUpgradeCost('grip', 0);
  const c3 = getUpgradeCost('grip', 3);
  assert.ok(c0 !== null && c3 !== null && c3 > c0);
  assert.equal(getUpgradeCost('grip', 4), null);
});

test('computeRunCredits rewards score, misses, missions, and checkpoints', () => {
  const base = computeRunCredits(500, 0, 0, 0);
  const big = computeRunCredits(2500, 4, 2, 2);
  assert.ok(base >= 25);
  assert.ok(big > base * 4);
});

test('sampleGhostAtTime interpolates smoothly and clamps boundaries', () => {
  const samples = [
    { t: 0, x: 0, distKm: 0, airH: 0, yaw: 0 },
    { t: 1, x: 2, distKm: 0.1, airH: 1, yaw: 0.2 },
    { t: 2, x: -2, distKm: 0.22, airH: 0, yaw: -0.1 },
  ];
  const mid = sampleGhostAtTime(samples, 0.5);
  assert.ok(mid !== null);
  assert.equal(mid.x, 1);
  assert.ok(Math.abs(mid.distKm - 0.05) < 0.001);
  assert.equal(sampleGhostAtTime(samples, -1)?.t, 0);
  assert.equal(sampleGhostAtTime(samples, 99)?.t, 2);
  assert.equal(sampleGhostAtTime([], 0.5), null);
});

test('shouldSaveGhost and insertLeaderboardEntry rank and cap records properly', () => {
  assert.equal(shouldSaveGhost(null, 500, 4), false); // too few samples
  assert.equal(shouldSaveGhost(null, 500, 20), true);
  assert.equal(shouldSaveGhost({ score: 800, distanceKm: 0.5, finish: 'rosso', samples: [] }, 700, 20), false);
  assert.equal(shouldSaveGhost({ score: 800, distanceKm: 0.5, finish: 'rosso', samples: [] }, 1200, 20), true);

  let board = [] as ReturnType<typeof insertLeaderboardEntry>;
  for (let i = 1; i <= 10; i++) {
    board = insertLeaderboardEntry(board, {
      id: `r${i}`,
      score: i * 100,
      distanceKm: i * 0.1,
      topSpeedKmh: 200,
      nearMisses: i,
      finish: 'rosso',
      dateLabel: '12/31',
    });
  }
  assert.equal(board.length, MAX_LEADERBOARD_ENTRIES);
  assert.equal(board[0].score, 1000);
  assert.equal(pickMission(0).id !== pickMission(1).id, true);
});

import {
  FIXED_STEP_DT,
  advanceFrameAccumulator,
  createFramePacerState,
  projectToMinimap,
  stepAdaptiveQuality,
} from './framePacing';

test('advanceFrameAccumulator executes deterministic fixed 60Hz substeps and caps lag spikes', () => {
  const pacer = createFramePacerState();
  const normal = advanceFrameAccumulator(pacer, 1 / 60);
  assert.equal(normal.steps, 1);

  const spike = advanceFrameAccumulator(pacer, 0.5);
  assert.equal(spike.clampedDt, 0.05);
  assert.ok(spike.steps <= 3);
});

test('stepAdaptiveQuality lowers resolution on sustained slow frames and restores smoothly when fast', () => {
  const pacer = createFramePacerState();
  pacer.emaMs = 28; // ~35 FPS lag
  const down = stepAdaptiveQuality(pacer, 1.3, 2.0, false);
  assert.equal(down.changed, true);
  assert.ok(down.pixelRatio < 2.0);

  pacer.cooldown = 0;
  pacer.emaMs = 10; // fast headroom
  const up = stepAdaptiveQuality(pacer, 1.3, 2.0, false);
  assert.equal(up.changed, true);
  assert.ok(up.pixelRatio > down.pixelRatio);
});

test('projectToMinimap maps highway lane positions and culls distant vehicles', () => {
  const center = projectToMinimap(0, -100);
  assert.equal(center.visible, true);
  assert.ok(Math.abs(center.u - 0.5) < 0.01);
  assert.ok(center.v > 0 && center.v < 0.5);

  const behindFar = projectToMinimap(0, 40);
  assert.equal(behindFar.visible, false);
  const aheadFar = projectToMinimap(0, -240);
  assert.equal(aheadFar.visible, false);
});

import {
  DAILY_STREAK_REWARDS,
  DAILY_SWEEP_BONUS,
  applyChallengeDelta,
  canClaimDailyReward,
  claimChallengeState,
  claimDailyRewardState,
  claimDailySweepState,
  countClaimableRewards,
  createInitialDailyState,
  ensureDailyState,
  generateRotatingChallenges,
  getDayDiff,
  rotateChallengesState,
} from './dailySystem';

test('daily login streak continues across consecutive days, resets on miss, and wraps after Day 7', () => {
  const s0 = createInitialDailyState('2026-12-01');
  assert.equal(canClaimDailyReward(s0, '2026-12-01'), true);

  // Claim Day 1
  const c1 = claimDailyRewardState(s0, '2026-12-01');
  assert.equal(c1.creditsAwarded, DAILY_STREAK_REWARDS[0]);
  assert.equal(c1.next.streakDay, 2);
  assert.equal(canClaimDailyReward(c1.next, '2026-12-01'), false);

  // Double-claim same day awards 0
  const dup = claimDailyRewardState(c1.next, '2026-12-01');
  assert.equal(dup.creditsAwarded, 0);

  // Consecutive next day advances to Day 2
  assert.equal(getDayDiff('2026-12-01', '2026-12-02'), 1);
  const syncedNext = ensureDailyState(c1.next, '2026-12-02');
  assert.equal(syncedNext.streakDay, 2);
  const c2 = claimDailyRewardState(syncedNext, '2026-12-02');
  assert.equal(c2.creditsAwarded, DAILY_STREAK_REWARDS[1]);
  assert.equal(c2.next.streakDay, 3);

  // Missed day resets streak back to Day 1
  const missed = ensureDailyState(c2.next, '2026-12-05');
  assert.equal(missed.streakDay, 1);

  // Claiming Day 7 awards jackpot and wraps next slot to Day 1
  const day7Ready = { ...missed, streakDay: 7, lastClaimDay: '2026-12-04' };
  const c7 = claimDailyRewardState(day7Ready, '2026-12-05');
  assert.equal(c7.creditsAwarded, DAILY_STREAK_REWARDS[6]);
  assert.equal(c7.next.streakDay, 1);
});

test('generateRotatingChallenges and rotateChallengesState produce distinct deterministic sets', () => {
  const a1 = generateRotatingChallenges('2026-12-10', 0);
  const a2 = generateRotatingChallenges('2026-12-10', 0);
  assert.equal(a1.length, 3);
  assert.deepEqual(a1.map((c) => c.id), a2.map((c) => c.id));
  assert.equal(new Set(a1.map((c) => c.metric)).size, 3);

  const state = createInitialDailyState('2026-12-10');
  const rotated = rotateChallengesState(state, '2026-12-10');
  assert.equal(rotated.rotationOffset, 1);
  assert.equal(rotated.sweepClaimed, false);
  assert.notEqual(
    rotated.challenges.map((c) => c.id).join(','),
    state.challenges.map((c) => c.id).join(',')
  );
});

test('applyChallengeDelta updates additive and peak metrics and notifies newly completed challenges', () => {
  const challenges = [
    {
      id: 'm1',
      title: 'Misses',
      desc: 'Test',
      metric: 'near_misses' as const,
      target: 5,
      progress: 3,
      rewardCredits: 200,
      claimed: false,
    },
    {
      id: 'm2',
      title: 'Speed',
      desc: 'Test',
      metric: 'top_speed_kmh' as const,
      target: 250,
      progress: 210,
      rewardCredits: 300,
      claimed: false,
    },
  ];
  const r1 = applyChallengeDelta(challenges, { near_misses: 2, top_speed_kmh: 195 });
  assert.equal(r1.next[0].progress, 5);
  assert.equal(r1.newlyCompleted.length, 1);
  assert.equal(r1.newlyCompleted[0].id, 'm1');
  assert.equal(r1.next[1].progress, 210); // peak does not regress

  const r2 = applyChallengeDelta(r1.next, { top_speed_kmh: 265 });
  assert.equal(r2.next[1].progress, 265);
  assert.equal(r2.newlyCompleted.length, 1);
  assert.equal(r2.newlyCompleted[0].id, 'm2');
});

test('claimChallengeState, sweep bonus, and countClaimableRewards work accurately', () => {
  let state = createInitialDailyState('2026-12-15');
  state = {
    ...state,
    challenges: state.challenges.map((c) => ({ ...c, progress: c.target })),
  };
  // 1 daily login + 3 ready challenges
  assert.equal(countClaimableRewards(state, '2026-12-15'), 4);

  // Sweep locked until all 3 challenges are claimed
  assert.equal(claimDailySweepState(state).creditsAwarded, 0);

  for (const ch of state.challenges) {
    const res = claimChallengeState(state, ch.id);
    assert.equal(res.creditsAwarded, ch.rewardCredits);
    state = res.next;
  }

  // Now 1 daily login + 1 sweep bonus
  assert.equal(countClaimableRewards(state, '2026-12-15'), 2);
  const sweep = claimDailySweepState(state);
  assert.equal(sweep.creditsAwarded, DAILY_SWEEP_BONUS);
  assert.equal(claimDailySweepState(sweep.next).creditsAwarded, 0);
  assert.equal(countClaimableRewards(sweep.next, '2026-12-15'), 1);
});

test('ensureDailyState resets challenges on a new calendar day', () => {
  const day1 = createInitialDailyState('2026-12-01');
  const modified = {
    ...day1,
    rotationOffset: 2,
    sweepClaimed: true,
    challenges: day1.challenges.map((c) => ({ ...c, progress: c.target, claimed: true })),
  };
  const day2 = ensureDailyState(modified, '2026-12-02');
  assert.equal(day2.challengeDay, '2026-12-02');
  assert.equal(day2.rotationOffset, 0);
  assert.equal(day2.sweepClaimed, false);
  assert.ok(day2.challenges.every((c) => c.progress === 0 && !c.claimed));
});
