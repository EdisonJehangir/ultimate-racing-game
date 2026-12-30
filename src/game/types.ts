export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type CameraMode = 'chase' | 'wide' | 'hood';

export type TimeOfDay = 'golden' | 'daylight' | 'twilight';

export type CarFinishId = 'rosso' | 'silver' | 'sapphire' | 'copper';

export interface CarFinishPreset {
  id: CarFinishId;
  label: string;
  hex: number;
  swatch: string;
  caliperHex: number;
  metalness: number;
  roughness: number;
}

export interface RunStats {
  score: number;
  bestScore: number;
  distanceKm: number;
  topSpeedKmh: number;
  nearMisses: number;
  maxCombo: number;
  isNewBest: boolean;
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
  kind: 'nearmiss' | 'combo' | 'speed';
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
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
  carFinish: CarFinishId;
  muted: boolean;
  runStats: RunStats | null;
}
