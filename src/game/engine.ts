import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EngineAudio } from './audio';
import { buildLandscapeEnvironment, type EnvironmentRig } from './environment';
import {
  BOOST_SPEED,
  CHECKPOINT_INTERVAL_KM,
  COMBO_DURATION,
  CRUISE_SPEED,
  LANE_BASE_SPEEDS,
  LANE_CENTERS,
  MAX_COMBO,
  MAX_SPEED,
  MIN_SPEED,
  SPEED_TO_KMH,
  calculateDriftBonus,
  calculateNearMissBonus,
  canTrafficChangeLane,
  clampPlayerX,
  computeGearAndRpm,
  computeScoreStep,
  computeSpawnInterval,
  expDamp,
  getNextCheckpointCondition,
  getWeatherGripMultiplier,
  isColliding,
  isNearMiss,
  pickSpawnLane,
  stepAirbornePhysics,
  stepSteeringAssist,
  stepSuspensionSpring,
} from './rules';
import {
  FIXED_STEP_DT,
  advanceFrameAccumulator,
  createFramePacerState,
  projectToMinimap,
  stepAdaptiveQuality,
} from './framePacing';
import {
  PHOTO_FILTERS,
  computeRunCredits,
  getUpgradeCost,
  getUpgradePhysics,
  insertLeaderboardEntry,
  pickMission,
  sampleGhostAtTime,
  shouldSaveGhost,
} from './progression';
import {
  loadGhostRecording,
  loadPlayerProfile,
  saveGhostRecording,
  savePlayerProfile,
  type PlayerProfile,
} from './storage';
import {
  createCarbonFiberTexture,
  createContactShadowTexture,
  createHeadlightBeamTexture,
  createHeadlightFlareTexture,
  createNeonUnderglowTexture,
  createSmokePuffTexture,
} from './textures';
import {
  CHALLENGE_REROLL_COST,
  applyChallengeDelta,
  claimChallengeState,
  claimDailyRewardState,
  claimDailySweepState,
  countClaimableRewards,
  ensureDailyState,
  getLocalDayKey,
  rotateChallengesState,
  type ChallengeDelta,
} from './dailySystem';
import type {
  BonusPopupEvent,
  CameraMode,
  CarFinishId,
  CustomizationConfig,
  DailySystemState,
  GamePhase,
  GhostRecording,
  GhostSample,
  HudSnapshot,
  MissionDef,
  MissionSnapshot,
  PhotoFilterId,
  RunStats,
  TimeOfDay,
  UpgradeKey,
  UpgradeLevels,
  WeatherType,
} from './types';
import {
  createExpressCorridor,
  createLaunchRamp,
  createRainSystem,
} from './worldEvents';
import {
  createGhostSportsCar,
  createHeroSportsCar,
  createTrafficSUV,
  createTrafficSedan,
  createTrafficTruck,
  type HeroCarRig,
  type TrafficCarMesh,
} from './vehicles';

interface ActiveTraffic {
  car: TrafficCarMesh;
  laneIdx: number;
  targetLaneIdx: number;
  baseSpeed: number;
  speed: number;
  nearMissed: boolean;
  changeState: 'cruising' | 'signaling' | 'changing';
  signalTimer: number;
  aiCooldown: number;
  isBraking: boolean;
  speedPhase: number;
}

interface ActiveRamp {
  group: THREE.Group;
  laneIdx: number;
  x: number;
  z: number;
  triggered: boolean;
  dispose: () => void;
}

interface ActiveExpress {
  group: THREE.Group;
  laneIdx: number;
  centerX: number;
  innerHalfWidth: number;
  length: number;
  z: number;
  entered: boolean;
  cleared: boolean;
  dispose: () => void;
}

interface PooledParticle {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseScale: number;
  baseOpacity: number;
}

interface SkidMark {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
  baseOpacity: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onBonusPopup: (event: BonusPopupEvent) => void;
  onCrashFlash: () => void;
  onWebglError: (message: string) => void;
}

export interface DirectDomRefs {
  speedVal?: HTMLElement | null;
  scoreVal?: HTMLElement | null;
  nitroBar?: HTMLElement | null;
  rpmBar?: HTMLElement | null;
  comboBar?: HTMLElement | null;
  speedLines?: HTMLElement | null;
  minimapCanvas?: HTMLCanvasElement | null;
}

const BEST_SCORE_KEY = 'apex_drift_realistic_best_v1';
const TRAFFIC_COLORS = [
  0xe2e8f0, // pearl white
  0x475569, // slate gray
  0x1e3a5f, // deep navy
  0x991b1b, // crimson
  0x264653, // dark teal
  0xb45309, // bronze
  0x1f2937, // charcoal
  0x6b7280, // silver gray
];

// Scratch objects to keep the render loop allocation-free
const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ApexDriftEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private domRefs: DirectDomRefs = {};
  private audio = new EngineAudio();

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private env: EnvironmentRig;
  private hero: HeroCarRig;
  private pmremTex: THREE.Texture;
  private shadowTex: THREE.CanvasTexture;
  private smokeTex: THREE.CanvasTexture;
  private carbonTex: THREE.CanvasTexture;
  private flareTex: THREE.CanvasTexture;
  private beamTex: THREE.CanvasTexture;
  private neonTex: THREE.CanvasTexture;
  private ghostCar: { root: THREE.Group; dispose: () => void };
  private isSoftwareGl: boolean;
  private framePacer = createFramePacerState();
  private basePixelRatio = 1;

  private traffic: ActiveTraffic[] = [];
  private activeRamp: ActiveRamp | null = null;
  private activeExpress: ActiveExpress | null = null;
  private rain: ReturnType<typeof createRainSystem>;
  private sparkPool: PooledParticle[] = [];
  private smokePool: PooledParticle[] = [];
  private skidPool: SkidMark[] = [];
  private sparkCursor = 0;
  private smokeCursor = 0;
  private skidCursor = 0;
  private skidEmitTimer = 0;

  private phase: GamePhase = 'title';
  private prevPhaseBeforePhoto: GamePhase = 'paused';
  private photoFilter: PhotoFilterId = 'natural';
  private photoYaw = 0.65;
  private photoPitch = 0.28;
  private photoDist = 7.4;

  private cameraMode: CameraMode = 'chase';
  private snapCamera = true;
  private timeOfDay: TimeOfDay = 'golden';
  private weather: WeatherType = 'clear';
  private checkpoint = 0;
  private nextCheckpointKm = CHECKPOINT_INTERVAL_KM;
  private inExpressLane = false;
  private carFinish: CarFinishId = 'rosso';

  // Persistent progression, customization, missions & ghost replay
  private profile: PlayerProfile;
  private upgrades: UpgradeLevels;
  private customization: CustomizationConfig;
  private dailyState: DailySystemState;
  private ghostEnabled = true;
  private savedGhost: GhostRecording | null = null;
  private currentGhostSamples: GhostSample[] = [];
  private ghostRecordTimer = 0;
  private runTimeSec = 0;
  private ghostDeltaMeters: number | null = null;

  private missionIndex = 0;
  private currentMissionDef: MissionDef | null = null;
  private missionProgress = 0;
  private missionTimeLeft = 0;
  private missionStartDist = 0;
  private missionsCompletedRun = 0;

  private speed = 32;
  private playerX = 1.75;
  private airHeight = 0;
  private airVelY = 0;
  private airTime = 0;
  private rampTimer = 7.5;
  private expressTimer = 15.0;
  private currentSteer = 0;
  private slipAngle = 0;
  private driftDuration = 0;
  private driftCooldown = 0;
  private suspY = 0;
  private suspVelY = 0;
  private pitchVel = 0;
  private roadJointTimer = 1.8;
  private wasOnCurb = false;
  private landingCooldown = 0;
  private backfireTimer = 0;
  private backfireCooldown = 0;
  private wasBoosting = false;
  private wasBraking = false;
  private lastFrameGear = 1;
  private score = 0;
  private bestScore = 0;
  private distanceKm = 0;
  private topSpeedKmh = 0;
  private nitro = 100;
  private isBoosting = false;
  private combo = 1;
  private comboTimer = 0;
  private nearMisses = 0;
  private spawnTimer = 0.85;
  private hitstopTimer = 0;
  private gameoverDelay = -1;
  private trauma = 0;
  private elapsedTime = 0;
  private lastTime = 0;
  private hudSyncTimer = 0;
  private bonusSeq = 0;
  private runStats: RunStats | null = null;
  private contextLost = false;

  private frameId = 0;
  private disposed = false;

  private keys = {
    left: false,
    right: false,
    up: false,
    down: false,
    boost: false,
  };

  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, callbacks: EngineCallbacks, autostart = false) {
    this.container = container;
    this.callbacks = callbacks;

    let legacyBest = 0;
    try {
      const saved = parseInt(localStorage.getItem(BEST_SCORE_KEY) || '0', 10);
      if (Number.isFinite(saved) && saved > 0) legacyBest = saved;
    } catch {
      // Ignore storage failures
    }
    this.profile = loadPlayerProfile(legacyBest);
    this.bestScore = this.profile.bestScore;
    this.upgrades = { ...this.profile.upgrades };
    this.customization = { ...this.profile.customization };
    this.dailyState = ensureDailyState(this.profile.daily, getLocalDayKey());
    this.profile.daily = this.dailyState;
    this.carFinish = this.customization.finish;
    this.ghostEnabled = this.profile.ghostEnabled;
    this.savedGhost = loadGhostRecording();
    this.missionIndex = this.profile.missionsCompletedTotal;

    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.15, 420);
    this.camera.position.set(4.8, 2.7, 7.6);

    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.callbacks.onWebglError('WebGL is unavailable on this device.');
      throw new Error('WebGL unavailable');
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.basePixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.basePixelRatio);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.appendChild(this.renderer.domElement);

    // Zero-dependency studio reflections for metallic clearcoat paint, chrome, and glass
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmremTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.pmremTex;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.shadowTex = createContactShadowTexture();
    this.smokeTex = createSmokePuffTexture();
    this.carbonTex = createCarbonFiberTexture(maxAniso);
    this.flareTex = createHeadlightFlareTexture();
    this.beamTex = createHeadlightBeamTexture();
    this.neonTex = createNeonUnderglowTexture();

    this.env = buildLandscapeEnvironment(this.scene, maxAniso, this.isSoftwareGl);
    this.hero = createHeroSportsCar(
      this.carFinish,
      this.shadowTex,
      this.carbonTex,
      this.flareTex,
      this.beamTex,
      this.neonTex
    );
    this.hero.applyCustomization(this.customization);
    this.hero.root.position.set(this.playerX, 0, 0);
    this.scene.add(this.hero.root);
    this.syncAtmosphereFlares();

    this.ghostCar = createGhostSportsCar();
    this.scene.add(this.ghostCar.root);

    this.rain = createRainSystem(220);
    this.scene.add(this.rain.lines);

    this.initParticlePools();

    // Seed gentle distant traffic so the title showcase highway feels alive immediately
    this.seedAmbientTraffic();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.syncBodyState();

    if (autostart) {
      this.startGame();
    } else {
      this.emitHud();
    }

    this.lastTime = performance.now();
    this.scheduleNextFrame(true);
  }

  public setDirectDomRefs(refs: DirectDomRefs): void {
    this.domRefs = refs;
  }

  private initParticlePools(): void {
    const sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.42);
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(sparkGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparkPool.push({
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.3,
        baseScale: 1,
        baseOpacity: 1,
      });
    }

    const smokeGeo = new THREE.PlaneGeometry(0.7, 0.7);
    for (let i = 0; i < 36; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.smokeTex,
        color: 0xddd8ce,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(smokeGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.smokePool.push({
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        baseScale: 1,
        baseOpacity: 0.36,
      });
    }

    // Persistent scrolling skid-mark quads laid beneath rear tires
    const skidGeo = new THREE.PlaneGeometry(0.28, 1.55);
    skidGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 72; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x111318,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const mesh = new THREE.Mesh(skidGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 1;
      this.scene.add(mesh);
      this.skidPool.push({
        mesh,
        active: false,
        life: 0,
        maxLife: 2.2,
        baseOpacity: 0.45,
      });
    }
  }

  private clearSkidMarks(): void {
    for (const s of this.skidPool) {
      s.active = false;
      s.mesh.visible = false;
    }
  }

  private spawnSkidMark(x: number, z: number, yaw: number, isDirt: boolean, intensity: number): void {
    const s = this.skidPool[this.skidCursor];
    this.skidCursor = (this.skidCursor + 1) % this.skidPool.length;
    s.active = true;
    s.mesh.visible = true;
    s.mesh.position.set(x, 0.022, z);
    s.mesh.rotation.y = yaw;
    const mat = s.mesh.material as THREE.MeshBasicMaterial;
    mat.color.setHex(isDirt ? 0x5c4a35 : 0x0e1015);
    s.baseOpacity = isDirt ? Math.min(0.46, 0.24 + intensity * 0.24) : Math.min(0.56, 0.22 + intensity * 0.34);
    mat.opacity = s.baseOpacity;
    s.maxLife = isDirt ? 1.8 : 2.3;
    s.life = s.maxLife;
  }

  private syncAtmosphereFlares(): void {
    const isHood = this.cameraMode === 'hood';
    const isWet = this.weather !== 'clear';
    const flareOpacity =
      this.timeOfDay === 'twilight' || this.weather === 'storm'
        ? 0.9
        : this.timeOfDay === 'golden' || isWet
        ? 0.56
        : 0.24;
    const beamOpacity =
      this.timeOfDay === 'twilight' || this.weather === 'storm'
        ? 0.48
        : this.timeOfDay === 'golden' || isWet
        ? 0.26
        : 0.06;

    if (this.hero.headlightFlareMat) {
      this.hero.headlightFlareMat.opacity = flareOpacity;
    }
    if (this.hero.headlightBeamMat) {
      this.hero.headlightBeamMat.opacity = beamOpacity;
    }
    this.hero.headlightFlares.forEach((m) => { m.visible = !isHood; });
    this.hero.headlightBeams.forEach((m) => { m.visible = !isHood; });
  }

  private clearWorldEvents(): void {
    if (this.activeRamp) {
      this.scene.remove(this.activeRamp.group);
      this.activeRamp.dispose();
      this.activeRamp = null;
    }
    if (this.activeExpress) {
      this.scene.remove(this.activeExpress.group);
      this.activeExpress.dispose();
      this.activeExpress = null;
    }
    this.inExpressLane = false;
  }

  private spawnRamp(laneIdx?: number, spawnZ = -205): void {
    if (this.activeRamp) return;
    const chosenLane = laneIdx ?? (1 + Math.floor(Math.random() * 2));
    const ramp = createLaunchRamp();
    const x = LANE_CENTERS[chosenLane];
    ramp.group.position.set(x, 0, spawnZ);
    this.scene.add(ramp.group);
    this.activeRamp = {
      group: ramp.group,
      laneIdx: chosenLane,
      x,
      z: spawnZ,
      triggered: false,
      dispose: ramp.dispose,
    };
  }

  private spawnExpressCorridor(sideLane?: number, spawnZ = -225): void {
    if (this.activeExpress) return;
    const laneIdx = sideLane ?? (Math.random() < 0.5 ? 0 : 3);
    const centerX = LANE_CENTERS[laneIdx];
    const corridor = createExpressCorridor(68);
    corridor.group.position.set(centerX, 0, spawnZ);
    this.scene.add(corridor.group);
    this.activeExpress = {
      group: corridor.group,
      laneIdx,
      centerX,
      innerHalfWidth: corridor.innerHalfWidth,
      length: corridor.length,
      z: spawnZ,
      entered: false,
      cleared: false,
      dispose: corridor.dispose,
    };
    // Clear any existing traffic trapped inside the express corridor spawn band
    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const t = this.traffic[i];
      if (t.laneIdx === laneIdx && t.car.root.position.z < spawnZ + corridor.length * 0.7 && t.car.root.position.z > spawnZ - corridor.length * 0.7) {
        this.scene.remove(t.car.root);
        this.traffic.splice(i, 1);
      }
    }
  }

  private triggerBackfire(): void {
    this.backfireTimer = 0.16 + Math.random() * 0.08;
    this.backfireCooldown = 0.42;
    this.audio.playBackfire();
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? 0.42 : -0.42;
      this.spawnSpark(this.playerX + side, 0.3, 2.52, i < 2 ? 0xfb923c : 0xfef08a, false);
    }
  }

  private spawnSpark(x: number, y: number, z: number, colorHex: number, burst = false): void {
    const p = this.sparkPool[this.sparkCursor];
    this.sparkCursor = (this.sparkCursor + 1) % this.sparkPool.length;
    p.active = true;
    p.mesh.visible = true;
    p.mesh.position.set(x, y, z);
    (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
    p.baseOpacity = 1;
    p.vx = (Math.random() - 0.5) * (burst ? 11 : 2.8);
    p.vy = burst ? 2.5 + Math.random() * 5.2 : 0.4 + Math.random() * 1.4;
    p.vz = burst ? (Math.random() - 0.5) * 10 : this.speed * 0.25 + 10 + Math.random() * 8;
    p.maxLife = burst ? 0.42 + Math.random() * 0.3 : 0.2 + Math.random() * 0.16;
    p.life = p.maxLife;
    p.baseScale = burst ? 1.4 : 0.95;
  }

  private spawnSmoke(x: number, y: number, z: number, mode: 'smoke' | 'dirt' | 'spray' = 'smoke'): void {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokePool.length;
    p.active = true;
    p.mesh.visible = true;
    p.mesh.position.set(x, y, z);
    const mat = p.mesh.material as THREE.MeshBasicMaterial;
    if (mode === 'dirt') {
      mat.color.setHex(0xb59b75);
      p.baseOpacity = 0.48;
    } else if (mode === 'spray') {
      mat.color.setHex(0xcbe4f5);
      p.baseOpacity = 0.34;
    } else {
      mat.color.setHex(0xdcd8d0);
      p.baseOpacity = 0.36;
    }
    mat.opacity = p.baseOpacity;
    p.vx = (Math.random() - 0.5) * (mode === 'dirt' ? 2.1 : 1.4) - this.currentSteer * 1.6;
    p.vy = (mode === 'dirt' ? 0.72 : mode === 'spray' ? 0.55 : 0.45) + Math.random() * 0.65;
    p.vz = this.speed * 0.18 + 3;
    p.maxLife = (mode === 'dirt' ? 0.58 : 0.44) + Math.random() * 0.24;
    p.life = p.maxLife;
    p.baseScale = (mode === 'dirt' ? 1.05 : mode === 'spray' ? 0.92 : 0.78) + Math.random() * 0.4;
  }

  private seedAmbientTraffic(): void {
    const specs: { lane: number; z: number; type: 'sedan' | 'suv' | 'truck'; color: number }[] = [
      { lane: 0, z: -55, type: 'truck', color: 0x1e3a5f },
      { lane: 1, z: -98, type: 'suv', color: 0xe2e8f0 },
      { lane: 3, z: -74, type: 'sedan', color: 0x475569 },
    ];
    for (const s of specs) {
      const car =
        s.type === 'truck'
          ? createTrafficTruck(s.color, this.shadowTex)
          : s.type === 'suv'
          ? createTrafficSUV(s.color, this.shadowTex)
          : createTrafficSedan(s.color, this.shadowTex);
      car.root.position.set(LANE_CENTERS[s.lane], 0, s.z);
      this.scene.add(car.root);
      this.traffic.push({
        car,
        laneIdx: s.lane,
        targetLaneIdx: s.lane,
        baseSpeed: LANE_BASE_SPEEDS[s.lane],
        speed: LANE_BASE_SPEEDS[s.lane],
        nearMissed: false,
        changeState: 'cruising',
        signalTimer: 0,
        aiCooldown: 2 + Math.random() * 4,
        isBraking: false,
        speedPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  private clearTraffic(): void {
    for (const t of this.traffic) {
      this.scene.remove(t.car.root);
    }
    this.traffic.length = 0;
  }

  private spawnTrafficVehicle(): void {
    const spawnZ = -215;
    const laneIdx = pickSpawnLane(
      this.traffic.map((t) => ({ laneIdx: t.laneIdx, z: t.car.root.position.z })),
      spawnZ,
      Math.random()
    );
    if (laneIdx === null) return;

    // Do not spawn slow traffic inside an active express shortcut corridor
    if (
      this.activeExpress &&
      laneIdx === this.activeExpress.laneIdx &&
      spawnZ < this.activeExpress.z + this.activeExpress.length * 0.65 &&
      spawnZ > this.activeExpress.z - this.activeExpress.length * 0.65
    ) {
      return;
    }

    const color = TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)];
    const roll = Math.random();
    const car =
      roll < 0.52
        ? createTrafficSedan(color, this.shadowTex)
        : roll < 0.82
        ? createTrafficSUV(color, this.shadowTex)
        : createTrafficTruck(color, this.shadowTex);

    car.root.position.set(LANE_CENTERS[laneIdx], 0, spawnZ);
    this.scene.add(car.root);

    const truckOffset = car.type === 'truck' ? -5 : 0;
    const speedVar = Math.random() * 9 - 4.5;
    const baseSpeed = Math.max(16, LANE_BASE_SPEEDS[laneIdx] + truckOffset + speedVar);
    this.traffic.push({
      car,
      laneIdx,
      targetLaneIdx: laneIdx,
      baseSpeed,
      speed: baseSpeed,
      nearMissed: false,
      changeState: 'cruising',
      signalTimer: 0,
      aiCooldown: 1.5 + Math.random() * 4.0,
      isBraking: false,
      speedPhase: Math.random() * Math.PI * 2,
    });
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleClearInputs);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    } else {
      window.addEventListener('resize', this.handleResize);
    }
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onWebglError('WebGL rendering context was lost.');
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
  };

  private handleResize = (): void => {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private handleClearInputs = (): void => {
    this.keys.left = false;
    this.keys.right = false;
    this.keys.up = false;
    this.keys.down = false;
    this.keys.boost = false;
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.handleClearInputs();
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();

    if (this.phase === 'title' && (k === 'enter' || k === ' ')) {
      e.preventDefault();
      this.startGame();
      return;
    }

    if ((k === 'p' || k === 'escape') && !e.repeat) {
      if (this.phase === 'playing') {
        e.preventDefault();
        this.pauseGame();
        return;
      }
      if (this.phase === 'paused') {
        e.preventDefault();
        this.resumeGame();
        return;
      }
    }

    if (
      k === 'r' &&
      !e.repeat &&
      (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'gameover' || this.gameoverDelay >= 0)
    ) {
      e.preventDefault();
      this.startGame();
      return;
    }

    if ((k === 'enter' || k === ' ') && !e.repeat && (this.phase === 'gameover' || this.gameoverDelay >= 0)) {
      e.preventDefault();
      this.startGame();
      return;
    }

    if (k === 'c' && !e.repeat && this.phase !== 'photo') {
      this.cycleCameraMode();
      return;
    }

    if (k === 'v' && !e.repeat && (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'title' || this.phase === 'photo')) {
      if (this.phase === 'photo') this.exitPhotoMode();
      else this.enterPhotoMode();
      return;
    }

    if (k === 'm' && !e.repeat) {
      this.toggleMute();
      return;
    }

    if (k === 'arrowleft' || k === 'a') this.keys.left = true;
    if (k === 'arrowright' || k === 'd') this.keys.right = true;
    if (k === 'arrowup' || k === 'w') this.keys.up = true;
    if (k === 'arrowdown' || k === 's') this.keys.down = true;
    if (k === ' ' || k === 'shift') {
      this.keys.boost = true;
      e.preventDefault();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') this.keys.left = false;
    if (k === 'arrowright' || k === 'd') this.keys.right = false;
    if (k === 'arrowup' || k === 'w') this.keys.up = false;
    if (k === 'arrowdown' || k === 's') this.keys.down = false;
    if (k === ' ' || k === 'shift') this.keys.boost = false;
  };

  public setTouchInput(key: keyof typeof this.keys, active: boolean): void {
    this.audio.unlock();
    this.keys[key] = active;
  }

  public startGame(): void {
    this.audio.unlock();
    this.handleClearInputs();
    this.clearTraffic();
    this.clearSkidMarks();
    this.clearWorldEvents();

    this.phase = 'playing';
    this.speed = 42;
    this.playerX = 1.75;
    this.airHeight = 0;
    this.airVelY = 0;
    this.airTime = 0;
    this.rampTimer = 14.0;
    this.expressTimer = 19.0;
    this.checkpoint = 0;
    this.nextCheckpointKm = CHECKPOINT_INTERVAL_KM;
    this.inExpressLane = false;
    this.currentSteer = 0;
    this.slipAngle = 0;
    this.driftDuration = 0;
    this.driftCooldown = 0;
    this.suspY = 0;
    this.suspVelY = 0;
    this.pitchVel = 0;
    this.roadJointTimer = 2.0;
    this.wasOnCurb = false;
    this.landingCooldown = 0;
    this.backfireTimer = 0;
    this.backfireCooldown = 0;
    this.wasBoosting = false;
    this.wasBraking = false;
    this.lastFrameGear = 1;
    this.skidEmitTimer = 0;
    this.score = 0;
    this.distanceKm = 0;
    this.topSpeedKmh = 0;
    this.nitro = 100;
    this.isBoosting = false;
    this.combo = 1;
    this.comboTimer = 0;
    this.nearMisses = 0;
    this.spawnTimer = 0.7;
    this.hitstopTimer = 0;
    this.gameoverDelay = -1;
    this.trauma = 0;
    this.snapCamera = true;
    this.runStats = null;
    this.runTimeSec = 0;
    this.currentGhostSamples = [];
    this.ghostRecordTimer = 0;
    this.ghostDeltaMeters = null;
    this.ghostCar.root.visible = false;
    this.missionsCompletedRun = 0;
    this.startNextMission();

    this.env.applyAtmosphere(this.timeOfDay);
    this.env.applyWeather(this.weather, this.timeOfDay);
    this.syncAtmosphereFlares();

    this.hero.root.position.set(this.playerX, 0, 0);
    this.hero.bodyTiltGroup.position.set(0, 0, 0);
    this.hero.bodyTiltGroup.rotation.set(0, 0, 0);
    this.hero.root.rotation.set(0, 0, 0);

    // Seed clean far-ahead traffic + first visible risk-reward launch ramp & express lane!
    const starter = createTrafficSedan(0x475569, this.shadowTex);
    starter.root.position.set(LANE_CENTERS[0], 0, -90);
    this.scene.add(starter.root);
    this.traffic.push({
      car: starter,
      laneIdx: 0,
      targetLaneIdx: 0,
      baseSpeed: 28,
      speed: 28,
      nearMissed: false,
      changeState: 'cruising',
      signalTimer: 0,
      aiCooldown: 2.2,
      isBraking: false,
      speedPhase: 0.4,
    });

    const starter2 = createTrafficSUV(0x1e3a5f, this.shadowTex);
    starter2.root.position.set(LANE_CENTERS[2], 0, -142);
    this.scene.add(starter2.root);
    this.traffic.push({
      car: starter2,
      laneIdx: 2,
      targetLaneIdx: 2,
      baseSpeed: 36,
      speed: 36,
      nearMissed: false,
      changeState: 'cruising',
      signalTimer: 0,
      aiCooldown: 1.8,
      isBraking: false,
      speedPhase: 1.7,
    });

    // Spawn an exciting launch ramp in center-left lane right down the highway
    this.spawnRamp(1, -118);
    // Spawn an express shortcut chute on right lane further ahead
    this.spawnExpressCorridor(3, -210);

    // Blur any focused button so Space/Enter never re-clicks it
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    this.syncBodyState();
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.handleClearInputs();
    this.audio.update(false, 0, 1, 0, false);
    this.syncBodyState();
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.phase = 'playing';
    this.lastTime = performance.now();
    this.syncBodyState();
    this.emitHud();
  }

  public goToTitle(): void {
    this.handleClearInputs();
    this.clearTraffic();
    this.clearWorldEvents();
    this.seedAmbientTraffic();
    this.phase = 'title';
    this.speed = 32;
    this.playerX = 1.75;
    this.airHeight = 0;
    this.airVelY = 0;
    this.slipAngle = 0;
    this.suspY = 0;
    this.suspVelY = 0;
    this.hero.root.position.set(this.playerX, 0, 0);
    this.hero.bodyTiltGroup.position.set(0, 0, 0);
    this.hero.bodyTiltGroup.rotation.set(0, 0, 0);
    this.hero.root.rotation.set(0, 0, 0);
    this.audio.update(false, 0, 1, 0, false, 0, 'asphalt', false, this.weather);
    this.syncBodyState();
    this.emitHud();
  }

  public setCarFinish(finishId: CarFinishId): void {
    this.setCustomization({ finish: finishId });
  }

  public setCustomization(patch: Partial<CustomizationConfig>): void {
    this.customization = { ...this.customization, ...patch };
    this.carFinish = this.customization.finish;
    this.hero.applyCustomization(this.customization);
    this.profile.customization = { ...this.customization };
    savePlayerProfile(this.profile);
    this.emitHud();
  }

  public buyUpgrade(key: UpgradeKey): boolean {
    const lvl = this.upgrades[key];
    const cost = getUpgradeCost(key, lvl);
    if (cost === null || this.profile.credits < cost) return false;
    this.profile.credits -= cost;
    this.upgrades = { ...this.upgrades, [key]: lvl + 1 };
    this.profile.upgrades = { ...this.upgrades };
    savePlayerProfile(this.profile);
    this.audio.playCheckpoint();
    this.emitHud();
    return true;
  }

  public syncDailyDay(): void {
    const next = ensureDailyState(this.dailyState, getLocalDayKey());
    if (next.challengeDay !== this.dailyState.challengeDay || next.streakDay !== this.dailyState.streakDay) {
      this.dailyState = next;
      this.profile.daily = this.dailyState;
      savePlayerProfile(this.profile);
      this.emitHud();
    }
  }

  private recordChallengeProgress(delta: ChallengeDelta, persist = true): void {
    const todayKey = getLocalDayKey();
    const synced = ensureDailyState(this.dailyState, todayKey);
    const { next, newlyCompleted } = applyChallengeDelta(synced.challenges, delta);
    this.dailyState = { ...synced, challenges: next };
    this.profile.daily = this.dailyState;
    if (persist || newlyCompleted.length > 0) {
      savePlayerProfile(this.profile);
    }
    for (const ch of newlyCompleted) {
      this.callbacks.onBonusPopup({
        id: ++this.bonusSeq,
        text: 'CHALLENGE READY',
        sub: `${ch.title} · +${ch.rewardCredits} CR`,
        kind: 'mission',
      });
    }
  }

  public claimDailyLoginReward(): number {
    this.audio.unlock();
    const todayKey = getLocalDayKey();
    const synced = ensureDailyState(this.dailyState, todayKey);
    const { next, creditsAwarded } = claimDailyRewardState(synced, todayKey);
    if (creditsAwarded <= 0) return 0;
    this.dailyState = next;
    this.profile.daily = this.dailyState;
    this.profile.credits += creditsAwarded;
    savePlayerProfile(this.profile);
    this.audio.playCheckpoint();
    this.emitHud();
    return creditsAwarded;
  }

  public claimChallenge(challengeId: string): number {
    this.audio.unlock();
    const { next, creditsAwarded } = claimChallengeState(this.dailyState, challengeId);
    if (creditsAwarded <= 0) return 0;
    this.dailyState = next;
    this.profile.daily = this.dailyState;
    this.profile.credits += creditsAwarded;
    savePlayerProfile(this.profile);
    this.audio.playCheckpoint();
    this.emitHud();
    return creditsAwarded;
  }

  public claimDailySweepBonus(): number {
    this.audio.unlock();
    const { next, creditsAwarded } = claimDailySweepState(this.dailyState);
    if (creditsAwarded <= 0) return 0;
    this.dailyState = next;
    this.profile.daily = this.dailyState;
    this.profile.credits += creditsAwarded;
    savePlayerProfile(this.profile);
    this.audio.playCheckpoint();
    this.emitHud();
    return creditsAwarded;
  }

  public rotateChallenges(): boolean {
    this.audio.unlock();
    const todayKey = getLocalDayKey();
    const synced = ensureDailyState(this.dailyState, todayKey);
    const allClaimed =
      synced.challenges.length === 3 && synced.challenges.every((c) => c.claimed);
    const cost = allClaimed && synced.sweepClaimed ? 0 : CHALLENGE_REROLL_COST;
    if (this.profile.credits < cost) return false;
    this.profile.credits -= cost;
    this.dailyState = rotateChallengesState(synced, todayKey);
    this.profile.daily = this.dailyState;
    savePlayerProfile(this.profile);
    this.audio.playCheckpoint();
    this.emitHud();
    return true;
  }

  public setGhostEnabled(enabled: boolean): void {
    this.ghostEnabled = enabled;
    this.profile.ghostEnabled = enabled;
    savePlayerProfile(this.profile);
    if (!enabled) {
      this.ghostCar.root.visible = false;
      this.ghostDeltaMeters = null;
    }
    this.emitHud();
  }

  public enterPhotoMode(): void {
    if (this.phase === 'photo') return;
    this.prevPhaseBeforePhoto = this.phase === 'playing' ? 'paused' : this.phase;
    this.phase = 'photo';
    this.handleClearInputs();
    this.photoYaw = 0.65;
    this.photoPitch = 0.28;
    this.photoDist = 7.4;
    this.audio.update(false, 0, 1, 0, false);
    this.syncBodyState();
    this.emitHud();
  }

  public exitPhotoMode(): void {
    if (this.phase !== 'photo') return;
    this.phase = this.prevPhaseBeforePhoto;
    this.lastTime = performance.now();
    this.syncBodyState();
    this.emitHud();
  }

  public setPhotoFilter(filter: PhotoFilterId): void {
    this.photoFilter = filter;
    this.emitHud();
  }

  public adjustPhotoOrbit(deltaYaw: number, deltaPitch: number, deltaZoom: number): void {
    this.photoYaw += deltaYaw;
    this.photoPitch = Math.max(0.08, Math.min(1.05, this.photoPitch + deltaPitch));
    this.photoDist = Math.max(4.0, Math.min(13.5, this.photoDist + deltaZoom));
  }

  public capturePhoto(): string | null {
    try {
      this.renderer.render(this.scene, this.camera);
      const src = this.renderer.domElement;
      const out = document.createElement('canvas');
      out.width = src.width;
      out.height = src.height;
      const ctx = out.getContext('2d');
      if (!ctx) return null;
      const filterDef = PHOTO_FILTERS.find((f) => f.id === this.photoFilter);
      if (filterDef && filterDef.css !== 'none') {
        ctx.filter = filterDef.css;
      }
      ctx.drawImage(src, 0, 0);
      return out.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  private startNextMission(): void {
    this.currentMissionDef = pickMission(this.missionIndex);
    this.missionProgress = 0;
    this.missionTimeLeft = this.currentMissionDef.durationSec;
    this.missionStartDist = this.distanceKm;
  }

  private advanceMissionProgress(type: MissionDef['type'], amount: number, isAbsolute = false): void {
    if (!this.currentMissionDef || this.currentMissionDef.type !== type) return;
    this.missionProgress = isAbsolute
      ? Math.max(this.missionProgress, amount)
      : this.missionProgress + amount;
    if (this.missionProgress >= this.currentMissionDef.target) {
      const done = this.currentMissionDef;
      this.profile.credits += done.rewardCredits;
      this.profile.missionsCompletedTotal += 1;
      savePlayerProfile(this.profile);
      this.missionsCompletedRun += 1;
      this.missionIndex += 1;
      this.nitro = Math.min(100, this.nitro + 25);
      this.audio.playCheckpoint();
      this.callbacks.onBonusPopup({
        id: ++this.bonusSeq,
        text: `MISSION CLEAR`,
        sub: `${done.title} · +${done.rewardCredits} CR`,
        kind: 'mission',
      });
      this.startNextMission();
    }
  }

  public setTimeOfDay(tod: TimeOfDay): void {
    this.timeOfDay = tod;
    this.env.applyAtmosphere(tod);
    this.env.applyWeather(this.weather, tod);
    this.syncAtmosphereFlares();
    this.emitHud();
  }

  public setWeather(weather: WeatherType): void {
    this.weather = weather;
    this.env.applyAtmosphere(this.timeOfDay);
    this.env.applyWeather(weather, this.timeOfDay);
    this.syncAtmosphereFlares();
    this.emitHud();
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.snapCamera = true;
    this.syncAtmosphereFlares();
    this.emitHud();
  }

  public cycleCameraMode(): void {
    const order: CameraMode[] = ['chase', 'wide', 'hood'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.snapCamera = true;
    this.syncAtmosphereFlares();
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  private syncBodyState(): void {
    document.body.dataset.state = this.phase;
  }

  private triggerCollision(): void {
    this.hitstopTimer = 0.05;
    this.gameoverDelay = 0.22;
    this.trauma = 1.0;
    this.isBoosting = false;
    this.audio.playCrash();
    this.callbacks.onCrashFlash();

    // Burst sparks from front bumper
    for (let i = 0; i < 20; i++) {
      this.spawnSpark(
        this.hero.root.position.x + (Math.random() - 0.5) * 1.6,
        0.55 + Math.random() * 0.4,
        -1.9,
        i % 2 === 0 ? 0xffb703 : 0xfb7185,
        true
      );
    }

    const finalScore = Math.floor(this.score);
    const isNewBest = finalScore > this.bestScore;
    const beatGhost = Boolean(this.savedGhost && finalScore > this.savedGhost.score);
    const creditsEarned = computeRunCredits(
      finalScore,
      this.nearMisses,
      this.missionsCompletedRun,
      this.checkpoint
    );
    this.profile.credits += creditsEarned;

    if (isNewBest) {
      this.bestScore = finalScore;
      this.profile.bestScore = this.bestScore;
      try {
        localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
      } catch {
        // Ignore storage failures
      }
    }

    const now = new Date();
    const dateLabel = `${now.getMonth() + 1}/${now.getDate()}`;
    this.profile.leaderboard = insertLeaderboardEntry(this.profile.leaderboard, {
      id: `${Date.now()}`,
      score: finalScore,
      distanceKm: this.distanceKm,
      topSpeedKmh: Math.round(this.topSpeedKmh),
      nearMisses: this.nearMisses,
      finish: this.carFinish,
      dateLabel,
    });
    this.recordChallengeProgress(
      {
        distance_km: this.distanceKm,
        score_total: finalScore,
        top_speed_kmh: Math.round(this.topSpeedKmh),
      },
      false
    );
    savePlayerProfile(this.profile);

    if (shouldSaveGhost(this.savedGhost, finalScore, this.currentGhostSamples.length)) {
      this.savedGhost = {
        score: finalScore,
        distanceKm: this.distanceKm,
        finish: this.carFinish,
        samples: this.currentGhostSamples.slice(),
      };
      saveGhostRecording(this.savedGhost);
    }
    this.ghostCar.root.visible = false;

    this.runStats = {
      score: finalScore,
      bestScore: this.bestScore,
      distanceKm: this.distanceKm,
      topSpeedKmh: Math.round(this.topSpeedKmh),
      nearMisses: this.nearMisses,
      maxCombo: this.combo,
      creditsEarned,
      missionsCompleted: this.missionsCompletedRun,
      isNewBest,
      beatGhost,
    };
  }

  private emitHud(): void {
    const { gear, rpmRatio } = computeGearAndRpm(this.speed);
    const activeMission: MissionSnapshot | null = this.currentMissionDef
      ? {
          id: this.currentMissionDef.id,
          title: this.currentMissionDef.title,
          objective: this.currentMissionDef.objective,
          progress: Math.min(this.currentMissionDef.target, this.missionProgress),
          target: this.currentMissionDef.target,
          timeLeft: Math.max(0, this.missionTimeLeft),
          durationSec: this.currentMissionDef.durationSec,
          rewardCredits: this.currentMissionDef.rewardCredits,
          completedCount: this.missionsCompletedRun,
        }
      : null;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      score: Math.floor(this.score),
      bestScore: this.bestScore,
      credits: this.profile.credits,
      speedKmh: Math.round(this.speed * SPEED_TO_KMH),
      gear,
      rpmRatio,
      nitro: Math.round(this.nitro),
      isBoosting: this.isBoosting,
      distanceKm: this.distanceKm,
      combo: this.combo,
      comboTimerRatio: this.combo > 1 ? Math.max(0, this.comboTimer / COMBO_DURATION) : 0,
      nearMisses: this.nearMisses,
      cameraMode: this.cameraMode,
      timeOfDay: this.timeOfDay,
      weather: this.weather,
      checkpoint: this.checkpoint,
      inExpressLane: this.inExpressLane,
      carFinish: this.carFinish,
      customization: { ...this.customization },
      upgrades: { ...this.upgrades },
      activeMission,
      ghostEnabled: this.ghostEnabled,
      hasGhost: Boolean(this.savedGhost),
      ghostDeltaMeters: this.ghostDeltaMeters,
      photoFilter: this.photoFilter,
      leaderboard: this.profile.leaderboard,
      dailyState: this.dailyState,
      claimableRewardsCount: countClaimableRewards(this.dailyState, getLocalDayKey()),
      muted: this.audio.isMuted(),
      runStats: this.runStats,
    });
  }

  private updateParticles(dt: number, worldMove = 0): void {
    for (let i = 0; i < this.sparkPool.length; i++) {
      const p = this.sparkPool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 12 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.06, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      const ratio = p.life / p.maxLife;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio;
      p.mesh.scale.setScalar(p.baseScale * (0.4 + ratio * 0.6));
    }

    for (let i = 0; i < this.smokePool.length; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.quaternion.copy(this.camera.quaternion);
      const ratio = p.life / p.maxLife;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * p.baseOpacity;
      p.mesh.scale.setScalar(p.baseScale * (1.85 - ratio * 0.85));
    }

    for (let i = 0; i < this.skidPool.length; i++) {
      const s = this.skidPool[i];
      if (!s.active) continue;
      s.life -= dt;
      s.mesh.position.z += worldMove;
      if (s.life <= 0 || s.mesh.position.z > 22) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const ratio = s.life / s.maxLife;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * s.baseOpacity;
    }
  }

  private stepSimulation(dt: number): void {
    this.elapsedTime += dt;
    if (this.phase !== 'paused') {
      this.env.updateWater(dt);
    }

    if (this.phase === 'title') {
      const cruise = 30;
      const dz = cruise * dt;
      this.env.scroll(dz);
      const rainLevel = this.weather === 'storm' ? 1.0 : this.weather === 'rain' ? 0.55 : 0;
      this.rain.update(dt, cruise, rainLevel);
      for (const w of this.hero.spinWheels) {
        w.rotation.x -= cruise * dt * 0.36;
      }
      for (const t of this.traffic) {
        t.car.root.position.z += (cruise - t.speed) * dt * 0.35;
        if (t.car.root.position.z > 28) t.car.root.position.z -= 210;
        for (const w of t.car.spinWheels) w.rotation.x -= t.speed * dt * 0.36;
      }
      this.hero.exhaustFlames.forEach((f) => { f.visible = false; });

      // Smooth rear-three-quarter heroic orbit showing off clearcoat paint + coastal mountains
      const sway = Math.sin(this.elapsedTime * 0.34);
      _camPos.set(this.playerX + 3.8 + sway * 1.4, 2.35 + Math.cos(this.elapsedTime * 0.28) * 0.25, 6.2);
      _camTarget.set(this.playerX - 0.6, 0.9, -4.5);
      this.camera.position.copy(_camPos);
      this.camera.lookAt(_camTarget);
      this.camera.fov = expDamp(this.camera.fov, 50, 4, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.phase === 'paused') {
      return;
    }

    if (this.phase === 'photo') {
      const cx = this.playerX + Math.sin(this.photoYaw) * Math.cos(this.photoPitch) * this.photoDist;
      const cy = Math.max(0.55, this.airHeight + 0.95 + Math.sin(this.photoPitch) * this.photoDist);
      const cz = Math.cos(this.photoYaw) * Math.cos(this.photoPitch) * this.photoDist;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.playerX, this.airHeight + 0.72, 0);
      this.camera.fov = expDamp(this.camera.fov, 48, 8, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Brief dramatic post-crash beat before showing Game Over modal
    if (this.gameoverDelay >= 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.gameoverDelay -= dt;
      this.speed = expDamp(this.speed, 0, 5, dt);
      this.trauma = Math.max(0, this.trauma - dt * 1.6);
      this.updateParticles(dt);
      this.audio.update(false, 0, 1, 0, false);

      // Apply decaying trauma camera shake
      const shake = this.trauma * this.trauma * 0.48;
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;

      if (this.gameoverDelay <= 0) {
        this.gameoverDelay = -1;
        this.phase = 'gameover';
        this.syncBodyState();
        this.emitHud();
      }
      return;
    }

    if (this.phase === 'gameover') {
      this.trauma = Math.max(0, this.trauma - dt * 1.4);
      this.updateParticles(dt);
      const t = this.elapsedTime;
      this.camera.position.set(
        this.playerX + Math.sin(t * 0.4) * 5.2,
        3.2,
        6.5 + Math.cos(t * 0.4) * 1.2
      );
      this.camera.lookAt(this.playerX, 0.85, -0.5);
      return;
    }

    // === PLAYING ===
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    // 1. Nitro logic (scaled by Turbo Spool upgrade!)
    const upg = getUpgradePhysics(this.upgrades);
    this.runTimeSec += dt;
    if (this.keys.boost && this.nitro > 2) {
      this.isBoosting = true;
      this.nitro = Math.max(0, this.nitro - dt * 31);
    } else {
      this.isBoosting = false;
      this.nitro = Math.min(100, this.nitro + dt * 11 * upg.nitroRegenMult);
    }

    // 2. Crisp Speed, Acceleration & Braking Physics (upgrades + weather wet grip + express route)
    const grip = Math.min(1.25, getWeatherGripMultiplier(this.weather) + upg.gripBonus);
    const expressBoost = this.inExpressLane ? 12 : 0;
    const targetSpeed = this.isBoosting
      ? BOOST_SPEED + expressBoost + upg.boostSpeedBonus
      : this.keys.up
      ? MAX_SPEED + expressBoost + upg.boostSpeedBonus * 0.45
      : this.keys.down
      ? MIN_SPEED
      : CRUISE_SPEED + expressBoost * 0.5;
    const accelRate = this.isBoosting
      ? 3.4 * upg.accelRateMult
      : this.keys.down
      ? 4.8 * (0.72 + Math.min(1.15, grip) * 0.28) * upg.brakeRateMult
      : this.keys.up
      ? 2.25 * upg.accelRateMult
      : 0.78;
    const prevSpeed = this.speed;
    this.speed = expDamp(this.speed, targetSpeed, accelRate, dt);
    const accelDelta = (this.speed - prevSpeed) / Math.max(0.001, dt);

    const speedKmh = this.speed * SPEED_TO_KMH;
    if (speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;
    this.distanceKm += (speedKmh / 3600) * dt * 1.8;

    // 2b. Record player ghost sample (~10Hz) & update holographic Ghost Car rival
    this.ghostRecordTimer += dt;
    if (this.ghostRecordTimer >= 0.1 && this.currentGhostSamples.length < 1200) {
      this.ghostRecordTimer = 0;
      this.currentGhostSamples.push({
        t: Number(this.runTimeSec.toFixed(2)),
        x: Number(this.playerX.toFixed(2)),
        distKm: Number(this.distanceKm.toFixed(4)),
        airH: Number(this.airHeight.toFixed(2)),
        yaw: Number(this.hero.root.rotation.y.toFixed(2)),
      });
    }
    if (this.ghostEnabled && this.savedGhost && this.savedGhost.samples.length >= 4) {
      const gSample = sampleGhostAtTime(this.savedGhost.samples, this.runTimeSec);
      if (gSample) {
        const deltaMeters = (gSample.distKm - this.distanceKm) * 1000;
        this.ghostDeltaMeters = Math.round(deltaMeters);
        const relZ = -deltaMeters * 0.42; // negative Z = ahead of player
        const visible = Math.abs(relZ) < 110;
        this.ghostCar.root.visible = visible;
        if (visible) {
          this.ghostCar.root.position.set(gSample.x, gSample.airH, relZ);
          this.ghostCar.root.rotation.y = gSample.yaw;
        }
      }
    } else {
      this.ghostCar.root.visible = false;
      this.ghostDeltaMeters = null;
    }

    // 2c. Short 30–60s Active Mission Loop
    if (this.currentMissionDef) {
      this.missionTimeLeft -= dt;
      if (this.currentMissionDef.type === 'clean_dist') {
        this.advanceMissionProgress('clean_dist', this.distanceKm - this.missionStartDist, true);
      } else if (this.currentMissionDef.type === 'high_speed_time' && speedKmh >= 220) {
        this.advanceMissionProgress('high_speed_time', dt);
      }
      if (this.missionTimeLeft <= 0 && this.currentMissionDef) {
        this.missionIndex += 1;
        this.startNextMission();
      }
    }

    // Dynamic Checkpoint Weather & Time-of-Day Shifts
    if (this.distanceKm >= this.nextCheckpointKm) {
      this.checkpoint += 1;
      this.nextCheckpointKm += CHECKPOINT_INTERVAL_KM;
      const cond = getNextCheckpointCondition(this.checkpoint);
      this.timeOfDay = cond.timeOfDay;
      this.weather = cond.weather;
      this.env.applyAtmosphere(this.timeOfDay);
      this.env.applyWeather(this.weather, this.timeOfDay);
      this.syncAtmosphereFlares();
      this.nitro = Math.min(100, this.nitro + 20);
      this.audio.playCheckpoint();
      this.callbacks.onBonusPopup({
        id: ++this.bonusSeq,
        text: `CHECKPOINT ${this.checkpoint}`,
        sub: `${cond.label} · +20% NITRO`,
        kind: 'checkpoint',
      });
      this.recordChallengeProgress({ checkpoints: 1 });
    }

    // Combo decay timer
    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
        this.comboTimer = 0;
      }
    }

    // 3. Responsive Steering with Auto-Counter-Steer Assist, Grip/Handling Upgrades & Drift Slip
    const targetSteer = (this.keys.left ? 1 : 0) - (this.keys.right ? 1 : 0);
    this.currentSteer = stepSteeringAssist(
      this.currentSteer,
      targetSteer,
      this.slipAngle,
      dt * (0.78 + Math.min(1.15, grip) * 0.22) * upg.steerRateMult
    );
    const speedFactor = Math.min(1, this.speed / BOOST_SPEED);
    const lateralSpeed = (16.5 + speedFactor * 5.8) * (0.8 + Math.min(1.2, grip) * 0.2) * upg.lateralSpeedMult;
    this.playerX = clampPlayerX(this.playerX - this.currentSteer * lateralSpeed * dt);

    // Slip angle trails smoothly behind steering (tighter with Grip upgrade!)
    const targetSlip =
      this.currentSteer *
      (0.09 + speedFactor * 0.11) *
      Math.max(0.65, 1.28 - grip * 0.28) *
      upg.slipMultiplier;
    this.slipAngle = expDamp(this.slipAngle, targetSlip, 4.5 + grip * 3.2, dt);

    // 3b. Airborne Jump Physics off Highway Launch Ramps
    let airbornePitch = 0;
    if (this.airHeight > 0 || this.airVelY > 0) {
      this.airTime += dt;
      const air = stepAirbornePhysics(this.airHeight, this.airVelY, dt);
      this.airHeight = air.height;
      this.airVelY = air.velY;
      airbornePitch = Math.max(-0.22, Math.min(0.24, -this.airVelY * 0.025));
      if (air.landed) {
        const bonus = Math.round((120 + this.airTime * 190) * this.combo);
        this.score += bonus;
        this.nitro = Math.min(100, this.nitro + 18);
        this.combo = Math.min(MAX_COMBO, this.combo + 1);
        this.comboTimer = COMBO_DURATION;
        this.suspVelY = -2.4;
        this.trauma = Math.max(this.trauma, 0.52);
        this.hitstopTimer = 0.032;
        this.audio.playLandingThud(1.0);
        for (let i = 0; i < 10; i++) {
          this.spawnSpark(
            this.playerX + (Math.random() - 0.5) * 1.7,
            0.14,
            (Math.random() - 0.5) * 2.2,
            i % 2 === 0 ? 0xffb703 : 0xfef08a,
            false
          );
        }
        this.callbacks.onBonusPopup({
          id: ++this.bonusSeq,
          text: `BIG AIR +${bonus}`,
          sub: `+18% NITRO · ${this.combo}×`,
          kind: 'airtime',
        });
        this.advanceMissionProgress('risk_combo', 1);
        this.recordChallengeProgress({ stunts: 1 });
        this.airTime = 0;
      }
    }

    // 4. Weight Transfer, Suspension Dip, Road Crest Lift, Hard Landings & Micro Hit-Stop
    this.landingCooldown = Math.max(0, this.landingCooldown - dt);
    this.backfireCooldown = Math.max(0, this.backfireCooldown - dt);
    this.backfireTimer = Math.max(0, this.backfireTimer - dt);

    const brakeDip = this.keys.down ? -0.075 : this.isBoosting ? 0.032 : Math.max(-0.04, Math.min(0.025, accelDelta * 0.0007));
    const onCurb = Math.abs(this.playerX) > 5.72;
    if (onCurb && !this.wasOnCurb) {
      // Kicks car upward when mounting shoulder rumble curb, then bounces on landing
      this.suspVelY += 1.5;
      this.trauma = Math.max(this.trauma, this.speed > 52 ? 0.36 : 0.22);
      if (this.speed > 52 && this.landingCooldown <= 0) {
        this.hitstopTimer = 0.024;
        this.landingCooldown = 0.55;
        this.audio.playLandingThud(0.85);
        const side = this.playerX > 0 ? 0.92 : -0.92;
        for (let i = 0; i < 6; i++) {
          this.spawnSpark(this.playerX + side, 0.14, 0.5 + (Math.random() - 0.5) * 1.4, i % 2 === 0 ? 0xffb703 : 0xfef08a, false);
        }
      }
    } else if (!onCurb && this.wasOnCurb) {
      // Firm rebound thump when dropping back onto flat asphalt
      this.suspVelY -= 1.15;
      if (this.landingCooldown <= 0) {
        this.trauma = Math.max(this.trauma, 0.28);
        this.landingCooldown = 0.45;
        this.audio.playLandingThud(0.62);
      }
    }
    this.wasOnCurb = onCurb;

    // Periodic subtle highway expansion joint / bridge crest bounce at high speed
    this.roadJointTimer -= dt * (0.7 + speedFactor * 1.15);
    if (this.roadJointTimer <= 0) {
      this.roadJointTimer = 2.6 + Math.random() * 2.2;
      if (this.speed > 55) {
        this.suspVelY += 0.65 + speedFactor * 0.65;
        if (this.speed > 76 && this.landingCooldown <= 0) {
          this.trauma = Math.max(this.trauma, 0.18);
          this.landingCooldown = 0.6;
          this.audio.playLandingThud(0.42);
          this.spawnSpark(this.playerX + (Math.random() - 0.5) * 1.2, 0.12, -1.6, 0xffd166, false);
        }
      }
    }

    const curbRumble = onCurb ? Math.sin(this.elapsedTime * 52) * 0.024 : 0;
    const prevSuspVelY = this.suspVelY;
    const suspResult = stepSuspensionSpring(
      this.suspY,
      this.suspVelY,
      brakeDip + curbRumble,
      115,
      10.5,
      dt
    );
    this.suspY = suspResult.y;
    this.suspVelY = suspResult.velY;

    // Detect sharp bottom-out impact on landing
    if (prevSuspVelY < -1.15 && this.suspVelY > prevSuspVelY && this.landingCooldown <= 0) {
      this.trauma = Math.max(this.trauma, 0.3);
      this.audio.playLandingThud(0.75);
      this.landingCooldown = 0.5;
      for (let i = 0; i < 4; i++) {
        this.spawnSpark(this.playerX + (Math.random() - 0.5) * 1.4, 0.12, 1.2, 0xffb703, false);
      }
    }

    // Brake light & taillight flare intensity
    this.hero.brakeLightMat.emissiveIntensity = this.keys.down ? 5.6 : this.isBoosting ? 3.2 : 1.5;
    if (this.hero.taillightFlareMat) {
      const baseTail = this.timeOfDay === 'twilight' ? 0.55 : 0.28;
      this.hero.taillightFlareMat.opacity = this.keys.down
        ? Math.min(0.95, baseTail + 0.45)
        : this.isBoosting
        ? baseTail + 0.15
        : baseTail;
    }
    const targetPitch = airbornePitch !== 0
      ? airbornePitch
      : this.isBoosting
      ? -0.042
      : this.keys.up
      ? -0.022
      : this.keys.down
      ? 0.056 * upg.brakeDiveMult
      : 0;
    const pitchForce = (targetPitch - this.hero.bodyTiltGroup.rotation.x) * 95 - this.pitchVel * 11;
    this.pitchVel += pitchForce * dt;
    this.hero.bodyTiltGroup.rotation.x += this.pitchVel * dt;

    // Deeper weight-transfer body roll proportional to steering + slip angle (stiffened by Handling upgrade!)
    const targetRoll = -(this.currentSteer * 0.088 + this.slipAngle * 0.22) * upg.bodyRollMult;
    this.hero.bodyTiltGroup.rotation.z = expDamp(
      this.hero.bodyTiltGroup.rotation.z,
      targetRoll,
      11,
      dt
    );
    this.hero.bodyTiltGroup.position.y = this.suspY + this.airHeight;
    this.hero.root.position.x = this.playerX;
    this.hero.root.rotation.y = expDamp(
      this.hero.root.rotation.y,
      this.currentSteer * 0.1 + this.slipAngle * 0.9,
      9.5,
      dt
    );

    // 5. Clean High-Speed Drift Reward Tracking
    this.driftCooldown = Math.max(0, this.driftCooldown - dt);
    const driftIntensity = this.speed > 56 ? Math.min(1, Math.abs(this.slipAngle) / 0.16) : 0;
    const isDrifting = this.speed > 56 && Math.abs(this.slipAngle) > 0.082;
    if (isDrifting) {
      this.driftDuration += dt;
    } else if (this.driftDuration > 0) {
      if (this.driftDuration >= 0.42 && this.driftCooldown <= 0) {
        this.combo = Math.min(MAX_COMBO, this.combo + 1);
        this.comboTimer = COMBO_DURATION;
        const reward = calculateDriftBonus(this.driftDuration, this.combo, this.isBoosting);
        this.score += reward.points;
        this.nitro = Math.min(100, this.nitro + reward.nitroRefill);
        this.driftCooldown = 0.55;
        this.audio.playDriftReward(this.combo);
        this.callbacks.onBonusPopup({
          id: ++this.bonusSeq,
          text: `CLEAN DRIFT +${reward.points}`,
          sub: `+${reward.nitroRefill}% NITRO · ${this.combo}×`,
          kind: 'drift',
        });
        this.advanceMissionProgress('drift_score', reward.points);
        this.recordChallengeProgress({ drift_points: reward.points });
      }
      this.driftDuration = 0;
    }

    // Front wheel steering turn + wheel spin synced with speed
    this.hero.frontLeftPivot.rotation.y = this.currentSteer * 0.38;
    this.hero.frontRightPivot.rotation.y = this.currentSteer * 0.38;
    const wheelDelta = this.speed * dt * 0.42;
    for (const w of this.hero.spinWheels) {
      w.rotation.x -= wheelDelta;
    }

    // 4. Exhaust flames (blue nitro plasma vs orange-gold backfire pops), dust clouds & skid marks
    const { gear, rpmRatio } = computeGearAndRpm(this.speed);
    const boostReleased = this.wasBoosting && !this.isBoosting && this.speed > 50;
    const hardBrakeStart = this.keys.down && !this.wasBraking && this.speed > 54;
    const highRpmUpshift = gear > this.lastFrameGear && this.speed > 46;
    if ((boostReleased || hardBrakeStart || highRpmUpshift) && this.backfireCooldown <= 0) {
      this.triggerBackfire();
    }
    this.wasBoosting = this.isBoosting;
    this.wasBraking = this.keys.down;
    this.lastFrameGear = gear;

    const showBackfire = !this.isBoosting && this.backfireTimer > 0;
    if (this.isBoosting) {
      this.hero.outerFlameMat.color.setHex(0x0ea5e9);
      this.hero.innerFlameMat.color.setHex(0xe0f2fe);
    } else if (showBackfire) {
      this.hero.outerFlameMat.color.setHex(0xf97316);
      this.hero.innerFlameMat.color.setHex(0xfef08a);
    }

    this.hero.exhaustFlames.forEach((f) => {
      f.visible = this.isBoosting || showBackfire;
      if (this.isBoosting) {
        const flicker = 0.8 + Math.random() * 0.72;
        f.scale.set(0.95, flicker, 0.95);
      } else if (showBackfire) {
        const flicker = 0.55 + Math.random() * 0.9;
        f.scale.set(1.15, flicker, 1.15);
      }
    });

    if (this.isBoosting && Math.random() < 0.78) {
      const side = Math.random() > 0.5 ? 0.4 : -0.4;
      this.spawnSpark(this.playerX + side, 0.3, 2.55, 0x7dd3fc, false);
    } else if (this.speed > 92 && Math.random() < 0.28) {
      const side = Math.random() > 0.5 ? 0.48 : -0.48;
      this.spawnSpark(this.playerX + side, 0.26, 2.4, 0xffb703, false);
    }

    const isAirborne = this.airHeight > 0.12;
    const isWet = this.weather !== 'clear';
    const leavingRubber = !isAirborne && (driftIntensity > 0.24 || (this.keys.down && this.speed > 28));
    if (!isAirborne && onCurb && this.speed > 20) {
      // Off-road shoulder kicks up thicker earthy dust plumes
      if (Math.random() < 0.85) {
        const side = Math.random() > 0.5 ? 0.96 : -0.96;
        this.spawnSmoke(this.playerX + side, 0.22, 1.5, 'dirt');
      }
    } else if (!isAirborne && isWet && this.speed > 24 && Math.random() < (this.weather === 'storm' ? 0.88 : 0.62)) {
      // Misty water spray rooster-tails off wet tires
      const side = Math.random() > 0.5 ? 0.96 : -0.96;
      this.spawnSmoke(this.playerX + side, 0.2, 1.65, 'spray');
    } else if (leavingRubber || (!isAirborne && Math.abs(this.currentSteer) > 0.22 && this.speed > 32)) {
      if (Math.random() < 0.68) {
        const side = Math.random() > 0.5 ? 0.96 : -0.96;
        this.spawnSmoke(this.playerX + side, 0.18, 1.55, 'smoke');
      }
    }

    // Stamp persistent scrolling skid marks beneath both rear tires
    this.skidEmitTimer -= dt;
    if (!isAirborne && (leavingRubber || (onCurb && this.speed > 22)) && this.skidEmitTimer <= 0) {
      this.skidEmitTimer = 0.032;
      const yaw = this.hero.root.rotation.y;
      const intensity = Math.max(driftIntensity, this.keys.down ? 0.85 : 0.4);
      this.spawnSkidMark(this.playerX - 0.94, 1.32, yaw, onCurb, intensity);
      this.spawnSkidMark(this.playerX + 0.94, 1.32, yaw, onCurb, intensity);
    }

    // 5. Scroll environment & update 3D falling rain
    const worldMove = this.speed * dt;
    this.env.scroll(worldMove);
    const rainLevel = this.weather === 'storm' ? 1.0 : this.weather === 'rain' ? 0.55 : 0;
    this.rain.update(dt, this.speed, rainLevel);

    // 5b. Risk-Reward Launch Ramp & Express Narrow Shortcut Corridor
    this.rampTimer -= dt;
    if (!this.activeRamp && this.rampTimer <= 0) {
      this.rampTimer = 14 + Math.random() * 8;
      this.spawnRamp();
    }
    if (this.activeRamp) {
      this.activeRamp.z += worldMove;
      this.activeRamp.group.position.z = this.activeRamp.z;
      if (
        !this.activeRamp.triggered &&
        this.airHeight <= 0.15 &&
        Math.abs(this.playerX - this.activeRamp.x) < 1.58 &&
        this.activeRamp.z > -3.5 &&
        this.activeRamp.z < 3.5
      ) {
        this.activeRamp.triggered = true;
        this.airVelY = 9.2 + speedFactor * 3.8;
        this.airHeight = 0.18;
        this.airTime = 0;
        this.audio.playRampLaunch();
        this.trauma = Math.max(this.trauma, 0.24);
      }
      if (this.activeRamp.z > 28) {
        this.scene.remove(this.activeRamp.group);
        this.activeRamp.dispose();
        this.activeRamp = null;
      }
    }

    this.expressTimer -= dt;
    if (!this.activeExpress && this.expressTimer <= 0) {
      this.expressTimer = 20 + Math.random() * 10;
      this.spawnExpressCorridor();
    }
    this.inExpressLane = false;
    if (this.activeExpress) {
      this.activeExpress.z += worldMove;
      this.activeExpress.group.position.z = this.activeExpress.z;
      const halfLen = this.activeExpress.length / 2;
      const zFront = this.activeExpress.z - halfLen;
      const zRear = this.activeExpress.z + halfLen;
      const dx = Math.abs(this.playerX - this.activeExpress.centerX);

      // Inside longitudinal bounds of narrow express chute
      if (this.airHeight < 1.0 && zFront <= 1.2 && zRear >= -1.2) {
        if (dx < this.activeExpress.innerHalfWidth - 0.1) {
          this.inExpressLane = true;
          this.activeExpress.entered = true;
          this.nitro = Math.min(100, this.nitro + dt * 9);
        } else if (dx >= this.activeExpress.innerHalfWidth - 0.1 && dx <= this.activeExpress.innerHalfWidth + 1.05) {
          // Leading barrier nose impact = crash; grazing inside wall = knockback + sparks!
          if (!this.activeExpress.entered && zRear <= 2.4 && zRear >= -2.2) {
            this.triggerCollision();
            return;
          }
          const pushDir = this.playerX < this.activeExpress.centerX ? 1 : -1;
          this.playerX = clampPlayerX(this.playerX + pushDir * 0.45);
          this.trauma = Math.max(this.trauma, 0.3);
          this.spawnSpark(
            this.playerX - pushDir * 0.85,
            0.42,
            0.2,
            0x38bdf8,
            false
          );
        }
      }
      if (this.activeExpress.entered && !this.activeExpress.cleared && zFront > 1.8) {
        this.activeExpress.cleared = true;
        const bonus = Math.round(280 * this.combo);
        this.score += bonus;
        this.nitro = Math.min(100, this.nitro + 22);
        this.combo = Math.min(MAX_COMBO, this.combo + 1);
        this.comboTimer = COMBO_DURATION;
        this.audio.playDriftReward(this.combo);
        this.callbacks.onBonusPopup({
          id: ++this.bonusSeq,
          text: `SHORTCUT +${bonus}`,
          sub: `EXPRESS CLEAR · +22% NITRO`,
          kind: 'shortcut',
        });
        this.advanceMissionProgress('risk_combo', 1);
        this.recordChallengeProgress({ stunts: 1, express_runs: 1 });
      }
      if (zFront > 30) {
        this.scene.remove(this.activeExpress.group);
        this.activeExpress.dispose();
        this.activeExpress = null;
      }
    }

    // 6. Smart AI Traffic Spawn & Advance (Lane-Change Blinkers, Braking Lights, Variation)
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.traffic.length < 16) {
      this.spawnTrafficVehicle();
      this.spawnTimer = computeSpawnInterval(this.score, Math.random());
    }

    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const t = this.traffic[i];
      const tz = t.car.root.position.z;

      // Detect slower lead car ahead in same lane
      let leadSpeed: number | null = null;
      let leadDist = Infinity;
      for (let j = 0; j < this.traffic.length; j++) {
        if (i === j) continue;
        const other = this.traffic[j];
        if (other.laneIdx !== t.laneIdx) continue;
        const gap = tz - other.car.root.position.z; // positive means other is ahead (-Z)
        if (gap > 0 && gap < 28 && gap < leadDist) {
          leadDist = gap;
          leadSpeed = other.speed;
        }
      }

      const cruiseTarget = t.baseSpeed + Math.sin(this.elapsedTime * 0.55 + t.speedPhase) * 2.2;
      if (leadSpeed !== null && leadDist < 24 && cruiseTarget > leadSpeed + 0.5) {
        t.isBraking = true;
        const desired = Math.max(12, leadSpeed - (leadDist < 12 ? 4 : 0));
        t.speed = expDamp(t.speed, desired, 5.2, dt);
      } else {
        t.isBraking = false;
        t.speed = expDamp(t.speed, cruiseTarget, 1.8, dt);
      }

      // Dynamic AI signaling & safe lane-change state machine
      t.aiCooldown -= dt;
      if (t.changeState === 'cruising' && t.aiCooldown <= 0 && tz < -36 && tz > -175) {
        const wantsMove = t.isBraking || Math.random() < 0.25;
        if (wantsMove) {
          const candidates = [t.laneIdx - 1, t.laneIdx + 1].sort(() => Math.random() - 0.5);
          for (const nextLane of candidates) {
            // Never merge into active express shortcut lane
            if (this.activeExpress && nextLane === this.activeExpress.laneIdx) continue;
            const summary = this.traffic.map((o) => ({
              laneIdx: o.targetLaneIdx,
              z: o.car.root.position.z,
              halfL: o.car.halfL,
            }));
            if (canTrafficChangeLane(tz, nextLane, summary, 0)) {
              t.targetLaneIdx = nextLane;
              t.changeState = 'signaling';
              t.signalTimer = 0.9 + Math.random() * 0.25;
              break;
            }
          }
          t.aiCooldown = 3.2 + Math.random() * 3.5;
        } else {
          t.aiCooldown = 2.0 + Math.random() * 2.5;
        }
      } else if (t.changeState === 'signaling') {
        t.signalTimer -= dt;
        if (t.signalTimer <= 0) {
          t.changeState = 'changing';
        }
      } else if (t.changeState === 'changing') {
        const destX = LANE_CENTERS[t.targetLaneIdx];
        t.car.root.position.x = expDamp(t.car.root.position.x, destX, 2.8, dt);
        t.car.root.rotation.y = expDamp(
          t.car.root.rotation.y,
          (t.car.root.position.x - destX) * 0.08,
          6,
          dt
        );
        if (Math.abs(t.car.root.position.x - destX) < 0.08) {
          t.car.root.position.x = destX;
          t.car.root.rotation.y = 0;
          t.laneIdx = t.targetLaneIdx;
          t.changeState = 'cruising';
          t.aiCooldown = 4.0 + Math.random() * 4.0;
        }
      }

      // Brake lights & realistic 1.8Hz blinking amber turn signals
      t.car.tailMat.emissiveIntensity = t.isBraking ? 4.8 : this.timeOfDay === 'twilight' || this.weather !== 'clear' ? 2.1 : 1.2;
      const blinkOn = Math.floor(this.elapsedTime * 3.8) % 2 === 0;
      const movingLeft = t.targetLaneIdx < t.laneIdx;
      const movingRight = t.targetLaneIdx > t.laneIdx;
      t.car.leftBlinkerMat.emissiveIntensity =
        t.changeState !== 'cruising' && movingLeft && blinkOn ? 5.2 : 0.12;
      t.car.rightBlinkerMat.emissiveIntensity =
        t.changeState !== 'cruising' && movingRight && blinkOn ? 5.2 : 0.12;

      t.car.root.position.z += (this.speed - t.speed) * dt;
      for (const w of t.car.spinWheels) {
        w.rotation.x -= t.speed * dt * 0.4;
      }

      const entityState = {
        x: t.car.root.position.x,
        z: t.car.root.position.z,
        halfW: t.car.halfW,
        halfL: t.car.halfL,
        nearMissed: t.nearMissed,
      };

      // Airborne players soar safely over traffic!
      const clearanceNeeded = t.car.type === 'truck' ? 2.65 : 1.85;
      if (this.airHeight < clearanceNeeded && isColliding(this.playerX, 0, entityState)) {
        this.triggerCollision();
        return;
      }

      if (isNearMiss(this.playerX, 0, this.speed, entityState)) {
        t.nearMissed = true;
        this.nearMisses += 1;
        this.combo = Math.min(MAX_COMBO, this.combo + 1);
        this.comboTimer = COMBO_DURATION;
        const bonus = calculateNearMissBonus(this.combo, this.isBoosting);
        this.score += bonus;
        this.nitro = Math.min(100, this.nitro + 14);
        this.speed = Math.min(BOOST_SPEED, this.speed + 5.5);
        this.trauma = Math.max(this.trauma, 0.16);
        this.audio.playNearMiss(this.combo);
        this.callbacks.onBonusPopup({
          id: ++this.bonusSeq,
          text: `NEAR MISS +${bonus}`,
          sub: `+14% NITRO · ${this.combo}×`,
          kind: this.combo > 1 ? 'combo' : 'nearmiss',
        });
        this.advanceMissionProgress('near_miss', 1);
        this.recordChallengeProgress({ near_misses: 1 });
      }

      if (t.car.root.position.z > 24) {
        this.scene.remove(t.car.root);
        this.traffic.splice(i, 1);
      }
    }

    // 7. Score accumulation (1.5x express shortcut bonus!)
    this.score += computeScoreStep(
      this.speed,
      dt,
      this.isBoosting,
      this.combo,
      this.inExpressLane ? 1.5 : 1.0
    );

    // 8. Dynamic Camera Mode Choreography with Expanded Speed FOV, Suspension Follow & Trauma Micro-Shake
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    const shakeAmp = this.trauma * this.trauma * 0.28;
    const shakeX = (Math.sin(this.elapsedTime * 68.7) * 0.65 + (Math.random() - 0.5) * 0.7) * shakeAmp;
    const shakeY = (Math.cos(this.elapsedTime * 79.3) * 0.65 + (Math.random() - 0.5) * 0.7) * shakeAmp;

    const speedNorm = Math.max(0, (this.speed - MIN_SPEED) / (BOOST_SPEED - MIN_SPEED));
    const jitterAmp = (this.isBoosting ? 0.068 : 0.022) * speedNorm + (onCurb ? 0.028 : 0);
    const jx = Math.sin(this.elapsedTime * 37.3) * jitterAmp + shakeX;
    const jy = Math.cos(this.elapsedTime * 43.1) * jitterAmp + shakeY;
    const boostFovKick = this.isBoosting ? 4.5 : 0;

    if (this.cameraMode === 'chase') {
      _camPos.set(
        this.playerX * 0.72 + jx,
        2.5 - (this.isBoosting ? 0.2 : 0) + (this.suspY + this.airHeight * 0.55) * 0.8 + jy,
        7.35 + (this.isBoosting ? 0.65 : speedNorm * 0.35)
      );
      _camTarget.set(this.playerX * 0.85 - this.slipAngle * 1.4, 0.95 + this.suspY * 0.2 + this.airHeight * 0.45, -14);
      const targetFov = 56 + speedNorm * 28 + boostFovKick;
      this.camera.fov = expDamp(this.camera.fov, targetFov, 5.5, dt);
    } else if (this.cameraMode === 'wide') {
      _camPos.set(
        this.playerX * 0.58 + jx,
        4.3 + this.suspY * 0.25 + jy,
        10.2 + (this.isBoosting ? 0.9 : 0)
      );
      _camTarget.set(this.playerX * 0.65, 1.0, -18);
      const targetFov = 58 + speedNorm * 24 + boostFovKick * 0.8;
      this.camera.fov = expDamp(this.camera.fov, targetFov, 5.5, dt);
    } else {
      // Hood / bumper realistic speed cam positioned cleanly ahead of headlight housings
      _camPos.set(this.playerX + jx * 0.5, 1.16 + this.suspY * 0.65 + jy * 0.5, -2.35);
      _camTarget.set(this.playerX - this.currentSteer * 1.8, 1.0 + this.suspY * 0.4, -34);
      const targetFov = 68 + speedNorm * 26 + boostFovKick * 0.9;
      this.camera.fov = this.snapCamera ? targetFov : expDamp(this.camera.fov, targetFov, 6, dt);
    }

    if (this.snapCamera) {
      this.camera.position.copy(_camPos);
      this.camera.rotation.z = 0;
      this.snapCamera = false;
    } else {
      this.camera.position.x = expDamp(this.camera.position.x, _camPos.x, 11, dt);
      this.camera.position.y = expDamp(this.camera.position.y, _camPos.y, 11, dt);
      this.camera.position.z = expDamp(this.camera.position.z, _camPos.z, 11, dt);
    }
    this.camera.lookAt(_camTarget);
    // Subtle cornering bank feel synced with steering & slip angle + trauma micro-roll
    this.camera.rotation.z = expDamp(
      this.camera.rotation.z,
      -(this.currentSteer * 0.026 + this.slipAngle * 0.06) + shakeX * 0.14,
      8.5,
      dt
    );
    this.camera.updateProjectionMatrix();

    // 9. Update Particles (with worldMove for scrolling skid marks) & Surface-Aware Audio
    this.updateParticles(dt, worldMove);
    this.audio.update(
      true,
      rpmRatio,
      gear,
      speedNorm,
      this.isBoosting,
      driftIntensity,
      onCurb ? 'dirt' : 'asphalt',
      this.keys.down,
      this.weather
    );

    // 10. Direct zero-rerender DOM mutations for 60Hz crisp gauges
    if (this.domRefs.speedVal) {
      this.domRefs.speedVal.textContent = String(Math.round(speedKmh));
    }
    if (this.domRefs.scoreVal) {
      this.domRefs.scoreVal.textContent = String(Math.floor(this.score));
    }
    if (this.domRefs.nitroBar) {
      this.domRefs.nitroBar.style.transform = `scaleX(${Math.max(0, Math.min(1, this.nitro / 100))})`;
    }
    if (this.domRefs.rpmBar) {
      this.domRefs.rpmBar.style.transform = `scaleX(${rpmRatio})`;
    }
    if (this.domRefs.comboBar) {
      this.domRefs.comboBar.style.transform = `scaleX(${this.combo > 1 ? Math.max(0, this.comboTimer / COMBO_DURATION) : 0})`;
    }
    if (this.domRefs.speedLines) {
      const ratio = Math.max(0, (this.speed - 74) / (BOOST_SPEED - 74));
      this.domRefs.speedLines.style.opacity = String(Math.min(1, ratio * (this.isBoosting ? 1.0 : 0.65)));
    }
    this.renderMinimap();

    // Throttled React state sync (~10Hz) for gear, combo integer, distance, nitro %
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.1) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private renderMinimap(): void {
    const canvas = this.domRefs.minimapCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle dark asphalt backing
    ctx.fillStyle = 'rgba(9, 14, 23, 0.78)';
    ctx.fillRect(0, 0, w, h);

    // Road shoulders
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(4, 0);
    ctx.lineTo(4, h);
    ctx.moveTo(w - 4, 0);
    ctx.lineTo(w - 4, h);
    ctx.stroke();

    // Dashed lane dividers
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (let i = 1; i < 4; i++) {
      const lx = 4 + ((w - 8) * i) / 4;
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, h);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Active Express Shortcut Corridor strip
    if (this.activeExpress) {
      const pFront = projectToMinimap(this.activeExpress.centerX, this.activeExpress.z - this.activeExpress.length * 0.5);
      const pRear = projectToMinimap(this.activeExpress.centerX, this.activeExpress.z + this.activeExpress.length * 0.5);
      const ex = pFront.u * w;
      const y1 = Math.max(0, pFront.v * h);
      const y2 = Math.min(h, pRear.v * h);
      if (y2 > y1) {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.26)';
        ctx.fillRect(ex - 7, y1, 14, y2 - y1);
      }
    }

    // Active Launch Ramp chevron
    if (this.activeRamp) {
      const rp = projectToMinimap(this.activeRamp.x, this.activeRamp.z);
      if (rp.visible) {
        const rx = rp.u * w;
        const ry = rp.v * h;
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(rx, ry - 4);
        ctx.lineTo(rx + 5, ry + 3);
        ctx.lineTo(rx - 5, ry + 3);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Approaching traffic blocks (red if braking!)
    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i];
      const tp = projectToMinimap(t.car.root.position.x, t.car.root.position.z);
      if (!tp.visible) continue;
      const bw = t.car.type === 'truck' ? 8 : 6.5;
      const bh = t.car.type === 'truck' ? 11 : 7.5;
      ctx.fillStyle = t.isBraking ? '#f87171' : 'rgba(226, 232, 240, 0.85)';
      ctx.fillRect(tp.u * w - bw / 2, tp.v * h - bh / 2, bw, bh);
    }

    // Holographic Ghost rival dot
    if (this.ghostEnabled && this.ghostCar.root.visible) {
      const gp = projectToMinimap(this.ghostCar.root.position.x, this.ghostCar.root.position.z);
      if (gp.visible) {
        ctx.fillStyle = '#22d3ee';
        ctx.beginPath();
        ctx.arc(gp.u * w, gp.v * h, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player chevron
    const pp = projectToMinimap(this.playerX, 0);
    const px = pp.u * w;
    const py = pp.v * h;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.moveTo(px, py - 5.5);
    ctx.lineTo(px + 4.8, py + 4.5);
    ctx.lineTo(px - 4.8, py + 4.5);
    ctx.closePath();
    ctx.fill();
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(first = false): void {
    if (this.disposed) return;
    if (this.isSoftwareGl && !first) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;

    const paced = advanceFrameAccumulator(this.framePacer, rawDt, FIXED_STEP_DT);

    if (!this.contextLost) {
      if (this.phase === 'playing' && this.gameoverDelay < 0) {
        // Fixed 60Hz deterministic substeps keep steering, braking & physics locked regardless of FPS jitter
        const steps = Math.max(1, paced.steps);
        for (let s = 0; s < steps; s++) {
          this.stepSimulation(FIXED_STEP_DT);
        }
        // Smooth adaptive resolution scaling only on hardware WebGL to protect 60 FPS controls
        const qual = stepAdaptiveQuality(this.framePacer, paced.clampedDt, this.basePixelRatio, this.isSoftwareGl);
        if (qual.changed) {
          this.renderer.setPixelRatio(qual.pixelRatio);
          this.handleResize();
        }
      } else {
        this.stepSimulation(paced.clampedDt);
      }
      this.renderer.render(this.scene, this.camera);
    }

    this.scheduleNextFrame(false);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleClearInputs);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();

    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.audio.dispose();
    this.clearWorldEvents();
    this.ghostCar.dispose();
    this.rain.dispose();
    this.env.dispose();
    this.pmremTex.dispose();
    this.shadowTex.dispose();
    this.smokeTex.dispose();
    this.carbonTex.dispose();
    this.flareTex.dispose();
    this.beamTex.dispose();
    this.neonTex.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
