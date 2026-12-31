import type { MutableRefObject } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { BonusPopupEvent, CameraMode, HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  bonusPopups: BonusPopupEvent[];
  speedRef: MutableRefObject<HTMLSpanElement | null>;
  scoreRef: MutableRefObject<HTMLDivElement | null>;
  nitroBarRef: MutableRefObject<HTMLDivElement | null>;
  rpmBarRef: MutableRefObject<HTMLDivElement | null>;
  comboBarRef: MutableRefObject<HTMLDivElement | null>;
  minimapCanvasRef: MutableRefObject<HTMLCanvasElement | null>;
  onCycleCamera: () => void;
  onInstantRestart: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onTouchInput: (key: 'left' | 'right' | 'up' | 'down' | 'boost', active: boolean) => void;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  wide: 'Wide',
  hood: 'Hood',
};

export function GameHud({
  hud,
  bonusPopups,
  speedRef,
  scoreRef,
  nitroBarRef,
  rpmBarRef,
  comboBarRef,
  minimapCanvasRef,
  onCycleCamera,
  onInstantRestart,
  onToggleMute,
  onPause,
  onTouchInput,
}: GameHudProps) {
  const bindTouch = (key: 'left' | 'right' | 'up' | 'down' | 'boost') => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      onTouchInput(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onTouchInput(key, false);
    },
    onPointerCancel: () => onTouchInput(key, false),
  });

  // Live position vs ghost (1ST when ahead or solo best run, 2ND when trailing ghost)
  const ghostPos =
    hud.ghostEnabled && hud.hasGhost && hud.ghostDeltaMeters !== null
      ? hud.ghostDeltaMeters > 0
        ? '2ND'
        : '1ST'
      : null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Top-Left: Ultra-Clean Position / Score & Mission Timer Only */}
      <div
        className="absolute top-3.5 left-4 sm:top-4 sm:left-6 flex flex-col gap-1.5"
        style={{ paddingLeft: 'env(safe-area-inset-left)', paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="flex items-end gap-4">
          {ghostPos && (
            <div className="pb-0.5">
              <div className="text-[9px] uppercase tracking-[0.18em] text-cyan-300 font-semibold hud-text-shadow">
                Pos
              </div>
              <div
                className={`font-display text-2xl sm:text-3xl font-bold leading-none tabular-nums hud-stroke ${
                  ghostPos === '1ST' ? 'text-amber-300' : 'text-cyan-200'
                }`}
              >
                {ghostPos}
              </div>
            </div>
          )}

          <div>
            <div className="text-[9px] uppercase tracking-[0.18em] text-amber-300/95 font-semibold hud-text-shadow">
              Score
            </div>
            <div
              ref={scoreRef}
              className="font-display text-2xl sm:text-3xl font-bold leading-none text-white tabular-nums hud-stroke"
            >
              {hud.score}
            </div>
          </div>

          {hud.combo > 1 && (
            <div className="pb-0.5 min-w-[52px]">
              <div className="font-display text-lg font-bold leading-none text-amber-300 hud-stroke tabular-nums">
                {hud.combo}×
              </div>
              <div className="w-full h-1 mt-1 bg-slate-950/65 rounded-sm overflow-hidden">
                <div
                  ref={comboBarRef}
                  className="h-full bg-amber-400 origin-left"
                  style={{ transform: `scaleX(${hud.comboTimerRatio})` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Minimal Mission Timer Bar */}
        {hud.activeMission && (
          <div className="w-[152px] sm:w-[178px]">
            <div className="flex items-baseline justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.12em] hud-text-shadow">
              <span className="text-slate-100 truncate">
                {hud.activeMission.objective}
              </span>
              <span className="text-amber-300 tabular-nums shrink-0">
                {hud.activeMission.timeLeft.toFixed(0)}s
              </span>
            </div>
            <div className="w-full h-1 mt-0.5 rounded-sm bg-slate-950/70 overflow-hidden">
              <div
                className="h-full bg-amber-400 origin-left transition-transform duration-100"
                style={{
                  transform: `scaleX(${Math.min(1, hud.activeMission.progress / Math.max(0.01, hud.activeMission.target))})`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Top-Right: Minimal Icon-Only Quick Controls (Instant Retry, Camera, Audio, Pause) */}
      <div
        className="absolute top-3.5 right-4 sm:top-4 sm:right-6 flex items-center gap-1.5 pointer-events-auto"
        style={{ paddingRight: 'env(safe-area-inset-right)', paddingTop: 'env(safe-area-inset-top)' }}
      >
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            onInstantRestart();
            e.currentTarget.blur();
          }}
          aria-label="Instant retry"
          title="Instant Retry [R]"
          className="game-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-md bg-slate-950/70 border border-white/15 text-amber-300 hover:bg-slate-900/90 hover:border-amber-400/50 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            onCycleCamera();
            e.currentTarget.blur();
          }}
          aria-label={`Switch camera view, current ${CAMERA_LABELS[hud.cameraMode]}`}
          title={`Camera: ${CAMERA_LABELS[hud.cameraMode]} [C]`}
          className="game-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-md bg-slate-950/70 border border-white/15 text-slate-100 hover:bg-slate-900/90 hover:border-amber-400/50 cursor-pointer"
        >
          <Camera className="w-4 h-4" />
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            onToggleMute();
            e.currentTarget.blur();
          }}
          aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
          title="Audio [M]"
          className="game-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-md bg-slate-950/70 border border-white/15 text-slate-100 hover:bg-slate-900/90 hover:border-amber-400/50 cursor-pointer"
        >
          {hud.muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4" />}
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            onPause();
            e.currentTarget.blur();
          }}
          aria-label="Pause game"
          title="Pause [P]"
          className="game-btn w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-md bg-slate-950/70 border border-white/15 text-slate-100 hover:bg-slate-900/90 hover:border-amber-400/50 cursor-pointer"
        >
          <Pause className="w-4 h-4" />
        </button>
      </div>

      {/* Center-Top Floating Event Callouts */}
      <div className="absolute top-[15%] left-1/2 -translate-x-1/2 flex flex-col items-center">
        {bonusPopups.map((p) => (
          <div key={p.id} className="animate-bonus-float text-center whitespace-nowrap">
            <div
              className={`font-display text-lg sm:text-xl font-bold tracking-wider hud-stroke ${
                p.kind === 'drift' || p.kind === 'shortcut'
                  ? 'text-sky-300'
                  : p.kind === 'checkpoint' || p.kind === 'airtime' || p.kind === 'mission'
                  ? 'text-emerald-300'
                  : 'text-amber-300'
              }`}
            >
              {p.text}
            </div>
            {p.sub && (
              <div className="text-[11px] font-bold tracking-[0.2em] text-white hud-text-shadow">
                {p.sub}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Bottom-Left: Sleek Live Highway Radar Minimap */}
      <div
        className="absolute bottom-24 left-4 lg:bottom-5 lg:left-6 flex flex-col items-start gap-1"
        style={{ paddingLeft: 'env(safe-area-inset-left)', paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="rounded-lg overflow-hidden border border-white/20 shadow-lg bg-slate-950/60">
          <canvas
            ref={minimapCanvasRef}
            width={62}
            height={112}
            aria-label="Highway Radar Minimap"
            className="block w-[58px] h-[104px] sm:w-[66px] sm:h-[118px]"
          />
        </div>
        <div className="text-[9px] font-bold tracking-[0.14em] uppercase text-slate-200/80 tabular-nums hud-text-shadow pl-0.5">
          {hud.distanceKm.toFixed(1)} KM
        </div>
      </div>

      {/* Bottom-Right: Clean Speed, Gear & Boost Cluster Only */}
      <div
        className="flex flex-col items-end gap-1 absolute bottom-24 right-4 lg:bottom-5 lg:right-6 min-w-[138px] sm:min-w-[168px]"
        style={{ paddingRight: 'env(safe-area-inset-right)', paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex items-end gap-2.5 sm:gap-3">
          <div className="flex flex-col items-center pb-0.5 sm:pb-1">
            <span className="text-[9px] uppercase tracking-[0.16em] text-slate-300 font-semibold hud-text-shadow">
              G
            </span>
            <span className="font-display text-xl sm:text-2xl font-bold leading-none text-amber-300 hud-stroke tabular-nums">
              {hud.gear}
            </span>
          </div>

          <div className="flex items-baseline gap-1 sm:gap-1.5">
            <span
              ref={speedRef}
              className="font-display text-3xl sm:text-5xl font-bold leading-none text-white tabular-nums hud-stroke"
            >
              {hud.speedKmh}
            </span>
            <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-slate-200 hud-text-shadow">
              KM/H
            </span>
          </div>
        </div>

        {/* RPM Hairline */}
        <div className="w-[136px] sm:w-[172px] h-1 bg-slate-950/75 rounded-sm overflow-hidden">
          <div
            ref={rpmBarRef}
            className="h-full origin-left bg-gradient-to-r from-slate-200 via-amber-400 to-red-500"
            style={{ transform: `scaleX(${hud.rpmRatio})` }}
          />
        </div>

        {/* Boost / Nitro Bar */}
        <div className="w-[136px] sm:w-[172px] h-1.5 sm:h-2 bg-slate-950/75 rounded-sm overflow-hidden border border-white/15">
          <div
            ref={nitroBarRef}
            className={`h-full origin-left ${hud.isBoosting ? 'bg-sky-300' : 'bg-sky-400'}`}
            style={{ transform: `scaleX(${hud.nitro / 100})` }}
          />
        </div>
      </div>

      {/* Landscape Android Touch Controls */}
      <div className="touch-controls-bar absolute bottom-3.5 left-4 right-4 justify-between items-end pointer-events-none">
        <div className="flex gap-3 pointer-events-auto">
          <button
            type="button"
            aria-label="Steer Left"
            className="game-btn w-16 h-16 rounded-xl bg-slate-950/70 border border-white/25 active:bg-amber-500/40 active:border-amber-300 flex items-center justify-center text-white touch-none"
            {...bindTouch('left')}
          >
            <ChevronLeft className="w-8 h-8" />
          </button>
          <button
            type="button"
            aria-label="Steer Right"
            className="game-btn w-16 h-16 rounded-xl bg-slate-950/70 border border-white/25 active:bg-amber-500/40 active:border-amber-300 flex items-center justify-center text-white touch-none"
            {...bindTouch('right')}
          >
            <ChevronRight className="w-8 h-8" />
          </button>
        </div>

        <div className="flex items-end gap-2.5 pointer-events-auto">
          <button
            type="button"
            aria-label="Nitro Boost"
            className="game-btn h-13 px-3.5 rounded-xl bg-sky-600/80 border border-sky-300/45 active:bg-sky-400/90 flex items-center gap-1 text-white font-display text-xs font-bold tracking-wider touch-none"
            {...bindTouch('boost')}
          >
            <Zap className="w-4 h-4" />
            NITRO
          </button>
          <button
            type="button"
            aria-label="Brake"
            className="game-btn w-14 h-14 rounded-xl bg-red-950/80 border border-red-400/45 active:bg-red-600/75 flex items-center justify-center text-red-100 font-display text-xs font-bold tracking-wider touch-none"
            {...bindTouch('down')}
          >
            BRK
          </button>
          <button
            type="button"
            aria-label="Accelerate"
            className="game-btn w-16 h-16 rounded-xl bg-slate-950/80 border border-amber-400/55 active:bg-amber-500/70 active:text-slate-950 flex items-center justify-center text-amber-200 font-display text-sm font-bold tracking-wider touch-none"
            {...bindTouch('up')}
          >
            GAS
          </button>
        </div>
      </div>
    </div>
  );
}
