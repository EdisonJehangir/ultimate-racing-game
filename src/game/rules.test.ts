import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LANE_CENTERS,
  PLAYER_MAX_X,
  calculateNearMissBonus,
  clampPlayerX,
  computeGearAndRpm,
  computeScoreStep,
  computeSpawnInterval,
  isColliding,
  isNearMiss,
  pickSpawnLane,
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
  assert.equal(calculateNearMissBonus(1, false), 80);
  assert.equal(calculateNearMissBonus(3, false), 240);
  assert.equal(calculateNearMissBonus(5, true), 700);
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

test('computeScoreStep rewards boost and combo multipliers', () => {
  const base = computeScoreStep(60, 0.1, false, 1);
  const boosted = computeScoreStep(60, 0.1, true, 1);
  const combo = computeScoreStep(60, 0.1, false, 4);
  assert.ok(boosted > base);
  assert.ok(combo > base);
});
