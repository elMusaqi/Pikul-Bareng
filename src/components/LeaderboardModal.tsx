import { useEffect, useState } from 'react';
import { Trophy, X, LogIn, LogOut, RefreshCw } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { LeaderboardEntry, RouteThemeId } from '../types/game';
import { CARGO_PROFILES, ROUTE_CONFIGS, ROUTE_LIST } from '../data/routes';
import {
  fetchTopLeaderboard,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
} from '../services/leaderboardService';

interface LeaderboardModalProps {
  onClose: () => void;
}

export function LeaderboardModal({ onClose }: LeaderboardModalProps) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [routeFilter, setRouteFilter] = useState<RouteThemeId | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const unsub = subscribeAuth((u) => setUser(u));
    return () => unsub();
  }, []);

  const loadEntries = async (filter: RouteThemeId | 'all') => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchTopLeaderboard(filter);
      setEntries(list);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Gagal memuat leaderboard global.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEntries(routeFilter);
  }, [routeFilter]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-6 bg-[#0f204b]">
      <div className="w-full max-w-3xl max-h-[90dvh] flex flex-col unity-panel anime-halftone text-slate-100 rounded-2xl overflow-hidden">
        <div className="h-1.5 bg-gradient-to-r from-amber-400 via-sky-400 to-emerald-400 shrink-0" />
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#243257]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400 border-2 border-[#050812] shadow-[0_3px_0_#92400e] text-slate-950 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-white tracking-tight">Leaderboard Global Kurir</h2>
              <p className="text-xs text-slate-300">
                Peringkat berdasarkan kecepatan tempuh & stabilitas keutuhan muatan
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {user ? (
              <button
                type="button"
                onClick={() => signOutUser().catch(() => {})}
                className="flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-400" />
                <span className="hidden sm:inline">{user.displayName || 'Keluar'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => signInWithGoogle().catch((e) => setErrorMsg(String(e)))}
                className="flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Masuk Google</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Leaderboard"
              className="flex items-center justify-center w-11 h-11 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-5 py-3 bg-[#132659] border-b border-[#3b66bf] overflow-x-auto">
          <button
            type="button"
            onClick={() => setRouteFilter('all')}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              routeFilter === 'all' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:text-white'
            }`}
          >
            Semua Rute
          </button>
          {ROUTE_LIST.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRouteFilter(r.id)}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                routeFilter === r.id ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              {r.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => loadEntries(routeFilter)}
            aria-label="Muat ulang"
            className="ml-auto flex items-center justify-center w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {errorMsg && (
            <div className="p-3 mb-3 rounded-xl bg-rose-950 border border-rose-500 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-slate-400">Memuat peringkat global...</div>
          ) : entries.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Belum ada catatan kemenangan untuk rute ini. Jadilah tim kurir pertama di puncak papan skor!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 text-[11px]">
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Kurir</th>
                    <th className="py-2 pr-3">Rute & Muatan</th>
                    <th className="py-2 pr-3 text-right">Waktu</th>
                    <th className="py-2 pr-3 text-right">Stabilitas</th>
                    <th className="py-2 text-right">Skor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {entries.map((item, idx) => {
                    const routeName = ROUTE_CONFIGS[item.routeId]?.name || item.routeId;
                    const cargoName = CARGO_PROFILES[item.cargoType]?.name || item.cargoType;
                    return (
                      <tr key={item.id || idx} className="hover:bg-slate-800">
                        <td className="py-2.5 pr-3 font-mono-num font-bold text-amber-400">{idx + 1}</td>
                        <td className="py-2.5 pr-3">
                          <div className="font-bold text-white">
                            {item.playerName}
                            {item.partnerName ? ` & ${item.partnerName}` : ''}
                          </div>
                          <div className="text-[11px] text-sky-200">
                            {item.mode === 'coop' ? 'Ko-op Tim' : 'Latihan Solo'} · {item.syncJumps}x sinkron
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="text-slate-200">{routeName}</div>
                          <div className="text-[11px] text-slate-400">{cargoName}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-num text-sky-300">
                          {item.elapsedSec.toFixed(1)}s
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono-num text-emerald-400">
                          {item.integrityPct}%
                        </td>
                        <td className="py-2.5 text-right font-mono-num font-extrabold text-amber-300">
                          {item.compositeScore}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
