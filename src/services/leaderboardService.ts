import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { CARGO_MODIFIERS } from '../data/routes';
import type { CargoModifierId, CargoType, LeaderboardEntry, RouteThemeId } from '../types/game';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup Firestore connectivity probe
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function computeCompositeScore(
  integrityPct: number,
  elapsedSec: number,
  syncJumps: number,
  cargoModifier: CargoModifierId = 'balanced',
  comboMax = 1,
): number {
  const stabilityPts = Math.max(0, Math.min(100, integrityPct)) * 25;
  const speedPts = Math.max(0, 300 - Math.max(3, elapsedSec)) * 6;
  const coopPts = Math.max(0, Math.min(50, syncJumps)) * 20;
  const comboPts = Math.max(0, Math.round((comboMax - 1) * 180));
  const mult = CARGO_MODIFIERS[cargoModifier]?.scoreMult ?? 1;
  return Math.round((stabilityPts + speedPts + coopPts + comboPts) * mult);
}

export function subscribeAuth(cb: (user: User | null) => void) {
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function fetchTopLeaderboard(routeFilter?: RouteThemeId | 'all'): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard_entries';
  try {
    const colRef = collection(db, path);
    const q =
      routeFilter && routeFilter !== 'all'
        ? query(
            colRef,
            where('routeId', '==', routeFilter),
            where('compositeScore', '>=', 0),
            orderBy('compositeScore', 'desc'),
            limit(25),
          )
        : query(colRef, where('compositeScore', '>=', 0), orderBy('compositeScore', 'desc'), limit(30));

    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<LeaderboardEntry, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchDailyTop3(dateKey: string): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard_entries';
  try {
    const colRef = collection(db, path);
    const q = query(
      colRef,
      where('dailyDate', '==', dateKey),
      where('compositeScore', '>=', 0),
      orderBy('compositeScore', 'desc'),
      limit(3),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<LeaderboardEntry, 'id'>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitLeaderboardEntry(params: {
  playerName: string;
  partnerName?: string;
  routeId: RouteThemeId;
  cargoType: CargoType;
  cargoModifier?: CargoModifierId;
  comboMax?: number;
  mode: 'coop' | 'practice';
  elapsedSec: number;
  integrityPct: number;
  syncJumps: number;
  dailyDate?: string;
}): Promise<LeaderboardEntry> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Silakan masuk dengan akun Google terlebih dahulu untuk menyimpan skor ke Leaderboard Global.');
  }

  const path = 'leaderboard_entries';
  const cleanName = params.playerName.trim().slice(0, 24) || user.displayName?.slice(0, 24) || 'Kurir';
  const cleanPartner = params.partnerName?.trim().slice(0, 24);
  const clampedElapsed = Math.max(3, Math.min(3600, Math.round(params.elapsedSec * 10) / 10));
  const clampedIntegrity = Math.max(1, Math.min(100, Math.round(params.integrityPct)));
  const clampedSync = Math.max(0, Math.min(500, Math.round(params.syncJumps)));
  const compositeScore = computeCompositeScore(
    clampedIntegrity,
    clampedElapsed,
    clampedSync,
    params.cargoModifier || 'balanced',
    params.comboMax ?? 1,
  );

  const payload: Record<string, unknown> = {
    authorUid: user.uid,
    playerName: cleanName,
    routeId: params.routeId,
    cargoType: params.cargoType,
    mode: params.mode,
    elapsedSec: clampedElapsed,
    integrityPct: clampedIntegrity,
    syncJumps: clampedSync,
    compositeScore,
    createdAt: serverTimestamp(),
  };

  if (cleanPartner) {
    payload.partnerName = cleanPartner;
  }

  const cleanDaily =
    params.dailyDate && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(params.dailyDate)
      ? params.dailyDate
      : undefined;
  if (cleanDaily) {
    payload.dailyDate = cleanDaily;
  }

  try {
    const docRef = await addDoc(collection(db, path), payload);
    return {
      id: docRef.id,
      authorUid: user.uid,
      playerName: cleanName,
      partnerName: cleanPartner,
      routeId: params.routeId,
      cargoType: params.cargoType,
      mode: params.mode,
      elapsedSec: clampedElapsed,
      integrityPct: clampedIntegrity,
      syncJumps: clampedSync,
      compositeScore,
      dailyDate: cleanDaily,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
