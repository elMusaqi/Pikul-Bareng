import type { CargoType, DailyChallengeConfig, DailyMissionProgress, RouteThemeId } from '../types/game';
import { CARGO_PROFILES, ROUTE_CONFIGS, ROUTE_LIST } from './routes';

const CARGO_IDS: CargoType[] = ['glass', 'timber', 'furniture', 'rope', 'barrel', 'crystal'];

const DAILY_REWARD_TITLES = [
  'Emblem Kurir Lintas Musim · +500 Poin Harian',
  'Lencana Penjaga Muatan Emas · Bonus Harian',
  'Medali Ekspedisi 4 Penjuru · Hadiah Hari Ini',
  'Gelar Penyeimbang Kargo Utama · Bonus Eksklusif',
];

function hashDateKey(dateKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 20261122;
}

export function getUtcDateKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyChallenge(date = new Date()): DailyChallengeConfig {
  const dateKey = getUtcDateKey(date);
  const seed = hashDateKey(dateKey);
  const routeIdx = seed % ROUTE_LIST.length;
  const cargoIdx = Math.floor(seed / 7) % CARGO_IDS.length;
  const routeId: RouteThemeId = ROUTE_LIST[routeIdx].id;
  const cargoType: CargoType = CARGO_IDS[cargoIdx];

  return {
    dateKey,
    routeId,
    cargoType,
    seed: (seed % 900000) + 10000,
    routeName: ROUTE_CONFIGS[routeId].name,
    cargoName: CARGO_PROFILES[cargoType].name,
    targetIntegrity: cargoType === 'glass' ? 70 : 75,
    targetSyncJumps: 3,
    rewardTitle: DAILY_REWARD_TITLES[seed % DAILY_REWARD_TITLES.length],
  };
}

function getStorageKey(dateKey: string): string {
  return `pikul_daily_mission_${dateKey}`;
}

export function loadDailyMissionProgress(dateKey: string): DailyMissionProgress {
  const fallback: DailyMissionProgress = {
    dateKey,
    completedRun: false,
    bestIntegrity: 0,
    bestSyncJumps: 0,
    bestTimeSec: null,
    rewardStatus: 'in_progress',
  };
  try {
    const raw = localStorage.getItem(getStorageKey(dateKey));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DailyMissionProgress>;
    return {
      dateKey,
      completedRun: Boolean(parsed.completedRun),
      bestIntegrity: Number(parsed.bestIntegrity || 0),
      bestSyncJumps: Number(parsed.bestSyncJumps || 0),
      bestTimeSec: typeof parsed.bestTimeSec === 'number' ? parsed.bestTimeSec : null,
      rewardStatus:
        parsed.rewardStatus === 'claimed' || parsed.rewardStatus === 'unlocked'
          ? parsed.rewardStatus
          : 'in_progress',
    };
  } catch {
    return fallback;
  }
}

export function recordDailyMissionVictory(
  daily: DailyChallengeConfig,
  integrityPct: number,
  syncJumps: number,
  elapsedSec: number,
): DailyMissionProgress {
  const current = loadDailyMissionProgress(daily.dateKey);
  const bestIntegrity = Math.max(current.bestIntegrity, Math.round(integrityPct));
  const bestSyncJumps = Math.max(current.bestSyncJumps, Math.round(syncJumps));
  const bestTimeSec =
    current.bestTimeSec === null ? elapsedSec : Math.min(current.bestTimeSec, elapsedSec);

  const meetsBonus = bestIntegrity >= daily.targetIntegrity && bestSyncJumps >= daily.targetSyncJumps;
  const nextStatus =
    current.rewardStatus === 'claimed'
      ? 'claimed'
      : meetsBonus || current.completedRun || integrityPct >= daily.targetIntegrity
        ? 'unlocked'
        : 'unlocked'; // Completing today's Daily Challenge route unlocks the daily reward!

  const updated: DailyMissionProgress = {
    dateKey: daily.dateKey,
    completedRun: true,
    bestIntegrity,
    bestSyncJumps,
    bestTimeSec: Math.round(bestTimeSec * 10) / 10,
    rewardStatus: nextStatus,
  };
  try {
    localStorage.setItem(getStorageKey(daily.dateKey), JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
  return updated;
}

export function claimDailyReward(dateKey: string): DailyMissionProgress {
  const current = loadDailyMissionProgress(dateKey);
  if (current.rewardStatus === 'in_progress') return current;
  const updated: DailyMissionProgress = {
    ...current,
    rewardStatus: 'claimed',
  };
  try {
    localStorage.setItem(getStorageKey(dateKey), JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}
