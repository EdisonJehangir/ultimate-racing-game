export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover' | 'photo';

export type CameraMode = 'chase' | 'wide' | 'hood';

export type TimeOfDay = 'golden' | 'daylight' | 'twilight';

export type WeatherType = 'clear' | 'rain' | 'storm';

export type CarFinishId = 'rosso' | 'silver' | 'sapphire' | 'copper' | 'emerald' | 'stealth';

export type RimStyleId = 'twin' | 'gold_mesh' | 'aero' | 'red_lip';

export type NeonColorId = 'none' | 'cyan' | 'amber' | 'crimson' | 'emerald';

export type DecalStyleId = 'clean' | 'stripe' | 'side_apex' | 'carbon_hood';

export type PhotoFilterId = 'natural' | 'noir' | 'sunset' | 'cyber';

export type UpgradeKey = 'grip' | 'brake' | 'turbo' | 'handling';

export type UpgradeLevels = Record<UpgradeKey, number>;

export interface CustomizationConfig {
  finish: CarFinishId;
  rim: RimStyleId;
  neon: NeonColorId;
  decal: DecalStyleId;
}

export interface CarFinishPreset {
  id: CarFinishId;
  label: string;
  hex: number;
  swatch: string;
  caliperHex: number;
  metalness: number;
  roughness: number;
}

export interface RimPreset {
  id: RimStyleId;
  label: string;
  swatch: string;
  spokeHex: number;
  barrelHex: number;
  accentHex?: number;
}

export interface NeonPreset {
  id: NeonColorId;
  label: string;
  hex: number;
  swatch: string;
}

export interface DecalPreset {
  id: DecalStyleId;
  label: string;
  swatch: string;
}

export interface UpgradeSpec {
  key: UpgradeKey;
  label: string;
  desc: string;
  costs: readonly [number, number, number, number];
}

export type MissionType = 'near_miss' | 'clean_dist' | 'drift_score' | 'high_speed_time' | 'risk_combo';

export interface MissionDef {
  id: string;
  title: string;
  objective: string;
  type: MissionType;
  target: number;
  durationSec: number;
  rewardCredits: number;
}

export interface MissionSnapshot {
  id: string;
  title: string;
  objective: string;
  progress: number;
  target: number;
  timeLeft: number;
  durationSec: number;
  rewardCredits: number;
  completedCount: number;
}

export type ChallengeMetric =
  | 'near_misses'
  | 'distance_km'
  | 'score_total'
  | 'drift_points'
  | 'stunts'
  | 'checkpoints'
  | 'top_speed_kmh'
  | 'express_runs';

export interface ChallengeMission {
  id: string;
  title: string;
  desc: string;
  metric: ChallengeMetric;
  target: number;
  progress: number;
  rewardCredits: number;
  claimed: boolean;
}

export interface DailySystemState {
  lastClaimDay: string | null;
  streakDay: number; // 1..7 next claimable day
  totalDailyClaims: number;
  challengeDay: string;
  rotationOffset: number;
  sweepClaimed: boolean;
  challenges: ChallengeMission[];
}

export interface GhostSample {
  t: number;
  x: number;
  distKm: number;
  airH: number;
  yaw: number;
}

export interface GhostRecording {
  score: number;
  distanceKm: number;
  finish: CarFinishId;
  samples: GhostSample[];
}

export interface LeaderboardEntry {
  id: string;
  score: number;
  distanceKm: number;
  topSpeedKmh: number;
  nearMisses: number;
  finish: CarFinishId;
  dateLabel: string;
}

export interface RunStats {
  score: number;
  bestScore: number;
  distanceKm: number;
  topSpeedKmh: number;
  nearMisses: number;
  maxCombo: number;
  creditsEarned: number;
  missionsCompleted: number;
  isNewBest: boolean;
  beatGhost: boolean;
}

export interface TrafficEntityState {
  x: number;
  z: number;
  laneIdx: number;
  halfW: number;
  halfL: number;
  speed: number;
  nearMissed: boolean;
  type: 'sedan' | 'suv' | 'truck';
}

export interface BonusPopupEvent {
  id: number;
  text: string;
  sub?: string;
  kind: 'nearmiss' | 'combo' | 'speed' | 'drift' | 'airtime' | 'shortcut' | 'checkpoint' | 'mission';
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  credits: number;
  speedKmh: number;
  gear: number;
  rpmRatio: number; // 0..1
  nitro: number; // 0..100
  isBoosting: boolean;
  distanceKm: number;
  combo: number;
  comboTimerRatio: number; // 0..1
  nearMisses: number;
  cameraMode: CameraMode;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  checkpoint: number;
  inExpressLane: boolean;
  carFinish: CarFinishId;
  customization: CustomizationConfig;
  upgrades: UpgradeLevels;
  activeMission: MissionSnapshot | null;
  ghostEnabled: boolean;
  hasGhost: boolean;
  ghostDeltaMeters: number | null;
  photoFilter: PhotoFilterId;
  leaderboard: LeaderboardEntry[];
  dailyState: DailySystemState;
  claimableRewardsCount: number;
  muted: boolean;
  runStats: RunStats | null;
}
