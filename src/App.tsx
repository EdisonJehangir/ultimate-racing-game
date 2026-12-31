import { useEffect, useRef, useState } from 'react';
import { Gift, Maximize2, Minimize2, SlidersHorizontal, Smartphone, WifiOff, Wrench } from 'lucide-react';
import { GameHud } from './components/GameHud';
import { GameOverModal, PauseModal } from './components/GameOverlays';
import { GarageModal } from './components/GarageModal';
import { PhotoModeOverlay } from './components/PhotoModeOverlay';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RewardsModal } from './components/RewardsModal';
import { TitleEmblem } from './components/TitleEmblem';
import { createInitialDailyState } from './game/dailySystem';
import { ApexDriftEngine } from './game/engine';
import { DEFAULT_UPGRADES, PHOTO_FILTERS, STARTING_CREDITS } from './game/progression';
import { CAR_FINISHES } from './game/rules';
import { DEFAULT_CUSTOMIZATION } from './game/storage';
import type { BonusPopupEvent, CarFinishId, HudSnapshot, TimeOfDay, WeatherType } from './game/types';
import { useLandscapeLock } from './hooks/useLandscapeLock';
import { usePWAInstall } from './hooks/usePWAInstall';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  bestScore: 0,
  credits: STARTING_CREDITS,
  speedKmh: 0,
  gear: 1,
  rpmRatio: 0.2,
  nitro: 100,
  isBoosting: false,
  distanceKm: 0,
  combo: 1,
  comboTimerRatio: 0,
  nearMisses: 0,
  cameraMode: 'chase',
  timeOfDay: 'golden',
  weather: 'clear',
  checkpoint: 0,
  inExpressLane: false,
  carFinish: 'rosso',
  customization: { ...DEFAULT_CUSTOMIZATION },
  upgrades: { ...DEFAULT_UPGRADES },
  activeMission: null,
  ghostEnabled: true,
  hasGhost: false,
  ghostDeltaMeters: null,
  photoFilter: 'natural',
  leaderboard: [],
  dailyState: createInitialDailyState(),
  claimableRewardsCount: 1,
  muted: false,
  runStats: null,
};

const TIME_PRESETS: { id: TimeOfDay; label: string }[] = [
  { id: 'golden', label: 'Sunset' },
  { id: 'daylight', label: 'Day' },
  { id: 'twilight', label: 'Twilight' },
];

const WEATHER_PRESETS: { id: WeatherType; label: string }[] = [
  { id: 'clear', label: 'Clear' },
  { id: 'rain', label: 'Rain' },
  { id: 'storm', label: 'Storm' },
];

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApexDriftEngine | null>(null);

  // Direct DOM refs mutated inside engine loop for zero-rerender 60Hz gauges
  const speedRef = useRef<HTMLSpanElement | null>(null);
  const scoreRef = useRef<HTMLDivElement | null>(null);
  const nitroBarRef = useRef<HTMLDivElement | null>(null);
  const rpmBarRef = useRef<HTMLDivElement | null>(null);
  const comboBarRef = useRef<HTMLDivElement | null>(null);
  const speedLinesRef = useRef<HTMLDivElement | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [bonusPopups, setBonusPopups] = useState<BonusPopupEvent[]>([]);
  const [crashFlash, setCrashFlash] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [rewardsOpen, setRewardsOpen] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const { isFullscreen, enterLandscapeFullscreen, toggleFullscreen } = useLandscapeLock();
  const { isOnline } = usePWAInstall();

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    let engine: ApexDriftEngine | null = null;
    try {
      engine = new ApexDriftEngine(
        container,
        {
          onHudUpdate: (snapshot) => setHud(snapshot),
          onBonusPopup: (evt) => {
            setBonusPopups((prev) => [...prev.slice(-2), evt]);
            window.setTimeout(() => {
              setBonusPopups((prev) => prev.filter((item) => item.id !== evt.id));
            }, 980);
          },
          onCrashFlash: () => {
            setCrashFlash(true);
            window.setTimeout(() => setCrashFlash(false), 260);
          },
          onWebglError: (msg) => setWebglError(msg),
        },
        autostart
      );
      engine.setDirectDomRefs({
        speedVal: speedRef.current,
        scoreVal: scoreRef.current,
        nitroBar: nitroBarRef.current,
        rpmBar: rpmBarRef.current,
        comboBar: comboBarRef.current,
        speedLines: speedLinesRef.current,
        minimapCanvas: minimapCanvasRef.current,
      });
      engineRef.current = engine;
    } catch {
      // Error surfaced via onWebglError
    }

    return () => {
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  // Re-bind dynamic DOM refs whenever HUD mounts/unmounts across phases
  useEffect(() => {
    engineRef.current?.setDirectDomRefs({
      speedVal: speedRef.current,
      scoreVal: scoreRef.current,
      nitroBar: nitroBarRef.current,
      rpmBar: rpmBarRef.current,
      comboBar: comboBarRef.current,
      speedLines: speedLinesRef.current,
      minimapCanvas: minimapCanvasRef.current,
    });
  }, [hud.phase, hud.combo]);

  const handleSelectFinish = (id: CarFinishId) => engineRef.current?.setCarFinish(id);
  const handleSelectTime = (tod: TimeOfDay) => engineRef.current?.setTimeOfDay(tod);
  const handleSelectWeather = (w: WeatherType) => engineRef.current?.setWeather(w);

  const activePhotoCss =
    hud.phase === 'photo'
      ? PHOTO_FILTERS.find((f) => f.id === hud.photoFilter)?.css ?? 'none'
      : 'none';

  const handleSavePhoto = () => {
    const dataUrl = engineRef.current?.capturePhoto();
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `apex-drift-${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0d121a]">
      {/* Dedicated Three.js Canvas Mount */}
      <div
        ref={mountRef}
        data-testid="game-canvas-mount"
        className="absolute inset-0 w-full h-full"
        style={activePhotoCss !== 'none' ? { filter: activePhotoCss } : undefined}
      />

      {/* Subtle High-Speed Peripheral Vignette & Edge Motion Streaks */}
      <div
        ref={speedLinesRef}
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-150"
        style={{
          background:
            'radial-gradient(circle at center, transparent 54%, rgba(255, 224, 178, 0.12) 82%, rgba(15, 23, 42, 0.45) 100%)',
        }}
      >
        <svg
          className="w-full h-full opacity-35"
          viewBox="0 0 1280 720"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <g stroke="rgba(248, 250, 252, 0.72)" strokeLinecap="round">
            <line x1="0" y1="68" x2="175" y2="148" strokeWidth="1.6" />
            <line x1="0" y1="210" x2="132" y2="236" strokeWidth="1.2" />
            <line x1="0" y1="490" x2="155" y2="465" strokeWidth="1.4" />
            <line x1="0" y1="648" x2="210" y2="565" strokeWidth="1.8" />
            <line x1="1280" y1="74" x2="1095" y2="154" strokeWidth="1.6" />
            <line x1="1280" y1="226" x2="1142" y2="248" strokeWidth="1.2" />
            <line x1="1280" y1="504" x2="1125" y2="472" strokeWidth="1.4" />
            <line x1="1280" y1="652" x2="1072" y2="568" strokeWidth="1.8" />
          </g>
        </svg>
      </div>

      {/* Impact Red Flash */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          backgroundColor: 'rgba(185, 28, 28, 0.42)',
          opacity: crashFlash ? 1 : 0,
        }}
      />

      {/* WebGL Error Fallback */}
      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d121a] p-6 text-center">
          <div className="max-w-sm rounded-xl bg-slate-900 border border-white/15 p-6">
            <h1 className="font-display text-xl font-bold text-white">Graphics Unavailable</h1>
            <p className="mt-2 text-sm text-slate-300">{webglError}</p>
          </div>
        </div>
      )}

      {/* Title Screen Overlay — Asymmetric Negative-Space Placement (Unobstructed Hero Car & Highway) */}
      {hud.phase === 'title' && !webglError && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between safe-pad-screen sm:p-10 md:p-12">
          {/* Calm Top-Left Sky Zone: Emblem + Primary CTA */}
          <div className="flex items-start justify-between gap-4 w-full">
            <div className="flex flex-col items-start gap-3.5 sm:gap-4 max-w-2xl pointer-events-auto">
              <TitleEmblem />

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  data-start="true"
                  onClick={() => {
                    setGarageOpen(false);
                    setRewardsOpen(false);
                    void enterLandscapeFullscreen(false);
                    engineRef.current?.startGame();
                  }}
                  className="game-btn px-7 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-base font-bold tracking-[0.14em] uppercase shadow-lg shadow-black/35 cursor-pointer whitespace-nowrap"
                >
                  Start Drive
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRewardsOpen(false);
                    setGarageOpen(true);
                  }}
                  className="game-btn px-4 py-3 rounded-lg bg-slate-950/75 hover:bg-slate-900 border border-white/20 text-white font-display text-xs font-bold tracking-[0.12em] uppercase flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Wrench className="w-3.5 h-3.5 text-amber-300" />
                  <span>Garage</span>
                  <span className="text-amber-300 tabular-nums ml-0.5">{hud.credits}</span>
                </button>

                <button
                  type="button"
                  data-testid="open-rewards-btn"
                  onClick={() => {
                    setGarageOpen(false);
                    engineRef.current?.syncDailyDay();
                    setRewardsOpen(true);
                  }}
                  className="game-btn relative px-4 py-3 rounded-lg bg-slate-950/75 hover:bg-slate-900 border border-amber-400/35 text-white font-display text-xs font-bold tracking-[0.12em] uppercase flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Gift className="w-3.5 h-3.5 text-amber-300" />
                  <span>Rewards</span>
                  {hud.claimableRewardsCount > 0 && (
                    <span
                      data-testid="rewards-badge"
                      className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold leading-[18px] text-center tabular-nums"
                    >
                      {hud.claimableRewardsCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setGarageOpen(false);
                    setRewardsOpen(false);
                    engineRef.current?.enterPhotoMode();
                  }}
                  aria-label="Open photo mode"
                  title="Photo Mode [V]"
                  className="game-btn h-11 w-11 rounded-lg bg-slate-950/75 hover:bg-slate-900 border border-white/20 text-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4 text-sky-300" />
                </button>
              </div>

            {/* Subtle Car Finish & Atmosphere Controls */}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <div className="flex items-center gap-2" role="group" aria-label="Car Paint Finish">
                {CAR_FINISHES.slice(0, 4).map((finish, idx) => (
                  <button
                    key={finish.id}
                    type="button"
                    aria-label={`${finish.label} finish`}
                    title={finish.label}
                    onClick={() => handleSelectFinish(finish.id)}
                    className={`game-btn w-6 h-6 rounded-full cursor-pointer border-2 shadow-sm ${
                      hud.carFinish === finish.id
                        ? 'border-white scale-115'
                        : 'border-white/35 hover:border-white/80'
                    }`}
                    style={{
                      backgroundColor: finish.swatch,
                      ...(idx === 0 ? { fontFamily: 'Georgia' } : {}),
                    }}
                  />
                ))}
              </div>

              <span aria-hidden="true" className="h-4 w-px bg-white/30" />

              <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-950/60 border border-white/15" role="group" aria-label="Time of Day">
                {TIME_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectTime(preset.id)}
                    className={`game-btn px-2.5 py-1 rounded text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      hud.timeOfDay === preset.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-100 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-950/60 border border-white/15" role="group" aria-label="Weather Condition">
                {WEATHER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectWeather(preset.id)}
                    className={`game-btn px-2.5 py-1 rounded text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      hud.weather === preset.id
                        ? 'bg-sky-400 text-slate-950'
                        : 'text-slate-100 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              </div>
            </div>

            {/* Top-Right: Android Install App & Landscape Fullscreen Action */}
            <div className="flex items-center gap-2 pointer-events-auto">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => {
                  void toggleFullscreen();
                }}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter landscape fullscreen'}
                title="Landscape Fullscreen"
                className="game-btn h-8 px-2.5 flex items-center gap-1.5 rounded-md bg-slate-950/65 border border-white/15 text-slate-100 hover:bg-slate-900/90 hover:border-amber-400/50 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5 text-amber-300" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 text-amber-300" />
                )}
                <span className="hidden sm:inline">{isFullscreen ? 'Exit Full' : 'Fullscreen'}</span>
              </button>
            </div>
          </div>

          {/* Bottom Safe Margin: Flat Single-Line Control Hint */}
          <div className="flex items-center justify-between gap-4">
            <p className="desktop-controls-hint text-xs font-medium text-slate-100/85 hud-text-shadow">
              A/D or ←/→ Steer · W/S Speed · Space Nitro · C Camera · P Pause
            </p>
            <p className="touch-controls-bar text-[11px] font-medium text-slate-100/90 hud-text-shadow">
              Android Landscape Mode · Multi-touch Steering &amp; Pedals
            </p>
          </div>
        </div>
      )}

      {/* Active Gameplay HUD */}
      {hud.phase === 'playing' && !webglError && (
        <GameHud
          hud={hud}
          bonusPopups={bonusPopups}
          speedRef={speedRef}
          scoreRef={scoreRef}
          nitroBarRef={nitroBarRef}
          rpmBarRef={rpmBarRef}
          comboBarRef={comboBarRef}
          minimapCanvasRef={minimapCanvasRef}
          onCycleCamera={() => engineRef.current?.cycleCameraMode()}
          onInstantRestart={() => engineRef.current?.startGame()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onPause={() => engineRef.current?.pauseGame()}
          onTouchInput={(key, active) => engineRef.current?.setTouchInput(key, active)}
        />
      )}

      {/* Photo Mode Overlay */}
      {hud.phase === 'photo' && !webglError && (
        <PhotoModeOverlay
          photoFilter={hud.photoFilter}
          timeOfDay={hud.timeOfDay}
          weather={hud.weather}
          onOrbit={(dy, dp, dz) => engineRef.current?.adjustPhotoOrbit(dy, dp, dz)}
          onSelectFilter={(f) => engineRef.current?.setPhotoFilter(f)}
          onSelectTime={handleSelectTime}
          onSelectWeather={handleSelectWeather}
          onSaveShot={handleSavePhoto}
          onExit={() => engineRef.current?.exitPhotoMode()}
        />
      )}

      {/* Pause Modal */}
      {hud.phase === 'paused' && !garageOpen && !rewardsOpen && (
        <PauseModal
          timeOfDay={hud.timeOfDay}
          carFinish={hud.carFinish}
          onResume={() => engineRef.current?.resumeGame()}
          onPhotoMode={() => engineRef.current?.enterPhotoMode()}
          onOpenGarage={() => setGarageOpen(true)}
          onRestart={() => engineRef.current?.startGame()}
          onTitle={() => engineRef.current?.goToTitle()}
          onSelectTime={handleSelectTime}
          onSelectFinish={handleSelectFinish}
        />
      )}

      {/* Game Over Modal */}
      {hud.phase === 'gameover' && hud.runStats && !garageOpen && !rewardsOpen && (
        <GameOverModal
          stats={hud.runStats}
          claimableRewardsCount={hud.claimableRewardsCount}
          onRestart={() => engineRef.current?.startGame()}
          onOpenGarage={() => setGarageOpen(true)}
          onOpenRewards={() => {
            engineRef.current?.syncDailyDay();
            setRewardsOpen(true);
          }}
          onTitle={() => engineRef.current?.goToTitle()}
        />
      )}

      {/* Garage Drawer (Upgrades, Style, Ghost & Personal Leaderboard) */}
      {garageOpen && (
        <GarageModal
          credits={hud.credits}
          upgrades={hud.upgrades}
          customization={hud.customization}
          ghostEnabled={hud.ghostEnabled}
          hasGhost={hud.hasGhost}
          leaderboard={hud.leaderboard}
          onClose={() => setGarageOpen(false)}
          onBuyUpgrade={(key) => engineRef.current?.buyUpgrade(key)}
          onUpdateCustomization={(patch) => engineRef.current?.setCustomization(patch)}
          onToggleGhost={(enabled) => engineRef.current?.setGhostEnabled(enabled)}
        />
      )}

      {/* Daily Rewards & Rotating Challenges Modal */}
      {rewardsOpen && (
        <RewardsModal
          credits={hud.credits}
          dailyState={hud.dailyState}
          onClose={() => setRewardsOpen(false)}
          onClaimDaily={() => engineRef.current?.claimDailyLoginReward() ?? 0}
          onClaimChallenge={(id) => engineRef.current?.claimChallenge(id) ?? 0}
          onClaimSweep={() => engineRef.current?.claimDailySweepBonus() ?? 0}
          onRotateChallenges={() => engineRef.current?.rotateChallenges() ?? false}
        />
      )}

      {/* Subtle Offline Connectivity Indicator */}
      {!isOnline && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1 text-xs font-bold text-slate-950 shadow-lg">
          <WifiOff className="w-3.5 h-3.5" />
          Offline Mode — Ready to Drive
        </div>
      )}

      {/* Fullscreen Rotate-to-Landscape Overlay shown strictly on narrow portrait mobile screens */}
      <div className="portrait-rotate-overlay fixed inset-0 z-50 flex-col items-center justify-center bg-[#0d121a]/95 p-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center mb-5">
          <Smartphone className="w-8 h-8 text-amber-400 animate-phone-rotate" />
        </div>
        <h2 className="font-display text-2xl font-bold tracking-wide text-white uppercase">
          Rotate to Landscape
        </h2>
        <p className="mt-2 max-w-xs text-sm text-slate-300 leading-relaxed">
          Turn your Android phone sideways for full-screen widescreen highway racing and thumb controls.
        </p>
        <button
          type="button"
          onClick={() => {
            void enterLandscapeFullscreen(true);
          }}
          className="game-btn mt-6 px-6 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-sm font-bold tracking-[0.12em] uppercase cursor-pointer"
        >
          Lock Landscape
        </button>
      </div>
    </main>
  );
}
