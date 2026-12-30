import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EngineAudio } from './audio';
import { buildLandscapeEnvironment, type EnvironmentRig } from './environment';
import {
  BOOST_SPEED,
  COMBO_DURATION,
  CRUISE_SPEED,
  LANE_BASE_SPEEDS,
  LANE_CENTERS,
  MAX_COMBO,
  MAX_SPEED,
  MIN_SPEED,
  SPEED_TO_KMH,
  calculateNearMissBonus,
  clampPlayerX,
  computeGearAndRpm,
  computeScoreStep,
  computeSpawnInterval,
  expDamp,
  isColliding,
  isNearMiss,
  pickSpawnLane,
} from './rules';
import {
  createCarbonFiberTexture,
  createContactShadowTexture,
  createSmokePuffTexture,
} from './textures';
import type {
  BonusPopupEvent,
  CameraMode,
  CarFinishId,
  GamePhase,
  HudSnapshot,
  RunStats,
  TimeOfDay,
} from './types';
import {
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
  speed: number;
  nearMissed: boolean;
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
  private isSoftwareGl: boolean;

  private traffic: ActiveTraffic[] = [];
  private sparkPool: PooledParticle[] = [];
  private smokePool: PooledParticle[] = [];
  private sparkCursor = 0;
  private smokeCursor = 0;

  private phase: GamePhase = 'title';
  private cameraMode: CameraMode = 'chase';
  private snapCamera = true;
  private timeOfDay: TimeOfDay = 'golden';
  private carFinish: CarFinishId = 'rosso';

  private speed = 32;
  private playerX = 1.75;
  private currentSteer = 0;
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

    try {
      const saved = parseInt(localStorage.getItem(BEST_SCORE_KEY) || '0', 10);
      if (Number.isFinite(saved) && saved > 0) this.bestScore = saved;
    } catch {
      // Ignore storage failures
    }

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
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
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

    this.env = buildLandscapeEnvironment(this.scene, maxAniso, this.isSoftwareGl);
    this.hero = createHeroSportsCar(this.carFinish, this.shadowTex, this.carbonTex);
    this.hero.root.position.set(this.playerX, 0, 0);
    this.scene.add(this.hero.root);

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
    for (let i = 0; i < 36; i++) {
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
      });
    }

    const smokeGeo = new THREE.PlaneGeometry(0.65, 0.65);
    for (let i = 0; i < 28; i++) {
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
      });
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
    p.vx = (Math.random() - 0.5) * (burst ? 11 : 2.8);
    p.vy = burst ? 2.5 + Math.random() * 5.2 : 0.4 + Math.random() * 1.4;
    p.vz = burst ? (Math.random() - 0.5) * 10 : this.speed * 0.25 + 10 + Math.random() * 8;
    p.maxLife = burst ? 0.42 + Math.random() * 0.3 : 0.2 + Math.random() * 0.16;
    p.life = p.maxLife;
    p.baseScale = burst ? 1.4 : 0.95;
  }

  private spawnSmoke(x: number, y: number, z: number): void {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokePool.length;
    p.active = true;
    p.mesh.visible = true;
    p.mesh.position.set(x, y, z);
    (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.36;
    p.vx = (Math.random() - 0.5) * 1.2 - this.currentSteer * 1.6;
    p.vy = 0.45 + Math.random() * 0.55;
    p.vz = this.speed * 0.18 + 3;
    p.maxLife = 0.48 + Math.random() * 0.24;
    p.life = p.maxLife;
    p.baseScale = 0.75 + Math.random() * 0.4;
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
        speed: LANE_BASE_SPEEDS[s.lane],
        nearMissed: false,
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
    const speedVar = Math.random() * 6 - 3;
    this.traffic.push({
      car,
      laneIdx,
      speed: Math.max(16, LANE_BASE_SPEEDS[laneIdx] + truckOffset + speedVar),
      nearMissed: false,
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

    if (k === 'r' && !e.repeat && (this.phase === 'paused' || this.phase === 'gameover')) {
      e.preventDefault();
      this.startGame();
      return;
    }

    if (k === 'c' && !e.repeat) {
      this.cycleCameraMode();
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

    this.phase = 'playing';
    this.speed = 40;
    this.playerX = 1.75;
    this.currentSteer = 0;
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

    this.hero.root.position.set(this.playerX, 0, 0);
    this.hero.bodyTiltGroup.rotation.set(0, 0, 0);
    this.hero.root.rotation.set(0, 0, 0);

    // Seed clean far-ahead traffic so the highway looks rich without risking instant collision
    const starter = createTrafficSedan(0x475569, this.shadowTex);
    starter.root.position.set(LANE_CENTERS[0], 0, -90);
    this.scene.add(starter.root);
    this.traffic.push({ car: starter, laneIdx: 0, speed: 28, nearMissed: false });

    const starter2 = createTrafficSUV(0x1e3a5f, this.shadowTex);
    starter2.root.position.set(LANE_CENTERS[2], 0, -142);
    this.scene.add(starter2.root);
    this.traffic.push({ car: starter2, laneIdx: 2, speed: 36, nearMissed: false });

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
    this.seedAmbientTraffic();
    this.phase = 'title';
    this.speed = 32;
    this.playerX = 1.75;
    this.hero.root.position.set(this.playerX, 0, 0);
    this.hero.bodyTiltGroup.rotation.set(0, 0, 0);
    this.hero.root.rotation.set(0, 0, 0);
    this.audio.update(false, 0, 1, 0, false);
    this.syncBodyState();
    this.emitHud();
  }

  public setCarFinish(finishId: CarFinishId): void {
    this.carFinish = finishId;
    this.hero.applyFinish(finishId);
    this.emitHud();
  }

  public setTimeOfDay(tod: TimeOfDay): void {
    this.timeOfDay = tod;
    this.env.applyAtmosphere(tod);
    this.emitHud();
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.snapCamera = true;
    this.emitHud();
  }

  public cycleCameraMode(): void {
    const order: CameraMode[] = ['chase', 'wide', 'hood'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.snapCamera = true;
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
    this.hitstopTimer = 0.065;
    this.gameoverDelay = 0.48;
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
    if (isNewBest) {
      this.bestScore = finalScore;
      try {
        localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
      } catch {
        // Ignore storage failures
      }
    }

    this.runStats = {
      score: finalScore,
      bestScore: this.bestScore,
      distanceKm: this.distanceKm,
      topSpeedKmh: Math.round(this.topSpeedKmh),
      nearMisses: this.nearMisses,
      maxCombo: this.combo,
      isNewBest,
    };
  }

  private emitHud(): void {
    const { gear, rpmRatio } = computeGearAndRpm(this.speed);
    this.callbacks.onHudUpdate({
      phase: this.phase,
      score: Math.floor(this.score),
      bestScore: this.bestScore,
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
      carFinish: this.carFinish,
      muted: this.audio.isMuted(),
      runStats: this.runStats,
    });
  }

  private updateParticles(dt: number): void {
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
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * 0.34;
      p.mesh.scale.setScalar(p.baseScale * (1.8 - ratio * 0.8));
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

    // 1. Nitro logic
    if (this.keys.boost && this.nitro > 2) {
      this.isBoosting = true;
      this.nitro = Math.max(0, this.nitro - dt * 32);
    } else {
      this.isBoosting = false;
      this.nitro = Math.min(100, this.nitro + dt * 11);
    }

    // 2. Speed & Braking physics
    const targetSpeed = this.isBoosting
      ? BOOST_SPEED
      : this.keys.up
      ? MAX_SPEED
      : this.keys.down
      ? MIN_SPEED
      : CRUISE_SPEED;
    const accelRate = this.isBoosting ? 2.8 : this.keys.down ? 3.5 : this.keys.up ? 1.45 : 0.7;
    this.speed = expDamp(this.speed, targetSpeed, accelRate, dt);

    const speedKmh = this.speed * SPEED_TO_KMH;
    if (speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;
    this.distanceKm += (speedKmh / 3600) * dt * 1.8;

    // Combo decay timer
    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
        this.comboTimer = 0;
      }
    }

    // Brake light flare & squat/dive pitch
    this.hero.brakeLightMat.emissiveIntensity = this.keys.down ? 4.8 : this.isBoosting ? 2.8 : 1.5;
    const targetPitch = this.isBoosting ? -0.032 : this.keys.up ? -0.014 : this.keys.down ? 0.034 : 0;

    // 3. Responsive Steering with realistic weight transfer roll & yaw
    const targetSteer = (this.keys.left ? 1 : 0) - (this.keys.right ? 1 : 0);
    this.currentSteer = expDamp(this.currentSteer, targetSteer, 11, dt);
    const lateralSpeed = 14.2 + (this.speed / BOOST_SPEED) * 4.5;
    this.playerX = clampPlayerX(this.playerX - this.currentSteer * lateralSpeed * dt);

    this.hero.root.position.x = this.playerX;
    this.hero.bodyTiltGroup.rotation.z = expDamp(
      this.hero.bodyTiltGroup.rotation.z,
      -this.currentSteer * 0.065,
      10,
      dt
    );
    this.hero.bodyTiltGroup.rotation.x = expDamp(this.hero.bodyTiltGroup.rotation.x, targetPitch, 9, dt);
    this.hero.root.rotation.y = expDamp(this.hero.root.rotation.y, this.currentSteer * 0.11, 10, dt);

    // Front wheel steering turn + wheel spin synced with speed
    this.hero.frontLeftPivot.rotation.y = this.currentSteer * 0.34;
    this.hero.frontRightPivot.rotation.y = this.currentSteer * 0.34;
    const wheelDelta = this.speed * dt * 0.42;
    for (const w of this.hero.spinWheels) {
      w.rotation.x -= wheelDelta;
    }

    // 4. Exhaust nitro flames & particles
    this.hero.exhaustFlames.forEach((f) => {
      f.visible = this.isBoosting;
      if (this.isBoosting) {
        const flicker = 0.8 + Math.random() * 0.7;
        f.scale.set(0.95, flicker, 0.95);
      }
    });
    if (this.isBoosting && Math.random() < 0.75) {
      const side = Math.random() > 0.5 ? 0.4 : -0.4;
      this.spawnSpark(this.playerX + side, 0.3, 2.55, 0x7dd3fc, false);
    } else if (this.speed > 92 && Math.random() < 0.25) {
      const side = Math.random() > 0.5 ? 0.48 : -0.48;
      this.spawnSpark(this.playerX + side, 0.26, 2.4, 0xffb703, false);
    }
    if ((Math.abs(this.currentSteer) > 0.22 && this.speed > 32) || this.keys.down) {
      if (Math.random() < 0.65) {
        const side = Math.random() > 0.5 ? 0.96 : -0.96;
        this.spawnSmoke(this.playerX + side, 0.18, 1.55);
      }
    }

    // 5. Scroll environment
    const worldMove = this.speed * dt;
    this.env.scroll(worldMove);

    // 6. Traffic spawn & advance
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.traffic.length < 16) {
      this.spawnTrafficVehicle();
      this.spawnTimer = computeSpawnInterval(this.score, Math.random());
    }

    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const t = this.traffic[i];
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

      if (isColliding(this.playerX, 0, entityState)) {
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
        this.nitro = Math.min(100, this.nitro + 9);
        this.audio.playNearMiss(this.combo);
        this.callbacks.onBonusPopup({
          id: ++this.bonusSeq,
          text: `NEAR MISS +${bonus}`,
          sub: this.combo > 1 ? `${this.combo}× COMBO` : undefined,
          kind: this.combo > 1 ? 'combo' : 'nearmiss',
        });
      }

      if (t.car.root.position.z > 24) {
        this.scene.remove(t.car.root);
        this.traffic.splice(i, 1);
      }
    }

    // 7. Score accumulation
    this.score += computeScoreStep(this.speed, dt, this.isBoosting, this.combo);

    // 8. Dynamic Camera Mode Choreography (Chase / Wide / Hood)
    const speedNorm = Math.max(0, (this.speed - MIN_SPEED) / (BOOST_SPEED - MIN_SPEED));
    const jitterAmp = (this.isBoosting ? 0.055 : 0.018) * speedNorm;
    const jx = Math.sin(this.elapsedTime * 37.3) * jitterAmp;
    const jy = Math.cos(this.elapsedTime * 43.1) * jitterAmp;

    if (this.cameraMode === 'chase') {
      _camPos.set(
        this.playerX * 0.72 + jx,
        2.55 - (this.isBoosting ? 0.16 : 0) + jy,
        7.35 + (this.isBoosting ? 0.55 : 0)
      );
      _camTarget.set(this.playerX * 0.85, 0.95, -14);
      const targetFov = 54 + speedNorm * 22;
      this.camera.fov = expDamp(this.camera.fov, targetFov, 5, dt);
    } else if (this.cameraMode === 'wide') {
      _camPos.set(
        this.playerX * 0.58 + jx,
        4.35 + jy,
        10.2 + (this.isBoosting ? 0.8 : 0)
      );
      _camTarget.set(this.playerX * 0.65, 1.0, -18);
      const targetFov = 56 + speedNorm * 20;
      this.camera.fov = expDamp(this.camera.fov, targetFov, 5, dt);
    } else {
      // Hood / bumper realistic speed cam positioned cleanly ahead of headlight housings
      _camPos.set(this.playerX + jx * 0.5, 1.16 + jy * 0.5, -2.35);
      _camTarget.set(this.playerX - this.currentSteer * 1.6, 1.0, -34);
      const targetFov = 66 + speedNorm * 22;
      this.camera.fov = this.snapCamera ? targetFov : expDamp(this.camera.fov, targetFov, 5.5, dt);
    }

    if (this.snapCamera) {
      this.camera.position.copy(_camPos);
      this.camera.rotation.z = 0;
      this.snapCamera = false;
    } else {
      this.camera.position.x = expDamp(this.camera.position.x, _camPos.x, 10, dt);
      this.camera.position.y = expDamp(this.camera.position.y, _camPos.y, 10, dt);
      this.camera.position.z = expDamp(this.camera.position.z, _camPos.z, 10, dt);
    }
    this.camera.lookAt(_camTarget);
    // Subtle cornering bank feel
    this.camera.rotation.z = expDamp(this.camera.rotation.z, -this.currentSteer * 0.022, 8, dt);
    this.camera.updateProjectionMatrix();

    // 9. Update Particles & Audio
    this.updateParticles(dt);
    const { gear, rpmRatio } = computeGearAndRpm(this.speed);
    this.audio.update(true, rpmRatio, gear, speedNorm, this.isBoosting);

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
      const ratio = Math.max(0, (this.speed - 90) / (BOOST_SPEED - 90));
      this.domRefs.speedLines.style.opacity = String(Math.min(1, ratio * (this.isBoosting ? 1.0 : 0.55)));
    }

    // Throttled React state sync (~10Hz) for gear, combo integer, distance, nitro %
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.1) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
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
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (!this.contextLost) {
      this.stepSimulation(dt);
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
    this.env.dispose();
    this.pmremTex.dispose();
    this.shadowTex.dispose();
    this.smokeTex.dispose();
    this.carbonTex.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
