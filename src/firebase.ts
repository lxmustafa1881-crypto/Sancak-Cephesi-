import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { MapId, Side, UserProfile } from './game/data.ts';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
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
  path: string | null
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

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function subscribeFirebaseAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

const USERNAME_RE = /^[a-zA-Z0-9_çğıöşüÇĞİÖŞÜ]+$/;
const ID_RE = /^[a-zA-Z0-9_\-]+$/;

function sanitizeUsername(raw: string, fallbackEmail?: string | null): string {
  const trimmed = raw.trim().slice(0, 20);
  if (trimmed.length >= 3 && USERNAME_RE.test(trimmed)) return trimmed;
  const fromEmail = (fallbackEmail || '').split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20);
  if (fromEmail.length >= 3) return fromEmail;
  return 'Komutan';
}

function sanitizeIdList(items: string[], maxLen: number): string[] {
  return items
    .filter((v) => typeof v === 'string' && v.length >= 1 && v.length <= 40 && ID_RE.test(v))
    .slice(0, maxLen);
}

function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/email-already-in-use') return 'Bu e-posta adresi zaten kayıtlı.';
  if (code === 'auth/invalid-email') return 'Geçerli bir e-posta adresi gir.';
  if (code === 'auth/weak-password') return 'Şifre en az 6 karakter olmalıdır.';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'E-posta veya şifre hatalı.';
  }
  if (code === 'auth/too-many-requests') return 'Çok fazla deneme yapıldı. Biraz sonra tekrar dene.';
  if (code === 'auth/operation-not-allowed') {
    return 'Firebase Konsolunda Authentication → E-posta/Şifre giriş yöntemini etkinleştirmen gerekiyor.';
  }
  return err instanceof Error ? err.message : 'Firebase kimlik doğrulama başarısız.';
}

export async function registerWithFirebaseEmail(
  email: string,
  password: string,
  username: string
): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanUser = sanitizeUsername(username, cleanEmail);
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  await updateProfile(cred.user, { displayName: cleanUser });
  await sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
}

export async function loginWithFirebaseEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  return cred.user;
}

export async function logoutFirebase(): Promise<void> {
  if (auth.currentUser) {
    await signOut(auth);
  }
}

export async function resendFirebaseVerification(): Promise<void> {
  if (!auth.currentUser) throw new Error('Önce e-posta hesabınla giriş yap.');
  await sendEmailVerification(auth.currentUser);
}

export async function refreshFirebaseUser(): Promise<User | null> {
  const user = auth.currentUser;
  if (!user) return null;
  await reload(user);
  await user.getIdToken(true);
  return auth.currentUser;
}

export interface CloudProfileSnapshot {
  username: string;
  achievementPoints: number;
  money: number;
  wins: number;
  losses: number;
  unlockedCommanders: string[];
  unlockedSoldiers: string[];
  unlockedVehicles: string[];
  selectedCommander: string;
  selectedSoldiers: string[];
  selectedVehicles: string[];
}

export async function loadProfileFromFirestore(user: User): Promise<CloudProfileSnapshot | null> {
  if (!user) return null;
  const userPath = `users/${user.uid}`;
  try {
    const snap = await getDocFromServer(doc(db, 'users', user.uid)).catch(() => getDoc(doc(db, 'users', user.uid)));
    if (!snap.exists()) return null;
    const d = snap.data() as Record<string, unknown>;
    return {
      username: sanitizeUsername(typeof d.username === 'string' ? d.username : user.displayName || '', user.email),
      achievementPoints: clampNum(Number(d.achievementPoints ?? 0), 0, 10000000),
      money: clampNum(Number(d.money ?? 0), 0, 100000000),
      wins: clampNum(Number(d.wins ?? 0), 0, 1000000),
      losses: clampNum(Number(d.losses ?? 0), 0, 1000000),
      unlockedCommanders: sanitizeIdList(Array.isArray(d.unlockedCommanders) ? (d.unlockedCommanders as string[]) : [], 20),
      unlockedSoldiers: sanitizeIdList(Array.isArray(d.unlockedSoldiers) ? (d.unlockedSoldiers as string[]) : [], 20),
      unlockedVehicles: sanitizeIdList(Array.isArray(d.unlockedVehicles) ? (d.unlockedVehicles as string[]) : [], 30),
      selectedCommander:
        typeof d.selectedCommander === 'string' && ID_RE.test(d.selectedCommander)
          ? d.selectedCommander.slice(0, 40)
          : 'mehmet',
      selectedSoldiers: sanitizeIdList(Array.isArray(d.selectedSoldiers) ? (d.selectedSoldiers as string[]) : [], 20),
      selectedVehicles: sanitizeIdList(Array.isArray(d.selectedVehicles) ? (d.selectedVehicles as string[]) : [], 30),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

export async function syncProfileToFirestore(user: User, profile: UserProfile): Promise<boolean> {
  if (!user.emailVerified || !user.email) return false;
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;
  const publicPath = `publicProfiles/${uid}`;

  const username = sanitizeUsername(profile.username || user.displayName || '', user.email);
  const selectedCommander = ID_RE.test(profile.selectedCommander)
    ? profile.selectedCommander.slice(0, 40)
    : 'mehmet';
  const achievementPoints = clampNum(profile.achievementPoints, 0, 10000000);
  const money = clampNum(profile.money, 0, 100000000);
  const wins = clampNum(profile.wins, 0, 1000000);
  const losses = clampNum(profile.losses, 0, 1000000);
  const unlockedCommanders = sanitizeIdList(profile.unlockedCommanders, 20);
  const unlockedSoldiers = sanitizeIdList(profile.unlockedSoldiers, 20);
  const unlockedVehicles = sanitizeIdList(profile.unlockedVehicles, 30);
  const selectedSoldiers = sanitizeIdList(profile.selectedSoldiers, 20);
  const selectedVehicles = sanitizeIdList(profile.selectedVehicles, 30);

  try {
    const userRef = doc(db, 'users', uid);
    const privRef = doc(db, 'users', uid, 'private', 'info');
    const pubRef = doc(db, 'publicProfiles', uid);
    const existingSnap = await getDoc(userRef);

    if (!existingSnap.exists()) {
      const batch = writeBatch(db);
      batch.set(userRef, {
        uid,
        username,
        achievementPoints,
        money,
        wins,
        losses,
        unlockedCommanders,
        unlockedSoldiers,
        unlockedVehicles,
        selectedCommander,
        selectedSoldiers,
        selectedVehicles,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(privRef, {
        uid,
        email: user.email.slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(pubRef, {
        uid,
        username,
        achievementPoints,
        wins,
        losses,
        selectedCommander,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return true;
    }

    const existingData = existingSnap.data();
    const privSnap = await getDoc(privRef);
    const pubSnap = await getDoc(pubRef);
    const batch = writeBatch(db);
    batch.update(userRef, {
      username,
      achievementPoints,
      money,
      wins,
      losses,
      unlockedCommanders,
      unlockedSoldiers,
      unlockedVehicles,
      selectedCommander,
      selectedSoldiers,
      selectedVehicles,
      createdAt: existingData.createdAt,
      updatedAt: serverTimestamp(),
    });
    if (!privSnap.exists()) {
      batch.set(privRef, {
        uid,
        email: user.email.slice(0, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (privSnap.data().email !== user.email) {
      batch.update(privRef, {
        email: user.email.slice(0, 128),
        updatedAt: serverTimestamp(),
      });
    }
    if (!pubSnap.exists()) {
      batch.set(pubRef, {
        uid,
        username,
        achievementPoints,
        wins,
        losses,
        selectedCommander,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(pubRef, {
        username,
        achievementPoints,
        wins,
        losses,
        selectedCommander,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${userPath} | ${privatePath} | ${publicPath}`);
  }
}

export async function recordMatchInFirestore(
  user: User,
  payload: { matchId: string; mapId: MapId; mode: 'bot' | 'mp'; side: Side; won: boolean }
): Promise<void> {
  if (!user.emailVerified) return;
  const safeId = payload.matchId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  if (!safeId) return;
  const path = `matches/${safeId}`;
  try {
    await setDoc(doc(db, 'matches', safeId), {
      id: safeId,
      ownerUid: user.uid,
      mapId: payload.mapId,
      mode: payload.mode,
      side: payload.side,
      won: Boolean(payload.won),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
