import { useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
  Flame,
  Play,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { DailyChallengeConfig, LeaderboardEntry } from '../types/game';
import { getDailyChallenge } from '../data/dailyChallenge';
import { fetchDailyTop3 } from '../services/leaderboardService';
import { PWAInstallButton } from './PWAInstallButton';

interface TitleScreenProps {
  onStartSelfie: () => void;
  onQuickPractice: () => void;
  onStartDailyChallenge: (daily: DailyChallengeConfig) => void;
  onOpenArchitecture: () => void;
  onOpenLeaderboard: () => void;
  initialRoomCode: string | null;
  muted: boolean;
  onToggleMute: () => void;
}

export function TitleScreen({
  onStartSelfie,
  onQuickPractice,
  onStartDailyChallenge,
  onOpenArchitecture,
  onOpenLeaderboard,
  initialRoomCode,
  muted,
  onToggleMute,
}: TitleScreenProps) {
  const [daily] = useState<DailyChallengeConfig>(() => getDailyChallenge());
  const [dailyTop3, setDailyTop3] = useState<LeaderboardEntry[]>([]);
  const [loadingDaily, setLoadingDaily] = useState(true);
  const [showDailyDrawer, setShowDailyDrawer] = useState(false);

  useEffect(() => {
    let active = true;
    fetchDailyTop3(daily.dateKey)
      .then((entries) => {
        if (active) setDailyTop3(entries);
      })
      .catch(() => {
        // Silently degrade if offline or empty index
      })
      .finally(() => {
        if (active) setLoadingDaily(false);
      });
    return () => {
      active = false;
    };
  }, [daily.dateKey]);

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pt-[max(0.65rem,env(safe-area-inset-top))] pb-[max(0.65rem,env(safe-area-inset-bottom))] px-[max(0.65rem,env(safe-area-inset-left))] sm:p-5 pointer-events-none">
      {/* Top Perimeter Strip: Compact Title Chip on Left + Utility Icons on Right */}
      <div className="flex items-start justify-between gap-2 pointer-events-none">
        <div className="unity-hud-chip rounded-2xl px-2.5 py-1.5 sm:px-3 sm:py-2 flex items-center gap-2 sm:gap-2.5 pointer-events-auto shrink-0">
          <svg
            viewBox="0 0 48 48"
            className="w-8 h-8 shrink-0"
            role="img"
            aria-label="Logo Pikul Bareng"
          >
            <rect x="2" y="2" width="44" height="44" rx="11" fill="#fbbf24" stroke="#050812" strokeWidth="3" />
            <path d="M11 27 L24 16 L37 27" stroke="#090d16" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <rect x="16" y="25" width="16" height="13" rx="3" fill="#090d16" />
            <circle cx="12" cy="17" r="4.5" fill="#fff7ed" stroke="#050812" strokeWidth="1.5" />
            <circle cx="36" cy="17" r="4.5" fill="#fff7ed" stroke="#050812" strokeWidth="1.5" />
          </svg>
          <div className="leading-tight">
            <div className="font-display text-sm sm:text-base font-extrabold tracking-tight text-white whitespace-nowrap">
              PIKUL BARENG
            </div>
            <div className="text-[10px] sm:text-[11px] font-extrabold tracking-widest text-amber-300 uppercase whitespace-nowrap">
              Rute Kargo 3D
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 ml-auto flex-wrap justify-end pointer-events-auto">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl unity-hud-chip text-white hover:border-amber-300 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="hidden sm:inline">Leaderboard</span>
          </button>
          <button
            type="button"
            onClick={onOpenArchitecture}
            aria-label="Panduan & Arsitektur"
            className="flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl unity-hud-chip text-white text-xs sm:text-sm font-semibold hover:border-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BookOpen className="w-4 h-4 text-sky-300 shrink-0" />
            <span className="hidden md:inline">Arsitektur</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Nyalakan suara' : 'Matikan suara'}
            className="flex items-center justify-center w-11 h-11 rounded-xl unity-hud-chip text-white hover:border-slate-400 transition-colors shrink-0 cursor-pointer"
          >
            {muted ? <VolumeX className="w-5 h-5 text-rose-400" /> : <Volume2 className="w-5 h-5 text-emerald-400" />}
          </button>
        </div>
      </div>

      {/* Center Viewport Left Completely Open for Live 3D Arena & Carrying Couriers */}

      {/* Bottom Perimeter Dock: Compact Single-Row Action Strip + Optional Collapsible Daily Top 3 Popover */}
      <div className="mt-auto flex flex-col items-center gap-2 pointer-events-none">
        {showDailyDrawer && (
          <div className="w-full max-w-md max-h-[46dvh] overflow-y-auto unity-panel anime-halftone text-white p-3.5 rounded-2xl pointer-events-auto relative">
            <div className="sticky top-0 -mx-3.5 -mt-3.5 mb-2.5 h-1 bg-gradient-to-r from-emerald-400 via-sky-400 to-amber-400" />
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5 text-amber-300 font-extrabold text-xs uppercase tracking-wider">
                <Flame className="w-4 h-4 shrink-0" />
                <span>Daily Challenge · {daily.routeName}</span>
              </div>
              <div className="flex items-center gap-1 text-[11px] font-mono-num text-slate-300 shrink-0">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                <span>{daily.dateKey}</span>
              </div>
            </div>

            <div className="space-y-1.5 mb-2.5">
              {loadingDaily ? (
                <div className="text-xs text-slate-300 py-1">Memuat peringkat harian...</div>
              ) : dailyTop3.length === 0 ? (
                <div className="text-xs text-slate-300 py-1">
                  Belum ada skor hari ini ({daily.cargoName} · Seed #{daily.seed}).
                </div>
              ) : (
                dailyTop3.map((entry, idx) => (
                  <div
                    key={entry.id || idx}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg unity-subpanel text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-md border-2 border-[#050812] flex items-center justify-center font-mono-num font-extrabold text-[11px] shrink-0 ${
                          idx === 0
                            ? 'bg-amber-400 text-slate-950'
                            : idx === 1
                              ? 'bg-slate-200 text-slate-950'
                              : 'bg-amber-700 text-white'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-bold text-white truncate">
                        {entry.partnerName ? `${entry.playerName} & ${entry.partnerName}` : entry.playerName}
                      </span>
                    </div>
                    <div className="font-mono-num text-[11px] text-emerald-300 font-extrabold shrink-0">
                      {entry.compositeScore} pts
                    </div>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              onClick={() => onStartDailyChallenge(daily)}
              className="w-full flex items-center justify-center gap-2 min-h-[44px] px-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-xs sm:text-sm border-2 border-[#050812] shadow-[inset_0_2px_0_rgba(255,255,255,0.5),0_4px_0_#065f46] active:translate-y-0.5 transition-transform whitespace-nowrap cursor-pointer"
            >
              <Trophy className="w-4 h-4 shrink-0" />
              <span>Main Daily Challenge</span>
            </button>
          </div>
        )}

        <div className="unity-panel anime-halftone rounded-2xl px-2.5 py-2 sm:px-4 sm:py-2.5 max-w-full flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5 pointer-events-auto relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-amber-400 via-rose-400 to-sky-400" />
          <button
            type="button"
            onClick={onStartSelfie}
            className="compact-landscape-btn flex items-center gap-1.5 sm:gap-2 min-h-[42px] sm:min-h-[46px] px-3.5 sm:px-5 rounded-xl unity-cta-primary font-extrabold text-xs sm:text-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Users className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
            <span>{initialRoomCode ? `Gabung Room ${initialRoomCode}` : 'Buat Karakter & Main'}</span>
          </button>

          <button
            type="button"
            onClick={onQuickPractice}
            className="compact-landscape-btn flex items-center gap-1.5 sm:gap-2 min-h-[42px] sm:min-h-[46px] px-3 sm:px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs sm:text-sm border-2 border-[#050812] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_3px_0_#040711] active:translate-y-0.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-4 h-4 text-sky-300 shrink-0" />
            <span>Uji Solo</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDailyDrawer((prev) => !prev)}
            className="compact-landscape-btn flex items-center gap-1.5 min-h-[42px] sm:min-h-[46px] px-3 sm:px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-emerald-50 font-bold text-xs sm:text-sm border-2 border-[#050812] shadow-[inset_0_1px_0_rgba(167,243,208,0.35),0_3px_0_#040711] active:translate-y-0.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Flame className="w-4 h-4 text-amber-300 shrink-0" />
            <span>Daily</span>
            {showDailyDrawer ? (
              <ChevronDown className="w-4 h-4 shrink-0" />
            ) : (
              <ChevronUp className="w-4 h-4 shrink-0" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
