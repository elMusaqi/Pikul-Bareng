import { useEffect, useMemo, useState } from 'react';
import {
  RotateCcw,
  Award,
  AlertTriangle,
  Home,
  Trophy,
  Ghost,
  LogIn,
  CheckCircle2,
  Gift,
  Sparkles,
  Eye,
  Maximize2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  CargoSkinId,
  CargoType,
  DailyRewardStatus,
  HudTelemetry,
  MatchOutcome,
  RouteThemeId,
  VictoryEmoteId,
} from '../types/game';
import { CARGO_MODIFIERS } from '../data/routes';
import { CARGO_SKIN_MAP, VICTORY_EMOTES } from '../data/skins';
import {
  computeCompositeScore,
  signInWithGoogle,
  submitLeaderboardEntry,
  subscribeAuth,
} from '../services/leaderboardService';

interface ResultModalProps {
  outcome: MatchOutcome;
  telemetry: HudTelemetry;
  isHost: boolean;
  isCoop: boolean;
  usingWebRtc: boolean;
  routeId: RouteThemeId;
  cargoType: CargoType;
  playerName: string;
  partnerName?: string;
  dailyDate?: string;
  dailyRewardStatus?: DailyRewardStatus;
  dailyRewardTitle?: string;
  onClaimDailyReward?: () => void;
  isNewGhostRecord: boolean;
  newlyUnlockedSkins: CargoSkinId[];
  activeMyEmote: VictoryEmoteId | null;
  activePartnerEmote: VictoryEmoteId | null;
  onTriggerVictoryEmote: (emoteId: VictoryEmoteId) => void;
  onOpenLeaderboard: () => void;
  onReplay: () => void;
  onBackToLobby: () => void;
  onExitTitle: () => void;
}

export function ResultModal({
  outcome,
  telemetry,
  isHost,
  isCoop,
  usingWebRtc,
  routeId,
  cargoType,
  playerName,
  partnerName,
  dailyDate,
  dailyRewardStatus,
  dailyRewardTitle,
  onClaimDailyReward,
  isNewGhostRecord,
  newlyUnlockedSkins,
  activeMyEmote,
  activePartnerEmote,
  onTriggerVictoryEmote,
  onOpenLeaderboard,
  onReplay,
  onBackToLobby,
  onExitTitle,
}: ResultModalProps) {
  const isVictory = outcome === 'victory';
  const [user, setUser] = useState<User | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedScore, setSubmittedScore] = useState<number | null>(null);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [stageViewMode, setStageViewMode] = useState(false);

  useEffect(() => {
    const unsub = subscribeAuth((u) => setUser(u));
    return () => unsub();
  }, []);

  const compositeScore = useMemo(
    () =>
      computeCompositeScore(
        telemetry.integrity,
        telemetry.elapsedSec,
        telemetry.syncJumps,
        telemetry.cargoModifier,
        telemetry.comboMax,
      ),
    [
      telemetry.integrity,
      telemetry.elapsedSec,
      telemetry.syncJumps,
      telemetry.cargoModifier,
      telemetry.comboMax,
    ],
  );
  const stars = !isVictory
    ? 0
    : telemetry.integrity >= 85
      ? 3
      : telemetry.integrity >= 50
        ? 2
        : 1;

  if (isVictory && stageViewMode) {
    return (
      <div className="fixed inset-x-0 bottom-3 z-40 flex justify-center px-3 pointer-events-none">
        <div className="w-full max-w-2xl unity-panel text-white rounded-2xl p-3.5 border-amber-400 pointer-events-auto">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              <span>
                Panggung Selebrasi 3D{' '}
                {isCoop ? (usingWebRtc ? '· WebRTC P2P' : '· Online Sync') : ''}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setStageViewMode(false)}
              className="flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Ringkasan</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {VICTORY_EMOTES.map((em) => {
              const selected = activeMyEmote === em.id;
              return (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => onTriggerVictoryEmote(em.id)}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-900 hover:bg-slate-800 text-white border-slate-700'
                  }`}
                >
                  {em.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 bg-[#0f204b]">
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto unity-panel anime-halftone text-white rounded-2xl p-4 sm:p-5 relative">
        <div
          className={`absolute inset-x-0 top-0 h-1.5 rounded-t-2xl ${
            isVictory
              ? 'bg-gradient-to-r from-emerald-400 via-amber-300 to-sky-400'
              : 'bg-gradient-to-r from-rose-500 via-amber-400 to-rose-500'
          }`}
        />
        {/* Header */}
        <div className="flex items-center justify-between gap-3 mb-4 pt-1">
          <div className="flex items-center gap-3">
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border-2 border-[#050812] shadow-[0_3px_0_#040711] ${
                isVictory
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-rose-500 text-white'
              }`}
            >
              {isVictory ? <Award className="w-6 h-6" /> : <AlertTriangle className="w-6 h-6" />}
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
                {isVictory
                  ? 'Ekspedisi Selesai!'
                  : outcome === 'broken'
                    ? 'Muatan Rusak di Jalan'
                    : 'Kurir Terjatuh'}
              </h2>
              <p className="text-xs text-slate-300">
                {isVictory
                  ? `${stars}/3 Bintang · Skor ${compositeScore} · Level ${telemetry.currentLevel}/6`
                  : `Level ${telemetry.currentLevel}/6 · Gunakan TAHAN saat mendarat atau menarik partner.`}
              </p>
            </div>
          </div>
          {isVictory && isNewGhostRecord && (
            <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-400 text-slate-950 border-2 border-[#050812] shadow-[0_2px_0_#0369a1] text-[11px] font-extrabold shrink-0">
              <Ghost className="w-3.5 h-3.5" />
              <span>Rekor Baru!</span>
            </div>
          )}
        </div>

        {/* 4 Clean Key Metrics */}
        <div className="grid grid-cols-4 gap-2 mb-4 p-3 rounded-xl unity-subpanel text-center">
          <div>
            <div className="text-[11px] text-slate-400">Utuh</div>
            <div className="text-base sm:text-lg font-extrabold font-mono-num text-emerald-400">
              {telemetry.integrity}%
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Rute</div>
            <div className="text-base sm:text-lg font-extrabold font-mono-num text-sky-300">
              {telemetry.progressPct}%
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Waktu</div>
            <div className="text-base sm:text-lg font-extrabold font-mono-num text-amber-300">
              {telemetry.elapsedSec.toFixed(1)}s
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Sinkron</div>
            <div className="text-base sm:text-lg font-extrabold font-mono-num text-violet-300">
              {telemetry.syncJumps}x
            </div>
          </div>
        </div>

        <div className="mb-3 px-3 py-1.5 rounded-xl unity-subpanel flex items-center justify-between text-[11px] text-sky-200">
          <span>
            Loadout:{' '}
            <strong className="text-amber-300">
              {CARGO_MODIFIERS[telemetry.cargoModifier]?.shortName || 'Seimbang'}
            </strong>
          </span>
          <span className="font-mono-num">
            Combo Puncak <strong className="text-emerald-300">x{telemetry.comboMax.toFixed(1)}</strong>
          </span>
        </div>

        {/* Daily Reward Unlock */}
        {isVictory && dailyRewardStatus && dailyRewardStatus !== 'in_progress' && (
          <div className="mb-3 p-3 rounded-xl bg-emerald-950 border-2 border-emerald-400 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                <Gift className="w-4 h-4" />
                <span>Hadiah Misi Harian Terbuka</span>
              </div>
              {dailyRewardTitle && <p className="text-[11px] text-slate-200 mt-0.5">{dailyRewardTitle}</p>}
            </div>
            {dailyRewardStatus === 'unlocked' && onClaimDailyReward ? (
              <button
                type="button"
                onClick={onClaimDailyReward}
                className="min-h-[40px] px-3.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-extrabold cursor-pointer shrink-0"
              >
                Klaim
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300 shrink-0">
                <CheckCircle2 className="w-4 h-4" />
                <span>Terklaim</span>
              </span>
            )}
          </div>
        )}

        {/* Newly Unlocked Cargo Skins */}
        {isVictory && newlyUnlockedSkins.length > 0 && (
          <div className="mb-3 p-3 rounded-xl bg-[#2a210d] border-2 border-amber-400">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300 mb-1.5">
              <Sparkles className="w-4 h-4" />
              <span>Skin Kargo Baru Terbuka!</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {newlyUnlockedSkins.map((id) => (
                <span
                  key={id}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-950 border border-amber-400 text-white"
                >
                  {CARGO_SKIN_MAP[id]?.name || id}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Synced Victory Emotes */}
        {isVictory && (
          <div className="mb-3 p-3 rounded-xl unity-subpanel space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-sky-300">Selebrasi Panggung 3D</div>
                {activePartnerEmote && (
                  <p className="text-[11px] text-emerald-300 truncate">
                    Partner: {VICTORY_EMOTES.find((e) => e.id === activePartnerEmote)?.label}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setStageViewMode(true)}
                className="flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer shrink-0"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Lihat 3D</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {VICTORY_EMOTES.map((em) => {
                const selected = activeMyEmote === em.id;
                return (
                  <button
                    key={em.id}
                    type="button"
                    onClick={() => onTriggerVictoryEmote(em.id)}
                    className={`min-h-[36px] px-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                      selected
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                    }`}
                  >
                    {em.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Global Leaderboard Card */}
        {isVictory && (
          <div className="mb-4 p-3 rounded-xl unity-subpanel flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <Trophy className="w-3.5 h-3.5" />
                <span>
                  {dailyDate ? `Daily (${dailyDate}) · ` : 'Skor '}
                  <span className="font-mono-num">{compositeScore}</span>
                </span>
              </div>
              {submitErr && <p className="text-[11px] text-rose-300 mt-0.5">{submitErr}</p>}
              {submittedScore !== null && (
                <p className="flex items-center gap-1 text-[11px] text-emerald-400 mt-0.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Skor tersimpan!</span>
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!user ? (
                <button
                  type="button"
                  onClick={() => {
                    setSubmitErr(null);
                    signInWithGoogle().catch((e) => setSubmitErr(e instanceof Error ? e.message : 'Login dibatalkan.'));
                  }}
                  className="flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Simpan Skor</span>
                </button>
              ) : submittedScore === null ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setSubmitting(true);
                    setSubmitErr(null);
                    try {
                      const safePartner =
                        isCoop && partnerName ? partnerName.trim().slice(0, 24) : undefined;
                      const entry = await submitLeaderboardEntry({
                        playerName: playerName.trim().slice(0, 20),
                        partnerName: safePartner,
                        routeId,
                        cargoType,
                        cargoModifier: telemetry.cargoModifier,
                        comboMax: telemetry.comboMax,
                        mode: isCoop ? 'coop' : 'practice',
                        elapsedSec: telemetry.elapsedSec,
                        integrityPct: telemetry.integrity,
                        syncJumps: telemetry.syncJumps,
                        dailyDate,
                      });
                      setSubmittedScore(entry.compositeScore);
                    } catch (e) {
                      setSubmitErr(e instanceof Error ? e.message : 'Gagal menyimpan skor.');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Trophy className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Menyimpan...' : 'Simpan Skor'}</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={onOpenLeaderboard}
                className="min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Peringkat
              </button>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-col sm:flex-row gap-2">
          {(!isCoop || isHost) && (
            <button
              type="button"
              onClick={onReplay}
              className="flex-1 flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl unity-cta-primary font-bold text-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Ulangi Rute</span>
            </button>
          )}
          {isCoop ? (
            <button
              type="button"
              onClick={onBackToLobby}
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm cursor-pointer"
            >
              Kembali ke Room
            </button>
          ) : (
            <button
              type="button"
              onClick={onExitTitle}
              className="flex-1 flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Menu Utama</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
