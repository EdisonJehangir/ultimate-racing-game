import { useEffect, useState } from 'react';
import { Check, Clock, Flame, Gift, RefreshCw, Trophy, X } from 'lucide-react';
import {
  CHALLENGE_REROLL_COST,
  DAILY_STREAK_REWARDS,
  DAILY_SWEEP_BONUS,
  canClaimDailyReward,
  canClaimDailySweep,
  getLocalDayKey,
  getTimeUntilResetLabel,
  getTodayDailyRewardCredits,
} from '../game/dailySystem';
import type { ChallengeMission, DailySystemState } from '../game/types';

interface RewardsModalProps {
  credits: number;
  dailyState: DailySystemState;
  onClose: () => void;
  onClaimDaily: () => number;
  onClaimChallenge: (challengeId: string) => number;
  onClaimSweep: () => number;
  onRotateChallenges: () => boolean;
}

function formatChallengeProgress(ch: ChallengeMission): string {
  if (ch.metric === 'distance_km') {
    return `${Math.min(ch.target, ch.progress).toFixed(2)} / ${ch.target} km`;
  }
  if (ch.metric === 'top_speed_kmh') {
    return `${Math.min(ch.target, Math.round(ch.progress))} / ${ch.target} km/h`;
  }
  return `${Math.min(ch.target, Math.floor(ch.progress))} / ${ch.target}`;
}

export function RewardsModal({
  credits,
  dailyState,
  onClose,
  onClaimDaily,
  onClaimChallenge,
  onClaimSweep,
  onRotateChallenges,
}: RewardsModalProps) {
  const [toast, setToast] = useState<string | null>(null);
  const [resetLabel, setResetLabel] = useState(() => getTimeUntilResetLabel());

  useEffect(() => {
    const id = window.setInterval(() => setResetLabel(getTimeUntilResetLabel()), 30000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 1800);
  };

  const todayKey = getLocalDayKey();
  const canClaimToday = canClaimDailyReward(dailyState, todayKey);
  const todayReward = getTodayDailyRewardCredits(dailyState);
  const canSweep = canClaimDailySweep(dailyState);
  const claimedChallengesCount = dailyState.challenges.filter((c) => c.claimed).length;
  const allClaimed = dailyState.challenges.length === 3 && claimedChallengesCount === 3;
  const isFreeRotate = allClaimed && dailyState.sweepClaimed;
  const rotateCost = isFreeRotate ? 0 : CHALLENGE_REROLL_COST;
  const canAffordRotate = credits >= rotateCost && !canSweep;

  const isDayClaimed = (dayNum: number): boolean => {
    if (canClaimToday) return dayNum < dailyState.streakDay;
    // After claiming Day 7, streakDay wraps to 1 while lastClaimDay === todayKey
    if (dailyState.streakDay === 1) return true;
    return dayNum < dailyState.streakDay;
  };

  const isDayActive = (dayNum: number): boolean => canClaimToday && dayNum === dailyState.streakDay;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Daily Rewards and Challenges"
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-xl bg-[#11161f] border border-white/15 p-4 sm:p-5 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
              <Gift className="w-4 h-4 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold tracking-wider text-white uppercase leading-none">
                Rewards &amp; Challenges
              </h2>
              <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                <span>Resets in {resetLabel}</span>
                {toast && (
                  <span className="text-emerald-300 font-semibold ml-1">{toast}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="px-2.5 py-1 rounded-md bg-slate-900 border border-amber-400/30 text-amber-300 font-display text-sm font-bold tabular-nums">
              {credits} <span className="text-[10px] font-sans font-semibold text-amber-200/80">CR</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close rewards"
              className="game-btn w-8 h-8 rounded-md bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Two-column landscape layout */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4">
          {/* Left: 7-Day Login Streak */}
          <section className="md:col-span-5 flex flex-col justify-between gap-3 rounded-lg bg-slate-900/70 border border-white/10 p-3.5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-amber-400" />
                  <h3 className="font-display text-xs font-bold tracking-[0.14em] uppercase text-white">
                    7-Day Streak
                  </h3>
                </div>
                <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                  {dailyState.totalDailyClaims} claimed
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {DAILY_STREAK_REWARDS.slice(0, 6).map((amount, idx) => {
                  const dayNum = idx + 1;
                  const claimed = isDayClaimed(dayNum);
                  const active = isDayActive(dayNum);
                  return (
                    <div
                      key={dayNum}
                      className={`rounded-md border px-2 py-2 text-center transition-colors ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : claimed
                          ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-200'
                          : 'bg-slate-950/60 border-white/10 text-slate-300'
                      }`}
                    >
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Day {dayNum}
                      </div>
                      <div className="mt-1 font-display text-sm font-bold tabular-nums flex items-center justify-center gap-0.5">
                        {claimed ? (
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                        ) : (
                          <span>+{amount}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Day 7 Jackpot Slot */}
              {(() => {
                const jackpot = DAILY_STREAK_REWARDS[6];
                const claimed = isDayClaimed(7);
                const active = isDayActive(7);
                return (
                  <div
                    className={`mt-1.5 rounded-md border px-3 py-2 flex items-center justify-between ${
                      active
                        ? 'bg-amber-500/20 border-amber-400 text-white'
                        : claimed
                        ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-200'
                        : 'bg-slate-950/70 border-amber-400/25 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Trophy className={`w-4 h-4 ${claimed ? 'text-emerald-300' : 'text-amber-300'}`} />
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">
                          Day 7 Jackpot
                        </div>
                        <div className="text-[11px] text-slate-400">Full streak bonus</div>
                      </div>
                    </div>
                    <div className="font-display text-base font-bold tabular-nums text-amber-300">
                      {claimed ? (
                        <Check className="w-4 h-4 text-emerald-300" />
                      ) : (
                        `+${jackpot} CR`
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>

            <button
              type="button"
              data-testid="claim-daily-btn"
              disabled={!canClaimToday}
              onClick={() => {
                const got = onClaimDaily();
                if (got > 0) showToast(`+${got} CR claimed!`);
              }}
              className={`game-btn w-full py-2.5 rounded-lg font-display text-xs font-bold tracking-[0.14em] uppercase transition-colors ${
                canClaimToday
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                  : 'bg-slate-800 border border-emerald-400/25 text-emerald-300 cursor-default'
              }`}
            >
              {canClaimToday ? `Claim +${todayReward} CR` : 'Claimed Today'}
            </button>
          </section>

          {/* Right: 3 Rotating Challenges + Daily Sweep Bonus */}
          <section className="md:col-span-7 flex flex-col justify-between gap-2.5 rounded-lg bg-slate-900/70 border border-white/10 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xs font-bold tracking-[0.14em] uppercase text-white">
                Rotating Challenges
              </h3>
              <button
                type="button"
                data-testid="rotate-challenges-btn"
                disabled={!canAffordRotate}
                onClick={() => {
                  if (onRotateChallenges()) {
                    showToast(isFreeRotate ? 'New challenges loaded!' : `Rotated (-${CHALLENGE_REROLL_COST} CR)`);
                  }
                }}
                title={
                  canSweep
                    ? 'Claim the sweep bonus first'
                    : isFreeRotate
                    ? 'Free rotation available'
                    : `Rotate for ${CHALLENGE_REROLL_COST} CR`
                }
                className={`game-btn px-2.5 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap ${
                  canAffordRotate
                    ? 'bg-slate-800 hover:bg-slate-700 border-white/20 text-slate-100 cursor-pointer'
                    : 'bg-slate-900 border-white/10 text-slate-500 cursor-not-allowed'
                }`}
              >
                <RefreshCw className="w-3 h-3" />
                <span>{isFreeRotate ? 'Rotate Free' : `Rotate ${CHALLENGE_REROLL_COST} CR`}</span>
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {dailyState.challenges.map((ch) => {
                const ratio = Math.max(0, Math.min(1, ch.progress / Math.max(1, ch.target)));
                const ready = !ch.claimed && ch.progress >= ch.target;
                return (
                  <div
                    key={ch.id}
                    className={`rounded-lg border px-3 py-2.5 ${
                      ch.claimed
                        ? 'bg-emerald-500/8 border-emerald-400/30'
                        : ready
                        ? 'bg-amber-500/12 border-amber-400/60'
                        : 'bg-slate-950/65 border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-sm font-bold text-white truncate">
                            {ch.title}
                          </span>
                          <span className="text-[11px] font-bold text-amber-300 tabular-nums whitespace-nowrap">
                            +{ch.rewardCredits} CR
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">{ch.desc}</p>
                      </div>

                      <div className="shrink-0">
                        {ch.claimed ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                            <Check className="w-3 h-3" />
                            Done
                          </span>
                        ) : ready ? (
                          <button
                            type="button"
                            onClick={() => {
                              const got = onClaimChallenge(ch.id);
                              if (got > 0) showToast(`+${got} CR earned!`);
                            }}
                            className="game-btn px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer"
                          >
                            Claim
                          </button>
                        ) : (
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 tabular-nums">
                            {Math.round(ratio * 100)}%
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-200 ${
                            ch.claimed
                              ? 'bg-emerald-400'
                              : ready
                              ? 'bg-amber-400'
                              : 'bg-sky-400'
                          }`}
                          style={{ width: `${ratio * 100}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-semibold text-slate-300 tabular-nums whitespace-nowrap">
                        {formatChallengeProgress(ch)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Daily Sweep Bonus */}
            <div className="mt-0.5 rounded-lg bg-slate-950/80 border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Trophy className={`w-4 h-4 shrink-0 ${dailyState.sweepClaimed || canSweep ? 'text-amber-300' : 'text-slate-500'}`} />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white leading-tight">
                    Sweep Bonus · <span className="text-amber-300 tabular-nums">+{DAILY_SWEEP_BONUS} CR</span>
                  </div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    {claimedChallengesCount}/3 challenges claimed
                  </div>
                </div>
              </div>

              {dailyState.sweepClaimed ? (
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1 whitespace-nowrap">
                  <Check className="w-3.5 h-3.5" />
                  Claimed
                </span>
              ) : (
                <button
                  type="button"
                  disabled={!canSweep}
                  onClick={() => {
                    const got = onClaimSweep();
                    if (got > 0) showToast(`Sweep bonus +${got} CR!`);
                  }}
                  className={`game-btn px-3 py-1.5 rounded-md font-display text-[11px] font-bold uppercase tracking-wider whitespace-nowrap ${
                    canSweep
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {canSweep ? 'Claim Bonus' : 'Locked'}
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
