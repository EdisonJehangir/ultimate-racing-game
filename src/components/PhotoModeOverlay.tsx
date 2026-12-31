import { useRef } from 'react';
import { Camera, Download, X, ZoomIn, ZoomOut } from 'lucide-react';
import { PHOTO_FILTERS } from '../game/progression';
import type { PhotoFilterId, TimeOfDay, WeatherType } from '../game/types';

interface PhotoModeOverlayProps {
  photoFilter: PhotoFilterId;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  onOrbit: (dYaw: number, dPitch: number, dZoom: number) => void;
  onSelectFilter: (filter: PhotoFilterId) => void;
  onSelectTime: (tod: TimeOfDay) => void;
  onSelectWeather: (w: WeatherType) => void;
  onSaveShot: () => void;
  onExit: () => void;
}

const TIME_OPTS: { id: TimeOfDay; label: string }[] = [
  { id: 'golden', label: 'Sunset' },
  { id: 'daylight', label: 'Day' },
  { id: 'twilight', label: 'Twilight' },
];

const WEATHER_OPTS: { id: WeatherType; label: string }[] = [
  { id: 'clear', label: 'Clear' },
  { id: 'rain', label: 'Rain' },
  { id: 'storm', label: 'Storm' },
];

export function PhotoModeOverlay({
  photoFilter,
  timeOfDay,
  weather,
  onOrbit,
  onSelectFilter,
  onSelectTime,
  onSelectWeather,
  onSaveShot,
  onExit,
}: PhotoModeOverlayProps) {
  const dragRef = useRef<{ x: number; y: number } | null>(null);

  return (
    <div
      className="fixed inset-0 z-30 select-none flex flex-col justify-between p-4"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        dragRef.current = { x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!dragRef.current) return;
        const dx = e.clientX - dragRef.current.x;
        const dy = e.clientY - dragRef.current.y;
        dragRef.current = { x: e.clientX, y: e.clientY };
        onOrbit(-dx * 0.008, dy * 0.005, 0);
      }}
      onPointerUp={() => {
        dragRef.current = null;
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
      onWheel={(e) => {
        onOrbit(0, 0, Math.sign(e.deltaY) * 0.45);
      }}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-slate-950/75 border border-white/15">
          <Camera className="w-4 h-4 text-amber-300" />
          <span className="font-display text-xs font-bold uppercase tracking-[0.16em] text-white">
            Photo Mode
          </span>
          <span className="hidden sm:inline text-[11px] text-slate-300 pl-1">
            Drag to orbit · Scroll to zoom
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSaveShot}
            className="game-btn h-9 px-3 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-xs font-bold tracking-wider uppercase flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Save Shot
          </button>
          <button
            type="button"
            onClick={onExit}
            aria-label="Exit photo mode"
            className="game-btn h-9 px-2.5 rounded-md bg-slate-950/80 border border-white/15 text-slate-100 hover:bg-slate-900 text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
            Close
          </button>
        </div>
      </div>

      {/* Compact Bottom Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/80 border border-white/15">
        <div className="flex flex-wrap items-center gap-2">
          {/* Filters */}
          <div className="flex items-center gap-1">
            {PHOTO_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onSelectFilter(f.id)}
                className={`game-btn px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                  photoFilter === f.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <span className="h-4 w-px bg-white/20 hidden sm:inline-block" />

          {/* Time */}
          <div className="flex items-center gap-1">
            {TIME_OPTS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTime(t.id)}
                className={`game-btn px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                  timeOfDay === t.id
                    ? 'bg-white text-slate-950'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Weather */}
          <div className="flex items-center gap-1">
            {WEATHER_OPTS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => onSelectWeather(w.id)}
                className={`game-btn px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                  weather === w.id
                    ? 'bg-sky-400 text-slate-950'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>
        </div>

        {/* Touch Zoom Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => onOrbit(0, 0, -0.75)}
            className="game-btn w-7 h-7 rounded bg-slate-800 border border-white/15 text-slate-100 flex items-center justify-center cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => onOrbit(0, 0, 0.75)}
            className="game-btn w-7 h-7 rounded bg-slate-800 border border-white/15 text-slate-100 flex items-center justify-center cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
