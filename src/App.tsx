import { useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { GameHud } from './components/GameHud';
import { GameOverModal, PauseModal } from './components/GameOverlays';
import { TitleEmblem } from './components/TitleEmblem';
import { ApexDriftEngine } from './game/engine';
import { CAR_FINISHES } from './game/rules';
import type { BonusPopupEvent, CarFinishId, HudSnapshot, TimeOfDay } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  bestScore: 0,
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
  carFinish: 'rosso',
  muted: false,
  runStats: null,
};

const TIME_PRESETS: { id: TimeOfDay; label: string }[] = [
  { id: 'golden', label: 'Sunset' },
  { id: 'daylight', label: 'Day' },
  { id: 'twilight', label: 'Twilight' },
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

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [bonusPopups, setBonusPopups] = useState<BonusPopupEvent[]>([]);
  const [crashFlash, setCrashFlash] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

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
    });
  }, [hud.phase, hud.combo]);

  const handleSelectFinish = (id: CarFinishId) => engineRef.current?.setCarFinish(id);
  const handleSelectTime = (tod: TimeOfDay) => engineRef.current?.setTimeOfDay(tod);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0d121a]">
      {/* Dedicated Three.js Canvas Mount */}
      <div
        ref={mountRef}
        data-testid="game-canvas-mount"
        className="absolute inset-0 w-full h-full"
      />

      {/* Subtle High-Speed Peripheral Vignette */}
      <div
        ref={speedLinesRef}
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-150"
        style={{
          background:
            'radial-gradient(circle at center, transparent 52%, rgba(255, 224, 178, 0.1) 82%, rgba(15, 23, 42, 0.42) 100%)',
        }}
      />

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
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 sm:p-10 md:p-12">
          {/* Calm Top-Left Sky Zone: Emblem + Primary CTA */}
          <div className="flex flex-col items-start gap-5 max-w-md pointer-events-auto">
            <TitleEmblem />

            <div className="flex items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={() => engineRef.current?.startGame()}
                className="game-btn px-8 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-base font-bold tracking-[0.14em] uppercase shadow-lg shadow-black/35 cursor-pointer whitespace-nowrap"
              >
                Start Drive
              </button>

              {hud.bestScore > 0 && (
                <div className="pl-2">
                  <div className="text-[10px] uppercase tracking-[0.16em] text-slate-200/80 hud-text-shadow">
                    Best
                  </div>
                  <div className="font-display text-lg font-bold text-white tabular-nums hud-text-shadow leading-tight">
                    {hud.bestScore}
                  </div>
                </div>
              )}
            </div>

            {/* Subtle Car Finish & Atmosphere Controls */}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <div className="flex items-center gap-2" role="group" aria-label="Car Paint Finish">
                {CAR_FINISHES.map((finish, idx) => (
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
            </div>
          </div>

          {/* Bottom Safe Margin: Flat Single-Line Control Hint */}
          <div className="flex items-center justify-between gap-4">
            <p className="text-xs font-medium text-slate-100/85 hud-text-shadow">
              A/D or ←/→ Steer · W/S Speed · Space Nitro · C Camera · P Pause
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
          onCycleCamera={() => engineRef.current?.cycleCameraMode()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onPause={() => engineRef.current?.pauseGame()}
          onTouchInput={(key, active) => engineRef.current?.setTouchInput(key, active)}
        />
      )}

      {/* Pause Modal */}
      {hud.phase === 'paused' && (
        <PauseModal
          timeOfDay={hud.timeOfDay}
          carFinish={hud.carFinish}
          onResume={() => engineRef.current?.resumeGame()}
          onRestart={() => engineRef.current?.startGame()}
          onTitle={() => engineRef.current?.goToTitle()}
          onSelectTime={handleSelectTime}
          onSelectFinish={handleSelectFinish}
        />
      )}

      {/* Game Over Modal */}
      {hud.phase === 'gameover' && hud.runStats && (
        <GameOverModal
          stats={hud.runStats}
          onRestart={() => engineRef.current?.startGame()}
          onTitle={() => engineRef.current?.goToTitle()}
        />
      )}

      {/* Subtle Non-Blocking Portrait Hint on Very Narrow Portrait Phones */}
      <div className="portrait-hint fixed bottom-3 left-1/2 -translate-x-1/2 z-40 pointer-events-none flex sm:hidden items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/85 border border-white/15 text-[11px] font-medium text-slate-100 whitespace-nowrap">
        <RotateCw className="w-3.5 h-3.5 text-amber-300" />
        Best played in landscape
      </div>
    </main>
  );
}
