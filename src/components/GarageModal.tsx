import { useState } from 'react';
import { Check, Gauge, Ghost, Palette, Trophy, X } from 'lucide-react';
import {
  DECAL_PRESETS,
  MAX_UPGRADE_LEVEL,
  NEON_PRESETS,
  RIM_PRESETS,
  UPGRADE_SPECS,
  getUpgradeCost,
} from '../game/progression';
import { CAR_FINISHES } from '../game/rules';
import type {
  CustomizationConfig,
  LeaderboardEntry,
  UpgradeKey,
  UpgradeLevels,
} from '../game/types';

type GarageTab = 'tune' | 'style' | 'ranks';

interface GarageModalProps {
  credits: number;
  upgrades: UpgradeLevels;
  customization: CustomizationConfig;
  ghostEnabled: boolean;
  hasGhost: boolean;
  leaderboard: LeaderboardEntry[];
  onClose: () => void;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onUpdateCustomization: (patch: Partial<CustomizationConfig>) => void;
  onToggleGhost: (enabled: boolean) => void;
}

export function GarageModal({
  credits,
  upgrades,
  customization,
  ghostEnabled,
  hasGhost,
  leaderboard,
  onClose,
  onBuyUpgrade,
  onUpdateCustomization,
  onToggleGhost,
}: GarageModalProps) {
  const [tab, setTab] = useState<GarageTab>('tune');

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-end p-3 sm:p-6 pointer-events-none">
      {/* Right-aligned landscape drawer so the live 3D hero car remains clearly visible on the left! */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Garage"
        className="pointer-events-auto w-full max-w-[390px] max-h-[calc(100vh-24px)] flex flex-col rounded-xl bg-[#0e141f]/95 border border-white/15 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div>
            <h2 className="font-display text-lg font-bold tracking-[0.12em] uppercase text-white">
              Garage
            </h2>
            <div className="text-[11px] font-semibold text-amber-300 tabular-nums">
              {credits.toLocaleString()} CR
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close garage"
            className="game-btn w-8 h-8 rounded-md bg-slate-900 border border-white/15 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1 p-2 bg-slate-950/60 border-b border-white/10">
          <button
            type="button"
            onClick={() => setTab('tune')}
            className={`game-btn py-1.5 px-2 rounded-md text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'tune'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            Tune
          </button>
          <button
            type="button"
            onClick={() => setTab('style')}
            className={`game-btn py-1.5 px-2 rounded-md text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'style'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            Style
          </button>
          <button
            type="button"
            onClick={() => setTab('ranks')}
            className={`game-btn py-1.5 px-2 rounded-md text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'ranks'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            Ranks
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-3">
          {tab === 'tune' && (
            <div className="flex flex-col gap-2.5">
              {UPGRADE_SPECS.map((spec) => {
                const lvl = upgrades[spec.key];
                const cost = getUpgradeCost(spec.key, lvl);
                const maxed = cost === null;
                const canAfford = cost !== null && credits >= cost;

                return (
                  <div
                    key={spec.key}
                    className="p-2.5 rounded-lg bg-slate-900/80 border border-white/10 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-white leading-tight">
                          {spec.label}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {spec.desc}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={maxed || !canAfford}
                        onClick={() => onBuyUpgrade(spec.key)}
                        className={`game-btn px-2.5 py-1.5 rounded-md text-[11px] font-bold tracking-wider uppercase whitespace-nowrap ${
                          maxed
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 cursor-default'
                            : canAfford
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                            : 'bg-slate-800 text-slate-500 border border-white/10 cursor-not-allowed'
                        }`}
                      >
                        {maxed ? (
                          <span className="flex items-center gap-1">
                            <Check className="w-3 h-3" /> Max
                          </span>
                        ) : (
                          `${cost} CR`
                        )}
                      </button>
                    </div>

                    {/* 4-segment physical level gauge */}
                    <div className="grid grid-cols-4 gap-1">
                      {Array.from({ length: MAX_UPGRADE_LEVEL }).map((_, i) => (
                        <div
                          key={i}
                          className={`h-1.5 rounded-sm ${
                            i < lvl ? 'bg-amber-400' : 'bg-slate-700/80'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'style' && (
            <div className="flex flex-col gap-3.5">
              {/* Paint Job */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 mb-1.5">
                  Paint Finish
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {CAR_FINISHES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onUpdateCustomization({ finish: f.id })}
                      className={`game-btn p-2 rounded-md border flex items-center gap-2 text-left cursor-pointer ${
                        customization.finish === f.id
                          ? 'bg-slate-800 border-amber-400 text-white'
                          : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full shrink-0 border border-white/35"
                        style={{ backgroundColor: f.swatch }}
                      />
                      <span className="text-[10px] font-semibold leading-tight truncate">
                        {f.id === 'silver' ? 'Silver' : f.label.split(' ')[0]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Rims */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 mb-1.5">
                  Wheel Rims
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {RIM_PRESETS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onUpdateCustomization({ rim: r.id })}
                      className={`game-btn px-2.5 py-2 rounded-md border flex items-center gap-2 cursor-pointer ${
                        customization.rim === r.id
                          ? 'bg-slate-800 border-amber-400 text-white'
                          : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border-2 shrink-0"
                        style={{
                          borderColor: r.swatch,
                          backgroundColor: r.id === 'aero' ? '#0f172a' : 'transparent',
                        }}
                      />
                      <span className="text-[11px] font-semibold truncate">{r.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Underglow Neon */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 mb-1.5">
                  Underglow Neon
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {NEON_PRESETS.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => onUpdateCustomization({ neon: n.id })}
                      className={`game-btn px-1.5 py-1.5 rounded-md border flex flex-col items-center gap-1 cursor-pointer ${
                        customization.neon === n.id
                          ? 'bg-slate-800 border-amber-400 text-white'
                          : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: n.swatch }}
                      />
                      <span className="text-[9px] font-semibold leading-none">{n.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Decals / Livery */}
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 mb-1.5">
                  Racing Decal
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {DECAL_PRESETS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => onUpdateCustomization({ decal: d.id })}
                      className={`game-btn px-2.5 py-2 rounded-md border flex items-center gap-2 cursor-pointer ${
                        customization.decal === d.id
                          ? 'bg-slate-800 border-amber-400 text-white'
                          : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      <span
                        className="w-2.5 h-4 rounded-sm shrink-0"
                        style={{ backgroundColor: d.swatch }}
                      />
                      <span className="text-[11px] font-semibold truncate">{d.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'ranks' && (
            <div className="flex flex-col gap-3">
              {/* Ghost Car Toggle */}
              <div className="p-2.5 rounded-lg bg-slate-900/80 border border-cyan-500/25 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Ghost className="w-4 h-4 text-cyan-300 shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-white">Best Run Ghost</div>
                    <div className="text-[10px] text-slate-400">
                      {hasGhost ? 'Race your saved personal best' : 'Finish 1 run to record a ghost'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleGhost(!ghostEnabled)}
                  className={`game-btn px-2.5 py-1 rounded text-[11px] font-bold uppercase tracking-wider cursor-pointer ${
                    ghostEnabled
                      ? 'bg-cyan-400 text-slate-950'
                      : 'bg-slate-800 text-slate-300 border border-white/15'
                  }`}
                >
                  {ghostEnabled ? 'On' : 'Off'}
                </button>
              </div>

              {/* Personal Top Runs Leaderboard */}
              <div className="flex flex-col gap-1.5">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  Personal Best Runs
                </div>
                {leaderboard.length === 0 ? (
                  <div className="p-4 rounded-lg bg-slate-900/60 border border-white/10 text-center text-xs text-slate-400">
                    Complete your first drive to log records here.
                  </div>
                ) : (
                  leaderboard.map((entry, idx) => (
                    <div
                      key={entry.id}
                      className="px-2.5 py-2 rounded-md bg-slate-900/75 border border-white/10 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`font-display font-bold tabular-nums w-4 ${
                            idx === 0 ? 'text-amber-300' : idx === 1 ? 'text-slate-200' : 'text-slate-400'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-display font-bold text-white tabular-nums leading-tight">
                            {entry.score.toLocaleString()}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {entry.distanceKm.toFixed(2)} km · {entry.topSpeedKmh} km/h · {entry.nearMisses} miss
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-500 shrink-0">
                        {entry.dateLabel}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
