import { CAR_FINISHES } from '../game/rules';
import type { CarFinishId, RunStats, TimeOfDay } from '../game/types';

interface PauseModalProps {
  timeOfDay: TimeOfDay;
  carFinish: CarFinishId;
  onResume: () => void;
  onPhotoMode: () => void;
  onOpenGarage: () => void;
  onRestart: () => void;
  onTitle: () => void;
  onSelectTime: (tod: TimeOfDay) => void;
  onSelectFinish: (id: CarFinishId) => void;
}

const TIME_OPTIONS: { id: TimeOfDay; label: string }[] = [
  { id: 'golden', label: 'Sunset' },
  { id: 'daylight', label: 'Day' },
  { id: 'twilight', label: 'Twilight' },
];

export function PauseModal({
  timeOfDay,
  carFinish,
  onResume,
  onPhotoMode,
  onOpenGarage,
  onRestart,
  onTitle,
  onSelectTime,
  onSelectFinish,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Game Paused"
        className="w-full max-w-sm rounded-xl bg-[#11161f]/95 border border-white/15 p-6 shadow-2xl"
      >
        <h2 className="font-display text-2xl font-bold tracking-wider text-white">
          PAUSED
        </h2>

        <div className="mt-5 flex flex-col gap-4">
          {/* Sky Preset */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-300">Sky</span>
            <div className="flex gap-1 p-1 rounded-md bg-slate-900 border border-white/10">
              {TIME_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTime(t.id)}
                  className={`game-btn px-2.5 py-1 text-xs font-semibold rounded cursor-pointer whitespace-nowrap ${
                    timeOfDay === t.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Paint Swatches */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-300">Paint</span>
            <div className="flex items-center gap-2">
              {CAR_FINISHES.slice(0, 4).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-label={`Select ${f.label} paint`}
                  onClick={() => onSelectFinish(f.id)}
                  className={`game-btn w-6 h-6 rounded-full cursor-pointer border-2 ${
                    carFinish === f.id
                      ? 'border-amber-300 scale-110'
                      : 'border-white/25 hover:border-white/60'
                  }`}
                  style={{ backgroundColor: f.swatch }}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="game-btn w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-sm font-bold tracking-widest uppercase cursor-pointer"
          >
            Resume
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onOpenGarage}
              className="game-btn py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-amber-300 font-display text-xs font-semibold tracking-wider uppercase cursor-pointer"
            >
              Garage
            </button>
            <button
              type="button"
              onClick={onPhotoMode}
              className="game-btn py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-sky-300 font-display text-xs font-semibold tracking-wider uppercase cursor-pointer"
            >
              Photo Mode
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onRestart}
              className="game-btn py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-display text-xs font-semibold tracking-wider uppercase cursor-pointer"
            >
              Restart
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="game-btn py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-display text-xs font-semibold tracking-wider uppercase cursor-pointer"
            >
              Title
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface GameOverModalProps {
  stats: RunStats;
  claimableRewardsCount?: number;
  onRestart: () => void;
  onOpenGarage: () => void;
  onOpenRewards?: () => void;
  onTitle: () => void;
}

export function GameOverModal({
  stats,
  claimableRewardsCount = 0,
  onRestart,
  onOpenGarage,
  onOpenRewards,
  onTitle,
}: GameOverModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/65">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Run Complete"
        className="w-full max-w-md rounded-xl bg-[#11161f]/95 border border-white/15 p-6 shadow-2xl"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wider text-white">
            CRASH
          </h2>
          <div className="flex items-center gap-2">
            {stats.beatGhost && (
              <span className="font-display text-[11px] font-bold tracking-widest uppercase text-cyan-300">
                Ghost Beat
              </span>
            )}
            {stats.isNewBest && (
              <span className="font-display text-xs font-bold tracking-widest uppercase text-amber-300">
                New Best
              </span>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-3 py-4 border-y border-white/10">
          <div>
            <div className="text-[10px] uppercase tracking-[0.16em] text-slate-400 font-semibold">
              Score
            </div>
            <div className="font-display text-2xl font-bold text-white tabular-nums mt-0.5">
              {stats.score}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-[0.16em] text-slate-400 font-semibold">
              Earned
            </div>
            <div className="font-display text-2xl font-bold text-emerald-300 tabular-nums mt-0.5">
              +{stats.creditsEarned}
              <span className="text-[10px] font-sans ml-0.5">CR</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-[0.16em] text-slate-400 font-semibold">
              Distance
            </div>
            <div className="font-display text-2xl font-bold text-slate-100 tabular-nums mt-0.5">
              {stats.distanceKm.toFixed(2)}
              <span className="text-xs font-sans text-slate-400 ml-0.5">km</span>
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-slate-300">
          <span>
            Top Speed <strong className="text-white tabular-nums">{stats.topSpeedKmh} km/h</strong>
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>
            Misses <strong className="text-white tabular-nums">{stats.nearMisses}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>
            Missions <strong className="text-amber-300 tabular-nums">{stats.missionsCompleted}</strong>
          </span>
        </div>

        {onOpenRewards && claimableRewardsCount > 0 && (
          <button
            type="button"
            onClick={onOpenRewards}
            className="game-btn mt-4 w-full py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 font-display text-xs font-bold tracking-wider uppercase cursor-pointer"
          >
            {claimableRewardsCount} Reward{claimableRewardsCount > 1 ? 's' : ''} Ready to Claim
          </button>
        )}

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="game-btn flex-1 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-sm font-bold tracking-widest uppercase cursor-pointer"
          >
            Retry [R]
          </button>
          <button
            type="button"
            onClick={onOpenGarage}
            className="game-btn px-4 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-400/30 text-amber-300 font-display text-xs font-semibold tracking-wider uppercase cursor-pointer"
          >
            Garage
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="game-btn px-4 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-display text-xs font-semibold tracking-wider uppercase cursor-pointer"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
}
