import type { MutableRefObject } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Pause,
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
  onCycleCamera: () => void;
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
  onCycleCamera,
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

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Top-Left: Compact Race Telemetry */}
      <div className="absolute top-3 left-4 sm:top-4 sm:left-6 flex items-end gap-5">
        <div>
          <div className="text-[10px] uppercase tracking-[0.18em] text-amber-300/95 font-semibold hud-text-shadow">
            Score
          </div>
          <div
            ref={scoreRef}
            className="font-display text-3xl sm:text-4xl font-bold leading-none text-white tabular-nums hud-stroke"
          >
            {hud.score}
          </div>
        </div>

        <div className="pb-0.5">
          <div className="text-[10px] uppercase tracking-[0.16em] text-slate-200/80 font-medium hud-text-shadow">
            Best
          </div>
          <div className="font-display text-lg sm:text-xl font-semibold leading-none text-slate-100 tabular-nums hud-text-shadow">
            {hud.bestScore}
          </div>
        </div>

        <div className="pb-0.5">
          <div className="text-[10px] uppercase tracking-[0.16em] text-slate-200/80 font-medium hud-text-shadow">
            Dist
          </div>
          <div className="font-display text-lg sm:text-xl font-semibold leading-none text-slate-100 tabular-nums hud-text-shadow">
            {hud.distanceKm.toFixed(1)}
            <span className="text-[11px] font-sans ml-0.5 text-slate-300">km</span>
          </div>
        </div>

        {/* Live Combo Multiplier */}
        {hud.combo > 1 && (
          <div className="pb-0.5 min-w-[66px]">
            <div className="font-display text-xl font-bold leading-none text-amber-300 hud-stroke tabular-nums">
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

      {/* Top-Right: Compact Utility Square Buttons */}
      <div className="absolute top-3 right-4 sm:top-4 sm:right-6 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            onCycleCamera();
            e.currentTarget.blur();
          }}
          aria-label={`Switch camera view, current ${CAMERA_LABELS[hud.cameraMode]}`}
          title="Camera [C]"
          className="game-btn h-9 px-2.5 flex items-center gap-1.5 rounded-md bg-slate-950/75 border border-white/15 text-slate-100 hover:bg-slate-900/90 hover:border-amber-400/50 cursor-pointer"
        >
          <Camera className="w-4 h-4 text-amber-300" />
          <span className="text-[11px] font-semibold tracking-wide whitespace-nowrap">
            {CAMERA_LABELS[hud.cameraMode]}
          </span>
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
          className="game-btn w-9 h-9 flex items-center justify-center rounded-md bg-slate-950/75 border border-white/15 text-slate-100 hover:bg-slate-900/90 hover:border-amber-400/50 cursor-pointer"
        >
          {hud.muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-slate-100" />}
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
          className="game-btn w-9 h-9 flex items-center justify-center rounded-md bg-slate-950/75 border border-white/15 text-slate-100 hover:bg-slate-900/90 hover:border-amber-400/50 cursor-pointer"
        >
          <Pause className="w-4 h-4 text-slate-100" />
        </button>
      </div>

      {/* Center-Top Floating Near-Miss Callouts */}
      <div className="absolute top-[16%] left-1/2 -translate-x-1/2 flex flex-col items-center">
        {bonusPopups.map((p) => (
          <div
            key={p.id}
            className="animate-bonus-float text-center whitespace-nowrap"
          >
            <div className="font-display text-lg sm:text-xl font-bold tracking-wider text-amber-300 hud-stroke">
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

      {/* Bottom-Right: Automotive Speed, Gear, RPM & Nitro Cluster */}
      <div className="flex flex-col items-end gap-1 absolute bottom-24 right-4 lg:bottom-4 lg:right-6 min-w-[144px] sm:min-w-[172px]">
        <div className="flex items-end gap-2.5 sm:gap-3">
          {/* Live Gear Indicator */}
          <div className="flex flex-col items-center pb-0.5 sm:pb-1">
            <span className="text-[9px] uppercase tracking-[0.16em] text-slate-300 font-semibold hud-text-shadow">
              Gear
            </span>
            <span className="font-display text-xl sm:text-2xl font-bold leading-none text-amber-300 hud-stroke tabular-nums">
              {hud.gear}
            </span>
          </div>

          {/* Speedometer */}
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

        {/* RPM Tachometer Bar */}
        <div className="w-[138px] sm:w-[176px] h-1.5 bg-slate-950/75 rounded-sm overflow-hidden border border-white/15">
          <div
            ref={rpmBarRef}
            className="h-full origin-left bg-gradient-to-r from-slate-200 via-amber-400 to-red-500"
            style={{ transform: `scaleX(${hud.rpmRatio})` }}
          />
        </div>

        {/* Nitro Bar */}
        <div className="w-[138px] sm:w-[176px] flex flex-col gap-0.5 mt-0.5">
          <div className="flex justify-between text-[9px] sm:text-[10px] font-semibold tracking-[0.16em] uppercase hud-text-shadow">
            <span className={hud.isBoosting ? 'text-sky-300' : 'text-slate-200/90'}>
              Nitro
            </span>
            <span className="tabular-nums text-white">{hud.nitro}%</span>
          </div>
          <div className="w-full h-1.5 sm:h-2 bg-slate-950/75 rounded-sm overflow-hidden border border-white/15">
            <div
              ref={nitroBarRef}
              className="h-full origin-left bg-sky-400"
              style={{ transform: `scaleX(${hud.nitro / 100})` }}
            />
          </div>
        </div>
      </div>

      {/* Desktop One-Line Controls Hint */}
      <div className="desktop-controls-hint absolute bottom-4 left-6 flex items-center gap-3 text-[11px] font-medium text-slate-200/85 hud-text-shadow">
        <span>A / D Steer</span>
        <span aria-hidden="true" className="text-slate-400">·</span>
        <span>W / S Speed</span>
        <span aria-hidden="true" className="text-slate-400">·</span>
        <span>Space Nitro</span>
        <span aria-hidden="true" className="text-slate-400">·</span>
        <span>C Camera</span>
        <span aria-hidden="true" className="text-slate-400">·</span>
        <span>P Pause</span>
      </div>

      {/* Landscape Mobile Touch Controls */}
      <div className="touch-controls-bar absolute bottom-4 left-4 right-4 justify-between items-end pointer-events-none">
        <div className="flex gap-2.5 pointer-events-auto">
          <button
            type="button"
            aria-label="Steer Left"
            className="game-btn w-14 h-14 rounded-lg bg-slate-950/70 border border-white/20 flex items-center justify-center text-white"
            {...bindTouch('left')}
          >
            <ChevronLeft className="w-7 h-7" />
          </button>
          <button
            type="button"
            aria-label="Steer Right"
            className="game-btn w-14 h-14 rounded-lg bg-slate-950/70 border border-white/20 flex items-center justify-center text-white"
            {...bindTouch('right')}
          >
            <ChevronRight className="w-7 h-7" />
          </button>
        </div>

        <div className="flex items-end gap-2.5 pointer-events-auto">
          <button
            type="button"
            aria-label="Nitro Boost"
            className="game-btn h-12 px-3.5 rounded-lg bg-sky-600/80 border border-sky-300/40 flex items-center gap-1 text-white font-display text-xs font-semibold tracking-wider"
            {...bindTouch('boost')}
          >
            <Zap className="w-4 h-4" />
            NITRO
          </button>
          <button
            type="button"
            aria-label="Brake"
            className="game-btn w-13 h-13 rounded-lg bg-red-950/75 border border-red-400/35 flex items-center justify-center text-red-100 font-display text-xs font-semibold tracking-wider"
            {...bindTouch('down')}
          >
            BRK
          </button>
          <button
            type="button"
            aria-label="Accelerate"
            className="game-btn w-14 h-14 rounded-lg bg-slate-950/75 border border-amber-400/45 flex items-center justify-center text-amber-200 font-display text-xs font-semibold tracking-wider"
            {...bindTouch('up')}
          >
            GAS
          </button>
        </div>
      </div>
    </div>
  );
}
