import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import type { CargoSkinId, PlayerProfileData } from '../types/game';
import { CARGO_SKIN_MAP, evaluateUnlockedSkins } from '../data/skins';
import { auth, db, handleFirestoreError, OperationType } from './leaderboardService';

const LOCAL_PROFILE_KEY = 'pikul_courier_profile_v1';

const DEFAULT_PROFILE: PlayerProfileData = {
  unlockedSkins: ['classic'],
  equippedSkin: 'classic',
  completedRuns: 0,
  bestIntegrity: 0,
  totalSyncJumps: 0,
  bestScore: 0,
};

function sanitizeProfile(raw: Partial<PlayerProfileData> | null | undefined): PlayerProfileData {
  const base: PlayerProfileData = {
    unlockedSkins: Array.isArray(raw?.unlockedSkins)
      ? (raw!.unlockedSkins.filter((id): id is CargoSkinId => Boolean(CARGO_SKIN_MAP[id as CargoSkinId])))
      : ['classic'],
    equippedSkin:
      raw?.equippedSkin && CARGO_SKIN_MAP[raw.equippedSkin] ? raw.equippedSkin : 'classic',
    completedRuns: Math.max(0, Math.min(100000, Math.round(Number(raw?.completedRuns || 0)))),
    bestIntegrity: Math.max(0, Math.min(100, Math.round(Number(raw?.bestIntegrity || 0)))),
    totalSyncJumps: Math.max(0, Math.min(100000, Math.round(Number(raw?.totalSyncJumps || 0)))),
    bestScore: Math.max(0, Math.min(20000, Math.round(Number(raw?.bestScore || 0)))),
  };

  const unlocked = evaluateUnlockedSkins(base);
  const equipped = unlocked.includes(base.equippedSkin) ? base.equippedSkin : 'classic';
  return {
    ...base,
    unlockedSkins: unlocked,
    equippedSkin: equipped,
  };
}

export function loadLocalProfile(): PlayerProfileData {
  try {
    const raw = localStorage.getItem(LOCAL_PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    return sanitizeProfile(JSON.parse(raw) as Partial<PlayerProfileData>);
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveLocalProfile(profile: PlayerProfileData): PlayerProfileData {
  const clean = sanitizeProfile(profile);
  try {
    localStorage.setItem(LOCAL_PROFILE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
  return clean;
}

export async function syncLoadFirestoreProfile(): Promise<PlayerProfileData> {
  const local = loadLocalProfile();
  const user = auth.currentUser;
  if (!user) return local;

  const path = `user_profiles/${user.uid}`;
  try {
    const ref = doc(db, 'user_profiles', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const merged = sanitizeProfile(local);
      await setDoc(ref, {
        uid: user.uid,
        unlockedSkins: merged.unlockedSkins,
        equippedSkin: merged.equippedSkin,
        completedRuns: merged.completedRuns,
        bestIntegrity: merged.bestIntegrity,
        totalSyncJumps: merged.totalSyncJumps,
        bestScore: merged.bestScore,
        updatedAt: serverTimestamp(),
      });
      return saveLocalProfile({ ...merged, uid: user.uid });
    }

    const remote = sanitizeProfile(snap.data() as Partial<PlayerProfileData>);
    // Merge highest milestone achievements between local cache & Firestore
    const merged = sanitizeProfile({
      unlockedSkins: Array.from(new Set([...local.unlockedSkins, ...remote.unlockedSkins])),
      equippedSkin: remote.equippedSkin,
      completedRuns: Math.max(local.completedRuns, remote.completedRuns),
      bestIntegrity: Math.max(local.bestIntegrity, remote.bestIntegrity),
      totalSyncJumps: Math.max(local.totalSyncJumps, remote.totalSyncJumps),
      bestScore: Math.max(local.bestScore, remote.bestScore),
    });

    if (
      merged.unlockedSkins.length !== remote.unlockedSkins.length ||
      merged.completedRuns !== remote.completedRuns ||
      merged.bestScore !== remote.bestScore
    ) {
      await setDoc(
        ref,
        {
          uid: user.uid,
          unlockedSkins: merged.unlockedSkins,
          equippedSkin: merged.equippedSkin,
          completedRuns: merged.completedRuns,
          bestIntegrity: merged.bestIntegrity,
          totalSyncJumps: merged.totalSyncJumps,
          bestScore: merged.bestScore,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }

    return saveLocalProfile({ ...merged, uid: user.uid });
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveEquippedCargoSkin(
  skinId: CargoSkinId,
  currentProfile: PlayerProfileData,
): Promise<PlayerProfileData> {
  const unlocked = evaluateUnlockedSkins(currentProfile);
  if (!unlocked.includes(skinId)) {
    throw new Error('Skin kargo ini belum terbuka. Selesaikan milestone terlebih dahulu.');
  }
  const updated = saveLocalProfile({
    ...currentProfile,
    unlockedSkins: unlocked,
    equippedSkin: skinId,
  });

  const user = auth.currentUser;
  if (!user) return updated;

  const path = `user_profiles/${user.uid}`;
  try {
    await setDoc(
      doc(db, 'user_profiles', user.uid),
      {
        uid: user.uid,
        unlockedSkins: updated.unlockedSkins,
        equippedSkin: updated.equippedSkin,
        completedRuns: updated.completedRuns,
        bestIntegrity: updated.bestIntegrity,
        totalSyncJumps: updated.totalSyncJumps,
        bestScore: updated.bestScore,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    return { ...updated, uid: user.uid };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function recordVictoryMilestones(params: {
  currentProfile: PlayerProfileData;
  integrityPct: number;
  syncJumps: number;
  compositeScore: number;
}): Promise<{ profile: PlayerProfileData; newlyUnlocked: CargoSkinId[] }> {
  const prev = sanitizeProfile(params.currentProfile);
  const nextBase: PlayerProfileData = {
    ...prev,
    completedRuns: prev.completedRuns + 1,
    bestIntegrity: Math.max(prev.bestIntegrity, Math.round(params.integrityPct)),
    totalSyncJumps: prev.totalSyncJumps + Math.max(0, Math.round(params.syncJumps)),
    bestScore: Math.max(prev.bestScore, Math.round(params.compositeScore)),
  };
  const updated = saveLocalProfile(nextBase);
  const newlyUnlocked = updated.unlockedSkins.filter((s) => !prev.unlockedSkins.includes(s));

  const user = auth.currentUser;
  if (user) {
    const path = `user_profiles/${user.uid}`;
    try {
      await setDoc(
        doc(db, 'user_profiles', user.uid),
        {
          uid: user.uid,
          unlockedSkins: updated.unlockedSkins,
          equippedSkin: updated.equippedSkin,
          completedRuns: updated.completedRuns,
          bestIntegrity: updated.bestIntegrity,
          totalSyncJumps: updated.totalSyncJumps,
          bestScore: updated.bestScore,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  return { profile: updated, newlyUnlocked };
}
