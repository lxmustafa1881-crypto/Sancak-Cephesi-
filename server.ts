import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ATTACKER_HQ_MAX_HP,
  COMMANDER_MAP,
  DEFAULT_UNLOCKED_COMMANDERS,
  DEFAULT_UNLOCKED_SOLDIERS,
  DEFAULT_UNLOCKED_VEHICLES,
  MAP_BY_ID,
  MATCH_LOSS_MONEY,
  MATCH_LOSS_POINTS,
  MATCH_WIN_MONEY,
  MATCH_WIN_POINTS,
  MAX_ATTACKER_POWER,
  UNIT_MAP,
  getPackEntries,
  type AdminPlayerSummary,
  type AdonisIncident,
  type AdonisIncidentDetail,
  type AdonisIncidentReason,
  type AdonisReplayFrame,
  type Announcement,
  type BotDifficulty,
  type InventoryItem,
  type MapId,
  type MatchState,
  type ModeratorPermissions,
  type ModeratorRank,
  type ModeratorSummary,
  type PackEntry,
  type RoomSummary,
  type Side,
  type StoreItem,
  type SupportTicket,
  type UserProfile,
} from './src/game/data.ts';
import { createMatchState, deployStorePack, spawnUnit, stepMatchState } from './src/game/engine.ts';

const PORT = Number(process.env.PORT || 3000);
const ENV_ADMIN_PASSCODE = (process.env.ADMIN_PASSCODE || '').trim();
const IS_PROD = process.env.NODE_ENV === 'production';

// Firebase config (for zero-IAM ID token verification + user-scoped Firestore REST restore)
const FIREBASE_CFG = (() => {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
    return {
      projectId: parsed.projectId || '',
      firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
    };
  } catch {
    return { projectId: '', firestoreDatabaseId: '(default)' };
  }
})();

// Safe confined store path
const BASE_DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(BASE_DATA_DIR, 'store.json');
if (!STORE_PATH.startsWith(BASE_DATA_DIR + path.sep)) {
  throw new Error('Invalid store path configuration.');
}

interface StoredAccount extends UserProfile {
  usernameKey: string;
  passwordSalt: string;
  passwordHash: string;
  awardedMatchIds: string[];
  bannedPermanent: boolean;
  bannedUntil: number | null;
  banReason: string | null;
  createdAt: string;
}

interface StoredModerator {
  usernameKey: string;
  username: string;
  passwordSalt: string;
  passwordHash: string;
  rank: ModeratorRank;
  permissions: ModeratorPermissions;
  createdAt: string;
}

interface AdminCredential {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface StoreData {
  sessionSecret?: string;
  accounts: Record<string, StoredAccount>;
  tickets: SupportTicket[];
  announcements: Announcement[];
  storeItems: StoreItem[];
  moderators: Record<string, StoredModerator>;
  adonisIncidents: AdonisIncidentDetail[];
  adminCredential: AdminCredential | null;
  adminResetPending?: boolean;
}

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(BASE_DATA_DIR)) fs.mkdirSync(BASE_DATA_DIR, { recursive: true });
    if (!fs.existsSync(STORE_PATH)) {
      const initial: StoreData = {
        accounts: {},
        tickets: [],
        announcements: [
          {
            id: 'welcome_1',
            title: 'Sancak Cephesi Yayında',
            body: `5 sıralı sektör, ${ATTACKER_HQ_MAX_HP} canlı karargah, güncellenen uçak fiyatları (1000 Para) ve yeni mağaza sistemi aktif. İyi harekâtlar!`,
            priority: 'onemli',
            author: 'Sistem',
            createdAt: new Date().toISOString(),
          },
        ],
        storeItems: [],
        moderators: {},
        adonisIncidents: [],
        adminCredential: null,
      };
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      sessionSecret: typeof parsed.sessionSecret === 'string' && parsed.sessionSecret.length >= 32 ? parsed.sessionSecret : undefined,
      accounts: parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
      announcements: Array.isArray(parsed.announcements) ? parsed.announcements : [],
      storeItems: Array.isArray(parsed.storeItems) ? parsed.storeItems : [],
      moderators: parsed.moderators && typeof parsed.moderators === 'object' ? parsed.moderators : {},
      adonisIncidents: Array.isArray(parsed.adonisIncidents) ? parsed.adonisIncidents : [],
      adminCredential: parsed.adminCredential ?? null,
      adminResetPending: Boolean(parsed.adminResetPending),
    };
  } catch {
    return {
      accounts: {},
      tickets: [],
      announcements: [],
      storeItems: [],
      moderators: {},
      adonisIncidents: [],
      adminCredential: null,
    };
  }
}

const store: StoreData = loadStore();
const revokedTokens = new Set<string>();

function persistStore(): void {
  try {
    if (!fs.existsSync(BASE_DATA_DIR)) fs.mkdirSync(BASE_DATA_DIR, { recursive: true });
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

const SESSION_SECRET = (() => {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (!store.sessionSecret) {
    store.sessionSecret = crypto.randomBytes(32).toString('hex');
    persistStore();
  }
  return store.sessionSecret;
})();

function normalizeKey(raw: string): string {
  return raw.trim().toLowerCase();
}

function findAccount(rawUsername: string): { key: string; account: StoredAccount } | null {
  const key = normalizeKey(rawUsername);
  if (store.accounts[key]) return { key, account: store.accounts[key] };
  const trLower = rawUsername.trim().toLocaleLowerCase('tr-TR');
  for (const [k, acc] of Object.entries(store.accounts)) {
    if (acc.username.toLocaleLowerCase('tr-TR') === trLower || acc.username.toLowerCase() === key) {
      return { key: k, account: acc };
    }
  }
  return null;
}

const ADMIN_USERNAME = 'MustafaFrizcthe1';
const ADMIN_KEY = normalizeKey(ADMIN_USERNAME);
const ADMIN_DEFAULT_SALT = 'b6c9798e456ea332b37eeeceb6bbff56';
const ADMIN_DEFAULT_HASH = '86405fcdabb39f06f03627724653352ea47c30d3710c3421b82a68b61d9d83327c98847fc022ed9eb09af97f0668fb7501f72b00141357795d6dd09fd5766c1e';

function ensureAdminAccount(): void {
  const existing = store.accounts[ADMIN_KEY];
  if (!existing) {
    store.accounts[ADMIN_KEY] = {
      usernameKey: ADMIN_KEY,
      username: ADMIN_USERNAME,
      passwordSalt: ADMIN_DEFAULT_SALT,
      passwordHash: ADMIN_DEFAULT_HASH,
      achievementPoints: 0,
      money: 0,
      wins: 0,
      losses: 0,
      unlockedCommanders: [...DEFAULT_UNLOCKED_COMMANDERS],
      unlockedSoldiers: [...DEFAULT_UNLOCKED_SOLDIERS],
      unlockedVehicles: [...DEFAULT_UNLOCKED_VEHICLES],
      selectedCommander: 'mehmet',
      selectedSoldiers: [...DEFAULT_UNLOCKED_SOLDIERS],
      selectedVehicles: [...DEFAULT_UNLOCKED_VEHICLES],
      inventory: [],
      awardedMatchIds: [],
      bannedPermanent: false,
      bannedUntil: null,
      banReason: null,
      createdAt: new Date().toISOString(),
    };
    persistStore();
  } else if (existing.username !== ADMIN_USERNAME) {
    existing.username = ADMIN_USERNAME;
    persistStore();
  }
  if (store.moderators[ADMIN_KEY]) {
    delete store.moderators[ADMIN_KEY];
    persistStore();
  }
}

ensureAdminAccount();

function isValidUsername(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 20) return false;
  return /^[a-zA-Z0-9_ğüşıöçĞÜŞİÖÇ]+$/.test(trimmed);
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyPassword(password: string, saltHex: string, expectedHex: string): boolean {
  const actual = Buffer.from(hashPassword(password, saltHex), 'hex');
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function safeEqualText(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

interface TokenPayload {
  sub: string;
  role: 'player' | 'admin' | 'mod';
  jti: string;
  iat: number;
}

function signToken(sub: string, role: 'player' | 'admin' | 'mod'): string {
  const payload = Buffer.from(
    JSON.stringify({ sub, role, jti: crypto.randomBytes(12).toString('hex'), iat: Date.now() }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string, expectedRole?: 'player' | 'admin' | 'mod'): TokenPayload | null {
  if (!token || revokedTokens.has(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as TokenPayload;
    if (!data.sub || !data.role) return null;
    if (expectedRole && data.role !== expectedRole) return null;
    if (data.role === 'player' && !store.accounts[data.sub]) return null;
    if (data.role === 'mod' && !store.moderators[data.sub]) return null;
    return data;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie || '';
  const out: Record<string, string> = {};
  raw.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  });
  return out;
}

function setPersistentPlayerCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const attrs = [
    `sc_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${60 * 60 * 24 * 365}`, // 1 yıl — cihazdan silinmedikçe tekrar şifre istemez!
    isHttps ? 'Secure' : '',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    isHttps ? 'Partitioned' : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearPlayerCookie(req: Request, res: Response): void {
  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const attrs = [
    'sc_session=',
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    isHttps ? 'Secure' : '',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    isHttps ? 'Partitioned' : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function checkBanMessage(acc: StoredAccount): string | null {
  if (acc.bannedPermanent) {
    return `Hesabın kalıcı olarak yasaklandı.${acc.banReason ? ` Sebep: ${acc.banReason}` : ''}`;
  }
  if (acc.bannedUntil && acc.bannedUntil > Date.now()) {
    const minsLeft = Math.max(1, Math.ceil((acc.bannedUntil - Date.now()) / 60000));
    const hrs = Math.floor(minsLeft / 60);
    const remMins = minsLeft % 60;
    const duration = hrs > 0 ? `${hrs} saat ${remMins} dk` : `${minsLeft} dk`;
    return `Hesabın geçici olarak yasaklandı (Kalan: ${duration}).${acc.banReason ? ` Sebep: ${acc.banReason}` : ''}`;
  }
  if (acc.bannedUntil && acc.bannedUntil <= Date.now()) {
    acc.bannedUntil = null;
    acc.banReason = null;
    persistStore();
  }
  return null;
}

function toSafeProfile(acc: StoredAccount): UserProfile {
  const isAdmin = acc.usernameKey === ADMIN_KEY;
  const mod = !isAdmin ? store.moderators[acc.usernameKey] : undefined;
  return {
    username: acc.username,
    achievementPoints: acc.achievementPoints,
    money: acc.money,
    wins: acc.wins,
    losses: acc.losses,
    unlockedCommanders: [...acc.unlockedCommanders],
    unlockedSoldiers: [...acc.unlockedSoldiers],
    unlockedVehicles: [...acc.unlockedVehicles],
    selectedCommander: acc.selectedCommander,
    selectedSoldiers: [...acc.selectedSoldiers],
    selectedVehicles: [...acc.selectedVehicles],
    inventory: Array.isArray(acc.inventory)
      ? acc.inventory.map((i) => ({
          ...i,
          items: Array.isArray(i.items) ? i.items.map((e) => ({ ...e })) : undefined,
        }))
      : [],
    staffRole: isAdmin ? 'admin' : mod ? 'mod' : null,
    modRank: mod?.rank,
    modPermissions: isAdmin
      ? { canReplyTickets: true, canBan: true, canAnnounce: true, canManageStore: true, canViewAdonis: true }
      : mod
        ? { ...mod.permissions, canViewAdonis: Boolean(mod.permissions.canViewAdonis) }
        : undefined,
  };
}

function extractBearer(req: Request): string {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  return '';
}

function getPlayerKeyFromReq(req: Request): string | null {
  const bearer = extractBearer(req);
  if (bearer) {
    const payload = verifyToken(bearer, 'player');
    if (payload) return payload.sub;
  }
  const cookieToken = parseCookies(req).sc_session;
  if (cookieToken) {
    const payload = verifyToken(cookieToken, 'player');
    if (payload) return payload.sub;
  }
  return null;
}

interface AuthedRequest extends Request {
  usernameKey?: string;
}

interface StaffRequest extends Request {
  staffRole?: 'admin' | 'mod';
  staffName?: string;
  staffPermissions?: ModeratorPermissions;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const key = getPlayerKeyFromReq(req);
  if (!key || !store.accounts[key]) {
    res.status(401).json({ error: 'Oturum geçersiz. Lütfen tekrar giriş yap.' });
    return;
  }
  const banMsg = checkBanMessage(store.accounts[key]);
  if (banMsg) {
    res.status(403).json({ error: banMsg });
    return;
  }
  req.usernameKey = key;
  next();
}

function requireStaff(requiredPerm?: keyof ModeratorPermissions) {
  return (req: StaffRequest, res: Response, next: NextFunction): void => {
    const token = extractBearer(req);
    const payload = verifyToken(token);
    if (!payload || (payload.role !== 'admin' && payload.role !== 'mod')) {
      res.status(401).json({ error: 'Yetkili oturumu gerekli.' });
      return;
    }

    if (payload.role === 'admin') {
      req.staffRole = 'admin';
      req.staffName = 'Admin';
      req.staffPermissions = {
        canReplyTickets: true,
        canBan: true,
        canAnnounce: true,
        canManageStore: true,
        canViewAdonis: true,
      };
      next();
      return;
    }

    const mod = store.moderators[payload.sub];
    if (!mod) {
      res.status(401).json({ error: 'Moderatör hesabı artık aktif değil.' });
      return;
    }
    const modPerms: ModeratorPermissions = {
      ...mod.permissions,
      canViewAdonis: Boolean(mod.permissions.canViewAdonis),
    };
    if (requiredPerm && !modPerms[requiredPerm]) {
      res.status(403).json({ error: 'Bu işlem için yetkin yok.' });
      return;
    }
    req.staffRole = 'mod';
    req.staffName = `${mod.rank} ${mod.username}`;
    req.staffPermissions = modPerms;
    next();
  };
}

function verifyAdminPassword(candidate: string): boolean {
  if (store.adminResetPending) return false;
  if (store.adminCredential) {
    return verifyPassword(candidate, store.adminCredential.salt, store.adminCredential.hash);
  }
  if (ENV_ADMIN_PASSCODE.length > 0) {
    return safeEqualText(candidate, ENV_ADMIN_PASSCODE);
  }
  return false;
}

function applyMatchOutcomeToAccount(acc: StoredAccount, matchId: string, won: boolean): UserProfile {
  if (!acc.awardedMatchIds.includes(matchId)) {
    acc.awardedMatchIds.push(matchId);
    if (acc.awardedMatchIds.length > 200) {
      acc.awardedMatchIds = acc.awardedMatchIds.slice(-150);
    }
    if (won) {
      acc.achievementPoints += MATCH_WIN_POINTS;
      acc.money += MATCH_WIN_MONEY;
      acc.wins += 1;
    } else {
      acc.achievementPoints += MATCH_LOSS_POINTS;
      acc.money += MATCH_LOSS_MONEY;
      acc.losses += 1;
    }

    // Limited-use store packs decrement after each match and delete at 0!
    if (Array.isArray(acc.inventory) && acc.inventory.length > 0) {
      acc.inventory = acc.inventory
        .map((item) => ({ ...item, remainingMatches: item.remainingMatches - 1 }))
        .filter((item) => item.remainingMatches > 0);
    }

    persistStore();
  }
  return toSafeProfile(acc);
}

// ==========================================
// Express REST API
// ==========================================
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));

// Verify Origin matches Host on cookie-authenticated unsafe requests (CSRF guard)
app.use((req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !extractBearer(req) && parseCookies(req).sc_session) {
    const origin = req.headers.origin;
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    if (origin && host) {
      try {
        if (new URL(origin).host !== host) {
          res.status(403).json({ error: 'Geçersiz istek kaynağı.' });
          return;
        }
      } catch {
        res.status(403).json({ error: 'Geçersiz istek kaynağı.' });
        return;
      }
    }
  }
  next();
});

// Auto-restore persistent session from HttpOnly cookie (single sign-in per phone!)
app.get('/api/auth/session', (req: Request, res: Response) => {
  const cookieToken = parseCookies(req).sc_session;
  if (!cookieToken) {
    res.json({ authenticated: false });
    return;
  }
  const payload = verifyToken(cookieToken, 'player');
  if (!payload || !store.accounts[payload.sub]) {
    clearPlayerCookie(req, res);
    res.json({ authenticated: false });
    return;
  }
  const acc = store.accounts[payload.sub];
  const banMsg = checkBanMessage(acc);
  if (banMsg) {
    clearPlayerCookie(req, res);
    res.status(403).json({ authenticated: false, error: banMsg });
    return;
  }
  res.json({ authenticated: true, token: cookieToken, profile: toSafeProfile(acc) });
});

app.post('/api/auth/register', (req: Request, res: Response) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!isValidUsername(username)) {
    res.status(400).json({ error: 'Kullanıcı adı 3-20 karakter olmalı (harf, rakam, alt çizgi).' });
    return;
  }
  if (password.length < 4 || password.length > 64) {
    res.status(400).json({ error: 'Şifre en az 4 karakter olmalıdır.' });
    return;
  }

  const key = normalizeKey(username);
  if (store.accounts[key] || findAccount(username)) {
    res.status(409).json({ error: 'Bu kullanıcı adı zaten kayıtlı.' });
    return;
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashPassword(password, salt);

  const account: StoredAccount = {
    usernameKey: key,
    username,
    passwordSalt: salt,
    passwordHash: hash,
    achievementPoints: 0,
    money: 0,
    wins: 0,
    losses: 0,
    unlockedCommanders: [...DEFAULT_UNLOCKED_COMMANDERS],
    unlockedSoldiers: [...DEFAULT_UNLOCKED_SOLDIERS],
    unlockedVehicles: [...DEFAULT_UNLOCKED_VEHICLES],
    selectedCommander: 'mehmet',
    selectedSoldiers: [...DEFAULT_UNLOCKED_SOLDIERS],
    selectedVehicles: [...DEFAULT_UNLOCKED_VEHICLES],
    inventory: [],
    awardedMatchIds: [],
    bannedPermanent: false,
    bannedUntil: null,
    banReason: null,
    createdAt: new Date().toISOString(),
  };

  store.accounts[key] = account;
  persistStore();

  const token = signToken(key, 'player');
  setPersistentPlayerCookie(req, res, token);
  res.status(201).json({ token, profile: toSafeProfile(account) });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  const found = findAccount(username);
  if (!found || !verifyPassword(password, found.account.passwordSalt, found.account.passwordHash)) {
    res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.' });
    return;
  }
  const { key, account } = found;

  const banMsg = checkBanMessage(account);
  if (banMsg) {
    res.status(403).json({ error: banMsg });
    return;
  }

  const token = signToken(key, 'player');
  setPersistentPlayerCookie(req, res, token);
  res.json({ token, profile: toSafeProfile(account) });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const bearer = extractBearer(req);
  const cookieToken = parseCookies(req).sc_session;
  if (bearer) revokedTokens.add(bearer);
  if (cookieToken) revokedTokens.add(cookieToken);
  clearPlayerCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  res.json({ profile: toSafeProfile(store.accounts[req.usernameKey!]) });
});

let cachedCerts: { certs: Record<string, string>; expiresAt: number } = { certs: {}, expiresAt: 0 };

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < cachedCerts.expiresAt && Object.keys(cachedCerts.certs).length > 0) {
    return cachedCerts.certs;
  }
  const resp = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!resp.ok) throw new Error('Firebase sertifikaları alınamadı.');
  const cc = resp.headers.get('cache-control') || '';
  const match = cc.match(/max-age=(\d+)/i);
  const maxAgeSec = match ? Math.max(60, Number(match[1])) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  cachedCerts = { certs, expiresAt: Date.now() + maxAgeSec * 1000 };
  return certs;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{ uid: string; emailVerified: boolean } | null> {
  if (!FIREBASE_CFG.projectId || !idToken) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: { aud?: string; iss?: string; sub?: string; exp?: number; iat?: number; email_verified?: boolean };
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as { alg?: string; kid?: string };
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email_verified?: boolean;
    };
  } catch {
    return null;
  }
  if (header.alg !== 'RS256' || !header.kid) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_CFG.projectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_CFG.projectId}`) return null;
  if (!payload.sub || payload.sub.length > 128) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

  const certs = await getFirebasePublicCerts();
  const cert = certs[header.kid];
  if (!cert) return null;
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const ok = verifier.verify(cert, Buffer.from(sigB64, 'base64url'));
  if (!ok) return null;
  return { uid: payload.sub, emailVerified: Boolean(payload.email_verified) };
}

function readFsNumber(field: unknown, min: number, max: number): number | null {
  if (!field || typeof field !== 'object') return null;
  const f = field as { integerValue?: string; doubleValue?: number };
  const raw = f.integerValue !== undefined ? Number(f.integerValue) : typeof f.doubleValue === 'number' ? f.doubleValue : NaN;
  if (!Number.isFinite(raw)) return null;
  return Math.max(min, Math.min(max, Math.round(raw)));
}

function readFsStringArray(field: unknown, allowedSet?: Record<string, unknown>): string[] {
  if (!field || typeof field !== 'object') return [];
  const arr = (field as { arrayValue?: { values?: Array<{ stringValue?: string }> } }).arrayValue?.values;
  if (!Array.isArray(arr)) return [];
  return arr
    .map((v) => (typeof v?.stringValue === 'string' ? v.stringValue.trim() : ''))
    .filter((id) => id.length > 0 && (!allowedSet || Boolean(allowedSet[id])));
}

app.post('/api/auth/firebase-sync', requireAuth, async (req: AuthedRequest, res: Response) => {
  const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
  if (!idToken || !FIREBASE_CFG.projectId) {
    res.json({ profile: toSafeProfile(store.accounts[req.usernameKey!]) });
    return;
  }
  try {
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified || !verified.emailVerified) {
      res.status(401).json({ error: 'Firebase kimliği doğrulanamadı.' });
      return;
    }
    const dbId = encodeURIComponent(FIREBASE_CFG.firestoreDatabaseId || '(default)');
    const uid = encodeURIComponent(verified.uid);
    const fsRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_CFG.projectId)}/databases/${dbId}/documents/users/${uid}`,
      { headers: { Authorization: `Bearer ${idToken}` } }
    );
    const acc = store.accounts[req.usernameKey!];
    if (!fsRes.ok) {
      res.json({ profile: toSafeProfile(acc) });
      return;
    }
    const docJson = (await fsRes.json()) as { fields?: Record<string, unknown> };
    const fields = docJson.fields;
    if (!fields) {
      res.json({ profile: toSafeProfile(acc) });
      return;
    }

    const cloudPoints = readFsNumber(fields.achievementPoints, 0, 10000000);
    const cloudMoney = readFsNumber(fields.money, 0, 100000000);
    const cloudWins = readFsNumber(fields.wins, 0, 1000000);
    const cloudLosses = readFsNumber(fields.losses, 0, 1000000);

    const isFreshLocal = acc.achievementPoints === 0 && acc.wins === 0 && acc.losses === 0 && acc.money === 0;
    if (cloudPoints !== null) acc.achievementPoints = Math.max(acc.achievementPoints, cloudPoints);
    if (cloudWins !== null) acc.wins = Math.max(acc.wins, cloudWins);
    if (cloudLosses !== null) acc.losses = Math.max(acc.losses, cloudLosses);
    if (cloudMoney !== null && (isFreshLocal || cloudMoney > acc.money)) {
      acc.money = cloudMoney;
    }

    const cloudCmds = readFsStringArray(fields.unlockedCommanders, COMMANDER_MAP);
    for (const id of cloudCmds) {
      if (!acc.unlockedCommanders.includes(id)) acc.unlockedCommanders.push(id);
    }
    const cloudSoldiers = readFsStringArray(fields.unlockedSoldiers, UNIT_MAP);
    for (const id of cloudSoldiers) {
      if (UNIT_MAP[id]?.category === 'soldier' && !acc.unlockedSoldiers.includes(id)) {
        acc.unlockedSoldiers.push(id);
      }
    }
    const cloudVehicles = readFsStringArray(fields.unlockedVehicles, UNIT_MAP);
    for (const id of cloudVehicles) {
      const cat = UNIT_MAP[id]?.category;
      if ((cat === 'ground_vehicle' || cat === 'air') && !acc.unlockedVehicles.includes(id)) {
        acc.unlockedVehicles.push(id);
      }
    }

    const selCmd = (fields.selectedCommander as { stringValue?: string } | undefined)?.stringValue;
    if (selCmd && acc.unlockedCommanders.includes(selCmd)) {
      acc.selectedCommander = selCmd;
    }
    const selSoldiers = readFsStringArray(fields.selectedSoldiers, UNIT_MAP).filter((id) =>
      acc.unlockedSoldiers.includes(id)
    );
    if (selSoldiers.length > 0 && isFreshLocal) acc.selectedSoldiers = selSoldiers;
    const selVehicles = readFsStringArray(fields.selectedVehicles, UNIT_MAP).filter((id) =>
      acc.unlockedVehicles.includes(id)
    );
    if (selVehicles.length > 0 && isFreshLocal) acc.selectedVehicles = selVehicles;

    persistStore();
    res.json({ profile: toSafeProfile(acc) });
  } catch {
    res.json({ profile: toSafeProfile(store.accounts[req.usernameKey!]) });
  }
});

app.post('/api/account/save-exit', requireAuth, (req: AuthedRequest, res: Response) => {
  const key = req.usernameKey!;
  const acc = store.accounts[key];
  persistStore();
  // Refresh 1-year HttpOnly cookie so player stays logged in after closing the game/APK
  const freshToken = signToken(key, 'player');
  setPersistentPlayerCookie(req, res, freshToken);
  res.json({ ok: true, profile: toSafeProfile(acc) });
});

app.post('/api/account/update-username', requireAuth, (req: AuthedRequest, res: Response) => {
  const newUsername = typeof req.body?.newUsername === 'string' ? req.body.newUsername.trim() : '';
  if (!isValidUsername(newUsername)) {
    res.status(400).json({ error: 'Yeni kullanıcı adı 3-20 karakter olmalı (harf, rakam, alt çizgi).' });
    return;
  }
  const oldKey = req.usernameKey!;
  const newKey = normalizeKey(newUsername);
  if (oldKey === ADMIN_KEY && newKey !== ADMIN_KEY) {
    res.status(403).json({ error: 'Admin hesabının kullanıcı adı değiştirilemez.' });
    return;
  }
  if (newKey !== oldKey && store.accounts[newKey]) {
    res.status(409).json({ error: 'Bu kullanıcı adı zaten kullanılıyor.' });
    return;
  }
  const acc = store.accounts[oldKey];
  acc.username = newUsername;
  if (newKey !== oldKey) {
    acc.usernameKey = newKey;
    store.accounts[newKey] = acc;
    delete store.accounts[oldKey];
    if (store.moderators[oldKey]) {
      const mod = store.moderators[oldKey];
      mod.usernameKey = newKey;
      mod.username = newUsername;
      store.moderators[newKey] = mod;
      delete store.moderators[oldKey];
    }
  } else if (store.moderators[oldKey]) {
    store.moderators[oldKey].username = newUsername;
  }
  persistStore();
  const newToken = signToken(newKey, 'player');
  setPersistentPlayerCookie(req, res, newToken);
  res.json({ token: newToken, profile: toSafeProfile(acc) });
});

app.post('/api/account/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (newPassword.length < 4 || newPassword.length > 64) {
    res.status(400).json({ error: 'Yeni şifre en az 4 karakter olmalıdır.' });
    return;
  }
  const acc = store.accounts[req.usernameKey!];
  if (!verifyPassword(currentPassword, acc.passwordSalt, acc.passwordHash)) {
    res.status(401).json({ error: 'Mevcut şifre hatalı.' });
    return;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  acc.passwordSalt = salt;
  acc.passwordHash = hashPassword(newPassword, salt);
  persistStore();
  res.json({ ok: true, message: 'Şifren başarıyla güncellendi.' });
});

app.post('/api/profile/unlock', requireAuth, (req: AuthedRequest, res: Response) => {
  const account = store.accounts[req.usernameKey!];
  const kind = req.body?.kind;
  const id = typeof req.body?.id === 'string' ? req.body.id : '';

  if (kind === 'commander') {
    const def = COMMANDER_MAP[id];
    if (!def) {
      res.status(400).json({ error: 'Geçersiz komutan.' });
      return;
    }
    if (account.unlockedCommanders.includes(id)) {
      res.json({ profile: toSafeProfile(account) });
      return;
    }
    if (account.money < def.unlockCost) {
      res.status(400).json({ error: `Yetersiz para. Gerekli: ${def.unlockCost} Para.` });
      return;
    }
    account.money -= def.unlockCost;
    account.unlockedCommanders.push(id);
    account.selectedCommander = id;
    persistStore();
    res.json({ profile: toSafeProfile(account) });
    return;
  }

  if (kind === 'soldier' || kind === 'vehicle') {
    const def = UNIT_MAP[id];
    const valid =
      def &&
      (kind === 'soldier'
        ? def.category === 'soldier'
        : def.category === 'ground_vehicle' || def.category === 'air');
    if (!valid || !def) {
      res.status(400).json({ error: 'Geçersiz birim.' });
      return;
    }
    const list = kind === 'soldier' ? account.unlockedSoldiers : account.unlockedVehicles;
    if (list.includes(id)) {
      res.json({ profile: toSafeProfile(account) });
      return;
    }
    if (account.money < def.unlockCost) {
      res.status(400).json({ error: `Yetersiz para. Gerekli: ${def.unlockCost} Para.` });
      return;
    }
    account.money -= def.unlockCost;
    list.push(id);
    const selList = kind === 'soldier' ? account.selectedSoldiers : account.selectedVehicles;
    if (!selList.includes(id)) selList.push(id);
    persistStore();
    res.json({ profile: toSafeProfile(account) });
    return;
  }

  res.status(400).json({ error: 'Geçersiz satın alma türü.' });
});

app.post('/api/profile/equip', requireAuth, (req: AuthedRequest, res: Response) => {
  const account = store.accounts[req.usernameKey!];
  const { commanderId, soldierId, vehicleId } = req.body ?? {};
  if (typeof commanderId === 'string' && account.unlockedCommanders.includes(commanderId)) {
    account.selectedCommander = commanderId;
  }
  if (typeof soldierId === 'string' && account.unlockedSoldiers.includes(soldierId)) {
    if (account.selectedSoldiers.includes(soldierId)) {
      if (account.selectedSoldiers.length > 1) {
        account.selectedSoldiers = account.selectedSoldiers.filter((x) => x !== soldierId);
      }
    } else account.selectedSoldiers.push(soldierId);
  }
  if (typeof vehicleId === 'string' && account.unlockedVehicles.includes(vehicleId)) {
    if (account.selectedVehicles.includes(vehicleId)) {
      if (account.selectedVehicles.length > 1) {
        account.selectedVehicles = account.selectedVehicles.filter((x) => x !== vehicleId);
      }
    } else account.selectedVehicles.push(vehicleId);
  }
  persistStore();
  res.json({ profile: toSafeProfile(account) });
});

app.post('/api/profile/match-result', requireAuth, (req: AuthedRequest, res: Response) => {
  const account = store.accounts[req.usernameKey!];
  const won = Boolean(req.body?.won);
  const rawMatchId = typeof req.body?.matchId === 'string' ? req.body.matchId.slice(0, 64) : `solo_${Date.now()}`;
  const profile = applyMatchOutcomeToAccount(account, rawMatchId, won);
  res.json({ profile });
});

// Announcements & Store (Player facing)
app.get('/api/announcements', (_req: Request, res: Response) => {
  res.json({ announcements: store.announcements });
});

app.get('/api/store', (_req: Request, res: Response) => {
  res.json({ items: store.storeItems });
});

app.post('/api/store/buy', requireAuth, (req: AuthedRequest, res: Response) => {
  const account = store.accounts[req.usernameKey!];
  const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId : '';
  const item = store.storeItems.find((x) => x.id === itemId);
  if (!item) {
    res.status(404).json({ error: 'Mağaza ürünü bulunamadı.' });
    return;
  }
  if (account.money < item.price) {
    res.status(400).json({ error: `Yetersiz para. Gerekli: ${item.price} Para.` });
    return;
  }

  account.money -= item.price;
  if (!Array.isArray(account.inventory)) account.inventory = [];
  const entries = getPackEntries(item);
  const existing = account.inventory.find((i) => i.itemId === item.id);
  if (existing) {
    existing.remainingMatches += item.usesLimit;
    existing.items = entries;
  } else {
    const inv: InventoryItem = {
      itemId: item.id,
      name: item.name,
      unitId: entries[0]?.unitId || item.unitId,
      quantity: entries[0]?.quantity || item.quantity,
      items: entries,
      remainingMatches: item.usesLimit,
    };
    account.inventory.push(inv);
  }
  persistStore();
  res.json({ profile: toSafeProfile(account), message: `${item.name} hesabına eklendi (${item.usesLimit} maç geçerli).` });
});

// Support / Complaints / Suggestions (Player facing)
app.post('/api/support', requireAuth, (req: AuthedRequest, res: Response) => {
  const account = store.accounts[req.usernameKey!];
  const category = typeof req.body?.category === 'string' ? req.body.category.slice(0, 40) : 'Öneri';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 800) : '';
  if (message.length < 5) {
    res.status(400).json({ error: 'Lütfen en az 5 karakterlik bir mesaj yaz.' });
    return;
  }
  const ticket: SupportTicket = {
    id: crypto.randomBytes(6).toString('hex'),
    username: account.username,
    category,
    message,
    createdAt: new Date().toISOString(),
  };
  store.tickets.unshift(ticket);
  if (store.tickets.length > 400) store.tickets = store.tickets.slice(0, 350);
  persistStore();
  res.status(201).json({ ok: true, ticket, message: 'Talebin kaydedildi. Yetkili yanıtını buradan görebilirsin.' });
});

app.get('/api/support/mine', requireAuth, (req: AuthedRequest, res: Response) => {
  const acc = store.accounts[req.usernameKey!];
  const mine = store.tickets.filter((t) => normalizeKey(t.username) === acc.usernameKey);
  res.json({ tickets: mine });
});

// ==========================================
// In-Game Role-Gated & Separate Admin / Mod Portal APIs
// ==========================================
function notifyPlayerProfileUpdated(key: string): void {
  const acc = store.accounts[key];
  if (!acc) return;
  const updatedProfile = toSafeProfile(acc);
  wss.clients.forEach((rawClient) => {
    const client = rawClient as ClientSocket;
    if (client.usernameKey === key) {
      sendJson(client, { type: 'profile:updated', profile: updatedProfile });
    }
  });
}

app.post('/api/staff/enter', requireAuth, (req: AuthedRequest, res: Response) => {
  const key = req.usernameKey!;
  const acc = store.accounts[key];
  if (!acc) {
    res.status(404).json({ error: 'Hesap bulunamadı.' });
    return;
  }
  if (key === ADMIN_KEY) {
    const token = signToken(ADMIN_KEY, 'admin');
    res.json({
      token,
      role: 'admin',
      name: acc.username,
      permissions: { canReplyTickets: true, canBan: true, canAnnounce: true, canManageStore: true, canViewAdonis: true },
    });
    return;
  }
  const mod = store.moderators[key];
  if (mod) {
    const token = signToken(key, 'mod');
    res.json({
      token,
      role: 'mod',
      name: `${mod.rank} ${acc.username}`,
      rank: mod.rank,
      permissions: { ...mod.permissions, canViewAdonis: Boolean(mod.permissions.canViewAdonis) },
    });
    return;
  }
  res.status(403).json({ error: 'Bu hesabın Admin veya Moderatör portalı erişimi yok.' });
});

app.get('/api/staff/admin/status', (_req: Request, res: Response) => {
  const configuredByEnv = !store.adminResetPending && !store.adminCredential && ENV_ADMIN_PASSCODE.length > 0;
  const claimed = !store.adminResetPending && (Boolean(store.adminCredential) || configuredByEnv);
  res.json({ claimed, configuredByEnv });
});

app.post('/api/staff/admin/claim', (req: Request, res: Response) => {
  const isClaimed = !store.adminResetPending && (Boolean(store.adminCredential) || ENV_ADMIN_PASSCODE.length > 0);
  if (isClaimed) {
    res.status(409).json({ error: 'Admin şifresi zaten oluşturulmuş. Giriş yapabilirsin.' });
    return;
  }
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 6 || password.length > 64) {
    res.status(400).json({ error: 'Admin şifresi en az 6 karakter olmalıdır.' });
    return;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  store.adminCredential = {
    salt,
    hash: hashPassword(password, salt),
    updatedAt: new Date().toISOString(),
  };
  store.adminResetPending = false;
  persistStore();
  const token = signToken('admin', 'admin');
  res.status(201).json({
    token,
    role: 'admin',
    name: 'Admin',
    permissions: { canReplyTickets: true, canBan: true, canAnnounce: true, canManageStore: true, canViewAdonis: true },
  });
});

app.post('/api/staff/admin/login', (req: Request, res: Response) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (store.adminResetPending || (!ENV_ADMIN_PASSCODE && !store.adminCredential)) {
    res.status(400).json({ error: 'Admin şifresi henüz oluşturulmadı.' });
    return;
  }
  if (!verifyAdminPassword(password)) {
    res.status(401).json({ error: 'Admin şifresi hatalı.' });
    return;
  }
  const token = signToken('admin', 'admin');
  res.json({
    token,
    role: 'admin',
    name: 'Admin',
    permissions: { canReplyTickets: true, canBan: true, canAnnounce: true, canManageStore: true, canViewAdonis: true },
  });
});

app.post('/api/staff/admin/change-password', requireStaff(), (req: StaffRequest, res: Response) => {
  if (req.staffRole !== 'admin') {
    res.status(403).json({ error: 'Bu işlem yalnızca Admin içindir.' });
    return;
  }
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!verifyAdminPassword(currentPassword)) {
    res.status(401).json({ error: 'Mevcut Admin şifresi hatalı.' });
    return;
  }
  if (newPassword.length < 6 || newPassword.length > 64) {
    res.status(400).json({ error: 'Yeni Admin şifresi en az 6 karakter olmalıdır.' });
    return;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  store.adminCredential = {
    salt,
    hash: hashPassword(newPassword, salt),
    updatedAt: new Date().toISOString(),
  };
  persistStore();
  res.json({ ok: true, message: 'Admin şifresi güncellendi.' });
});

app.post('/api/staff/mod/login', (req: Request, res: Response) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const key = normalizeKey(username);
  const mod = store.moderators[key];
  const linkedAcc = store.accounts[key];
  const validModPass = mod && verifyPassword(password, mod.passwordSalt, mod.passwordHash);
  const validAccPass = mod && linkedAcc && verifyPassword(password, linkedAcc.passwordSalt, linkedAcc.passwordHash);
  if (!mod || (!validModPass && !validAccPass)) {
    res.status(401).json({ error: 'Moderatör kullanıcı adı veya şifre hatalı.' });
    return;
  }
  const token = signToken(key, 'mod');
  res.json({
    token,
    role: 'mod',
    name: `${mod.rank} ${mod.username}`,
    rank: mod.rank,
    permissions: { ...mod.permissions, canViewAdonis: Boolean(mod.permissions.canViewAdonis) },
  });
});

app.get('/api/staff/players', requireStaff('canBan'), (_req: StaffRequest, res: Response) => {
  const players: AdminPlayerSummary[] = Object.values(store.accounts).map((acc) => ({
    username: acc.username,
    achievementPoints: acc.achievementPoints,
    money: acc.money,
    wins: acc.wins,
    losses: acc.losses,
    bannedPermanent: Boolean(acc.bannedPermanent),
    bannedUntil: acc.bannedUntil ?? null,
    banReason: acc.banReason ?? null,
    isModerator: Boolean(store.moderators[acc.usernameKey]),
    createdAt: acc.createdAt,
  }));
  res.json({ players });
});

app.post('/api/staff/players/ban', requireStaff('canBan'), (req: StaffRequest, res: Response) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const mode = req.body?.mode; // 'permanent' | 'temp' | 'unban'
  const hours = Number(req.body?.hours || 0);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 180) : '';

  const key = normalizeKey(username);
  if (key === ADMIN_KEY) {
    res.status(403).json({ error: 'Admin hesabı yasaklanamaz.' });
    return;
  }
  const acc = store.accounts[key];
  if (!acc) {
    res.status(404).json({ error: 'Oyuncu bulunamadı.' });
    return;
  }
  if (mode === 'permanent') {
    acc.bannedPermanent = true;
    acc.bannedUntil = null;
    acc.banReason = reason || 'Kural ihlali';
  } else if (mode === 'temp') {
    const safeHours = Math.max(1, Math.min(24 * 365, Math.round(hours || 24)));
    acc.bannedPermanent = false;
    acc.bannedUntil = Date.now() + safeHours * 3600 * 1000;
    acc.banReason = reason || `${safeHours} saatlik uzaklaştırma`;
  } else {
    acc.bannedPermanent = false;
    acc.bannedUntil = null;
    acc.banReason = null;
  }
  persistStore();
  res.json({ ok: true });
});

app.post('/api/staff/players/add-money', requireStaff(), (req: StaffRequest, res: Response) => {
  if (req.staffRole !== 'admin') {
    res.status(403).json({ error: 'Oyunculara para ekleme yetkisi sadece Admin içindir.' });
    return;
  }
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const rawAmount = Number(req.body?.amount);
  if (!Number.isFinite(rawAmount) || Math.round(rawAmount) <= 0) {
    res.status(400).json({ error: 'Geçerli ve pozitif bir miktar girin.' });
    return;
  }
  const amount = Math.min(1000000, Math.round(rawAmount));
  const found = findAccount(username);
  if (!found) {
    res.status(404).json({ error: 'Oyuncu bulunamadı.' });
    return;
  }
  const { key, account: acc } = found;
  acc.money = Math.max(0, (acc.money || 0) + amount);
  persistStore();

  const updatedProfile = toSafeProfile(acc);
  // Push live balance update to player if currently connected via WebSocket
  wss.clients.forEach((rawClient) => {
    const client = rawClient as ClientSocket;
    if (client.usernameKey === key) {
      sendJson(client, { type: 'profile:updated', profile: updatedProfile });
    }
  });

  res.json({ ok: true, username: acc.username, money: acc.money, added: amount });
});

app.get('/api/staff/tickets', requireStaff('canReplyTickets'), (_req: StaffRequest, res: Response) => {
  res.json({ tickets: store.tickets });
});

app.post('/api/staff/tickets/:id/reply', requireStaff('canReplyTickets'), (req: StaffRequest, res: Response) => {
  const id = req.params.id;
  const reply = typeof req.body?.reply === 'string' ? req.body.reply.trim().slice(0, 800) : '';
  if (reply.length < 2) {
    res.status(400).json({ error: 'Yanıt en az 2 karakter olmalıdır.' });
    return;
  }
  const ticket = store.tickets.find((t) => t.id === id);
  if (!ticket) {
    res.status(404).json({ error: 'Talep bulunamadı.' });
    return;
  }
  ticket.reply = reply;
  ticket.repliedBy = req.staffName || 'Yetkili';
  ticket.repliedAt = new Date().toISOString();
  persistStore();
  res.json({ ok: true, ticket });
});

app.post('/api/staff/announcements', requireStaff('canAnnounce'), (req: StaffRequest, res: Response) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 90) : '';
  const body = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 700) : '';
  const priority = req.body?.priority === 'onemli' ? 'onemli' : 'normal';
  if (title.length < 3 || body.length < 5) {
    res.status(400).json({ error: 'Başlık ve duyuru metni doldurulmalıdır.' });
    return;
  }
  const ann: Announcement = {
    id: crypto.randomBytes(5).toString('hex'),
    title,
    body,
    priority,
    author: req.staffName || 'Admin',
    createdAt: new Date().toISOString(),
  };
  store.announcements.unshift(ann);
  if (store.announcements.length > 60) store.announcements = store.announcements.slice(0, 50);
  persistStore();
  res.status(201).json({ announcement: ann });
});

app.patch('/api/staff/announcements/:id', requireStaff('canAnnounce'), (req: StaffRequest, res: Response) => {
  const ann = store.announcements.find((a) => a.id === req.params.id);
  if (!ann) {
    res.status(404).json({ error: 'Duyuru bulunamadı.' });
    return;
  }
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 90) : '';
  const body = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 700) : '';
  const priority = req.body?.priority === 'onemli' ? 'onemli' : 'normal';
  if (title.length < 3 || body.length < 5) {
    res.status(400).json({ error: 'Başlık ve duyuru metni doldurulmalıdır.' });
    return;
  }
  ann.title = title;
  ann.body = body;
  ann.priority = priority;
  ann.updatedAt = new Date().toISOString();
  persistStore();
  res.json({ announcement: ann });
});

app.delete('/api/staff/announcements/:id', requireStaff('canAnnounce'), (req: StaffRequest, res: Response) => {
  store.announcements = store.announcements.filter((a) => a.id !== req.params.id);
  persistStore();
  res.json({ ok: true });
});

app.post('/api/staff/store', requireStaff('canManageStore'), (req: StaffRequest, res: Response) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 220) : '';
  const price = Math.max(50, Math.min(50000, Math.round(Number(req.body?.price || 500))));
  const usesLimit = Math.max(1, Math.min(50, Math.round(Number(req.body?.usesLimit || 2))));

  const merged = new Map<string, number>();
  if (Array.isArray(req.body?.items) && req.body.items.length > 0) {
    for (const raw of req.body.items) {
      const uid = typeof raw?.unitId === 'string' ? raw.unitId : '';
      const qty = Math.max(1, Math.min(10, Math.round(Number(raw?.quantity || 1))));
      if (UNIT_MAP[uid]) {
        merged.set(uid, Math.min(10, (merged.get(uid) || 0) + qty));
      }
    }
  } else {
    const unitId = typeof req.body?.unitId === 'string' ? req.body.unitId : '';
    const quantity = Math.max(1, Math.min(10, Math.round(Number(req.body?.quantity || 1))));
    if (UNIT_MAP[unitId]) merged.set(unitId, quantity);
  }

  const entries: PackEntry[] = Array.from(merged.entries()).map(([unitId, quantity]) => ({ unitId, quantity }));
  if (!name || entries.length === 0) {
    res.status(400).json({ error: 'Geçerli paket adı ve en az 1 birlik (asker/tank/uçak) seçin.' });
    return;
  }

  const summary = entries.map((e) => `${e.quantity}x ${UNIT_MAP[e.unitId].name}`).join(', ');
  const item: StoreItem = {
    id: `pack_${crypto.randomBytes(4).toString('hex')}`,
    name,
    description: description || `${summary} destek paketi`,
    unitId: entries[0].unitId,
    quantity: entries[0].quantity,
    items: entries,
    price,
    usesLimit,
    createdAt: new Date().toISOString(),
  };
  store.storeItems.unshift(item);
  persistStore();
  res.status(201).json({ item });
});

app.patch('/api/staff/store/:id', requireStaff('canManageStore'), (req: StaffRequest, res: Response) => {
  const item = store.storeItems.find((x) => x.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Mağaza ürünü bulunamadı.' });
    return;
  }
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 220) : '';
  const price = Math.max(50, Math.min(50000, Math.round(Number(req.body?.price || item.price))));
  const usesLimit = Math.max(1, Math.min(50, Math.round(Number(req.body?.usesLimit || item.usesLimit))));

  const merged = new Map<string, number>();
  if (Array.isArray(req.body?.items) && req.body.items.length > 0) {
    for (const raw of req.body.items) {
      const uid = typeof raw?.unitId === 'string' ? raw.unitId : '';
      const qty = Math.max(1, Math.min(10, Math.round(Number(raw?.quantity || 1))));
      if (UNIT_MAP[uid]) {
        merged.set(uid, Math.min(10, (merged.get(uid) || 0) + qty));
      }
    }
  } else {
    for (const existingEntry of getPackEntries(item)) {
      if (UNIT_MAP[existingEntry.unitId]) {
        merged.set(existingEntry.unitId, Math.min(10, existingEntry.quantity));
      }
    }
  }

  const entries: PackEntry[] = Array.from(merged.entries()).map(([unitId, quantity]) => ({ unitId, quantity }));
  if (!name || entries.length === 0) {
    res.status(400).json({ error: 'Geçerli paket adı ve en az 1 birlik seçin.' });
    return;
  }

  const summary = entries.map((e) => `${e.quantity}x ${UNIT_MAP[e.unitId].name}`).join(', ');
  item.name = name;
  item.description = description || `${summary} destek paketi`;
  item.unitId = entries[0].unitId;
  item.quantity = entries[0].quantity;
  item.items = entries;
  item.price = price;
  item.usesLimit = usesLimit;
  persistStore();
  res.json({ item });
});

app.delete('/api/staff/store/:id', requireStaff('canManageStore'), (req: StaffRequest, res: Response) => {
  store.storeItems = store.storeItems.filter((x) => x.id !== req.params.id);
  persistStore();
  res.json({ ok: true });
});

// ==========================================
// Adonis Security System (Anti-Cheat, Replay, 1-Week Auto-Ban)
// ==========================================
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const adonisReportCooldowns = new Map<string, number>();

function toAdonisSummary(inc: AdonisIncidentDetail): AdonisIncident {
  const { replay: _replay, ...rest } = inc;
  return rest;
}

function sanitizeReplayFrames(raw: unknown): AdonisReplayFrame[] {
  if (!Array.isArray(raw)) return [];
  const trimmed = raw.slice(-90);
  const out: AdonisReplayFrame[] = [];
  for (const frame of trimmed) {
    if (!frame || typeof frame !== 'object') continue;
    const f = frame as Record<string, unknown>;
    const rawUnits = Array.isArray(f.units) ? f.units.slice(0, 90) : [];
    const rawSectors = Array.isArray(f.sectors) ? f.sectors.slice(0, 8) : [];
    const units = rawUnits
      .filter((u) => u && typeof u === 'object')
      .map((u) => {
        const uu = u as Record<string, unknown>;
        return {
          id: String(uu.id || '').slice(0, 24),
          defId: String(uu.defId || 'piyade').slice(0, 24),
          side: (uu.side === 'savunan' ? 'savunan' : 'saldiran') as Side,
          x: Math.max(0, Math.min(2200, Math.round(Number(uu.x || 0)))),
          y: Math.max(0, Math.min(640, Math.round(Number(uu.y || 0)))),
          hp: Math.max(0, Math.round(Number(uu.hp || 0))),
          maxHp: Math.max(1, Math.round(Number(uu.maxHp || 1))),
        };
      });
    const sectors = rawSectors
      .filter((s) => s && typeof s === 'object')
      .map((s) => {
        const ss = s as Record<string, unknown>;
        const status =
          ss.status === 'attacker_holding' || ss.status === 'attacker_locked'
            ? ss.status
            : 'defender_held';
        return {
          index: Math.max(0, Math.min(7, Math.round(Number(ss.index || 0)))),
          name: String(ss.name || 'Sektör').slice(0, 40),
          x: Math.max(0, Math.min(2200, Math.round(Number(ss.x || 0)))),
          y: Math.max(0, Math.min(640, Math.round(Number(ss.y || 0)))),
          owner: (ss.owner === 'savunan' ? 'savunan' : 'saldiran') as Side,
          status: status as 'defender_held' | 'attacker_holding' | 'attacker_locked',
        };
      });
    const events = Array.isArray(f.events)
      ? f.events.slice(0, 6).map((ev) => String(ev || '').slice(0, 80))
      : undefined;
    out.push({
      t: Math.max(0, Math.round(Number(f.t || 0) * 10) / 10),
      units,
      sectors,
      attackerPower: Math.max(0, Math.min(MAX_ATTACKER_POWER, Math.round(Number(f.attackerPower || 0)))),
      attackerHqHp: Math.max(0, Math.min(ATTACKER_HQ_MAX_HP, Math.round(Number(f.attackerHqHp || 0)))),
      ...(events && events.length > 0 ? { events } : {}),
    });
  }
  return out;
}

function captureMatchReplayFrame(state: MatchState, events?: string[]): AdonisReplayFrame {
  return {
    t: Math.round(state.timeElapsed * 10) / 10,
    units: state.units.slice(0, 90).map((u) => ({
      id: u.id,
      defId: u.defId,
      side: u.side,
      x: Math.round(u.x),
      y: Math.round(u.y),
      hp: Math.max(0, Math.round(u.hp)),
      maxHp: Math.max(1, Math.round(u.maxHp)),
    })),
    sectors: state.sectors.map((s) => ({
      index: s.index,
      name: s.name,
      x: Math.round(s.x),
      y: Math.round(s.y),
      owner: s.owner,
      status: s.status,
    })),
    attackerPower: Math.round(state.attackerPower),
    attackerHqHp: Math.round(state.attackerHqHp),
    ...(events && events.length > 0 ? { events: events.slice(0, 6) } : {}),
  };
}

function recordAdonisIncident(params: {
  usernameKey: string;
  matchId: string;
  mapId: MapId;
  mode: 'bot' | 'mp';
  side: Side;
  reasonCode: AdonisIncidentReason;
  reasonText: string;
  details: string;
  replay: AdonisReplayFrame[];
}): AdonisIncidentDetail | null {
  const acc = store.accounts[params.usernameKey];
  if (!acc) return null;

  const isProtectedAdmin = params.usernameKey === ADMIN_KEY;
  let autoBanned = false;
  let autoBanUntil: number | null = null;

  if (!isProtectedAdmin && !acc.bannedPermanent) {
    autoBanned = true;
    autoBanUntil = Date.now() + ONE_WEEK_MS;
    acc.bannedPermanent = false;
    acc.bannedUntil = autoBanUntil;
    acc.banReason = `Adonis Güvenlik Sistemi: ${params.reasonText} (1 hafta oto ban)`;
  }

  const incident: AdonisIncidentDetail = {
    id: `adn_${crypto.randomBytes(5).toString('hex')}`,
    username: acc.username,
    matchId: params.matchId.slice(0, 64),
    mapId: params.mapId in MAP_BY_ID ? params.mapId : 'kuzey_irak',
    mode: params.mode,
    side: params.side,
    reasonCode: params.reasonCode,
    reasonText: params.reasonText.slice(0, 120),
    details: params.details.slice(0, 280),
    autoBanned,
    autoBanUntil,
    status: 'pending',
    createdAt: new Date().toISOString(),
    frameCount: params.replay.length,
    replay: params.replay,
  };

  store.adonisIncidents.unshift(incident);
  if (store.adonisIncidents.length > 50) {
    store.adonisIncidents = store.adonisIncidents.slice(0, 50);
  }
  persistStore();

  if (autoBanned) {
    const msg = `Adonis Güvenlik Sistemi hile algıladı (${incident.reasonText}). Hesabına 1 hafta süreli otomatik ban uygulandı.`;
    wss.clients.forEach((rawClient) => {
      const client = rawClient as ClientSocket;
      if (client.usernameKey === params.usernameKey) {
        sendJson(client, { type: 'adonis:banned', message: msg, bannedUntil: autoBanUntil });
        detachClientFromRoom(client);
      }
    });
  }

  return incident;
}

app.post('/api/adonis/report', requireAuth, (req: AuthedRequest, res: Response) => {
  const key = req.usernameKey!;
  const lastReport = adonisReportCooldowns.get(key) || 0;
  if (key !== ADMIN_KEY && Date.now() - lastReport < 8000) {
    res.json({ ok: true, autoBanned: false, autoBanUntil: null, message: 'Rapor zaten kaydedildi.' });
    return;
  }
  adonisReportCooldowns.set(key, Date.now());

  const reasonRaw = req.body?.reasonCode;
  const reasonCode: AdonisIncidentReason =
    reasonRaw === 'mass_spawn' || reasonRaw === 'mass_kill' || reasonRaw === 'cooldown_bypass' || reasonRaw === 'state_tamper'
      ? reasonRaw
      : 'state_tamper';
  const reasonText =
    typeof req.body?.reasonText === 'string' && req.body.reasonText.trim()
      ? req.body.reasonText.trim().slice(0, 120)
      : 'Şüpheli oyun içi hile hareketi';
  const details = typeof req.body?.details === 'string' ? req.body.details.trim().slice(0, 280) : '';
  const matchId = typeof req.body?.matchId === 'string' ? req.body.matchId.slice(0, 64) : `match_${Date.now()}`;
  const mapId = (typeof req.body?.mapId === 'string' && req.body.mapId in MAP_BY_ID ? req.body.mapId : 'kuzey_irak') as MapId;
  const mode: 'bot' | 'mp' = req.body?.mode === 'mp' ? 'mp' : 'bot';
  const side: Side = req.body?.side === 'savunan' ? 'savunan' : 'saldiran';
  const replay = sanitizeReplayFrames(req.body?.replay);

  const incident = recordAdonisIncident({
    usernameKey: key,
    matchId,
    mapId,
    mode,
    side,
    reasonCode,
    reasonText,
    details,
    replay,
  });

  if (!incident) {
    res.status(404).json({ error: 'Hesap bulunamadı.' });
    return;
  }

  res.status(201).json({
    ok: true,
    autoBanned: incident.autoBanned,
    autoBanUntil: incident.autoBanUntil,
    message: incident.autoBanned
      ? `Adonis Güvenlik Sistemi hile algıladı: ${incident.reasonText}. 1 hafta oto ban uygulandı.`
      : 'Admin hesabı korumada — olay ve maç tekrarı Adonis sistemine kaydedildi.',
  });
});

app.get('/api/staff/adonis', requireStaff('canViewAdonis'), (_req: StaffRequest, res: Response) => {
  const incidents = store.adonisIncidents.map(toAdonisSummary);
  res.json({ incidents });
});

app.get('/api/staff/adonis/:id', requireStaff('canViewAdonis'), (req: StaffRequest, res: Response) => {
  const inc = store.adonisIncidents.find((x) => x.id === req.params.id);
  if (!inc) {
    res.status(404).json({ error: 'Adonis kaydı bulunamadı.' });
    return;
  }
  res.json({ incident: inc });
});

app.post('/api/staff/adonis/:id/review', requireStaff('canViewAdonis'), (req: StaffRequest, res: Response) => {
  const inc = store.adonisIncidents.find((x) => x.id === req.params.id);
  if (!inc) {
    res.status(404).json({ error: 'Adonis kaydı bulunamadı.' });
    return;
  }
  const decision = req.body?.decision;
  if (decision !== 'clean' && decision !== 'perm_banned') {
    res.status(400).json({ error: 'Geçersiz inceleme kararı.' });
    return;
  }
  const targetKey = normalizeKey(inc.username);
  const targetAcc = store.accounts[targetKey];

  if (decision === 'perm_banned') {
    if (targetKey === ADMIN_KEY) {
      res.status(403).json({ error: 'Admin hesabı yasaklanamaz.' });
      return;
    }
    if (targetAcc) {
      targetAcc.bannedPermanent = true;
      targetAcc.bannedUntil = null;
      targetAcc.banReason = `Adonis Kalıcı Ban: ${inc.reasonText}`;
    }
    inc.status = 'perm_banned';
  } else {
    inc.status = 'clean';
    if (targetAcc && !targetAcc.bannedPermanent && targetAcc.banReason?.startsWith('Adonis')) {
      targetAcc.bannedUntil = null;
      targetAcc.banReason = null;
    }
  }

  inc.reviewedBy = req.staffName || 'Yetkili';
  inc.reviewedAt = new Date().toISOString();
  persistStore();

  if (targetAcc && decision === 'perm_banned') {
    wss.clients.forEach((rawClient) => {
      const client = rawClient as ClientSocket;
      if (client.usernameKey === targetKey) {
        sendJson(client, { type: 'adonis:banned', message: targetAcc.banReason, bannedUntil: null });
        detachClientFromRoom(client);
      }
    });
  } else if (targetAcc) {
    notifyPlayerProfileUpdated(targetKey);
  }

  res.json({ incident: toAdonisSummary(inc) });
});

app.delete('/api/staff/adonis/:id', requireStaff(), (req: StaffRequest, res: Response) => {
  if (req.staffRole !== 'admin') {
    res.status(403).json({ error: 'Adonis kaydı silme yetkisi yalnızca Admin içindir.' });
    return;
  }
  store.adonisIncidents = store.adonisIncidents.filter((x) => x.id !== req.params.id);
  persistStore();
  res.json({ ok: true });
});

app.post('/api/staff/adonis/test', requireStaff(), (req: StaffRequest, res: Response) => {
  if (req.staffRole !== 'admin') {
    res.status(403).json({ error: 'Adonis test modu yalnızca Admin yetkisiyle çalıştırılabilir.' });
    return;
  }

  const cheatRaw = req.body?.cheatType;
  const cheatType: AdonisIncidentReason =
    cheatRaw === 'mass_kill' || cheatRaw === 'cooldown_bypass' ? cheatRaw : 'mass_spawn';
  const targetMode: 'admin' | 'test_player' =
    req.body?.targetMode === 'admin' ? 'admin' : 'test_player';

  let targetKey = ADMIN_KEY;
  if (targetMode === 'test_player') {
    targetKey = 'adonistestoyuncu';
    if (!store.accounts[targetKey]) {
      const salt = crypto.randomBytes(16).toString('hex');
      store.accounts[targetKey] = {
        usernameKey: targetKey,
        username: 'AdonisTestOyuncu',
        passwordSalt: salt,
        passwordHash: hashPassword(crypto.randomBytes(16).toString('hex'), salt),
        achievementPoints: 150,
        money: 600,
        wins: 1,
        losses: 0,
        unlockedCommanders: [...DEFAULT_UNLOCKED_COMMANDERS],
        unlockedSoldiers: [...DEFAULT_UNLOCKED_SOLDIERS],
        unlockedVehicles: [...DEFAULT_UNLOCKED_VEHICLES],
        selectedCommander: 'mehmet',
        selectedSoldiers: [...DEFAULT_UNLOCKED_SOLDIERS],
        selectedVehicles: [...DEFAULT_UNLOCKED_VEHICLES],
        inventory: [],
        awardedMatchIds: [],
        bannedPermanent: false,
        bannedUntil: null,
        banReason: null,
        createdAt: new Date().toISOString(),
      };
    } else {
      // Ensure clean slate before testing auto-ban
      store.accounts[targetKey].bannedPermanent = false;
      store.accounts[targetKey].bannedUntil = null;
      store.accounts[targetKey].banReason = null;
    }
    persistStore();
  }

  const reasonMap: Record<AdonisIncidentReason, { text: string; details: string }> = {
    mass_spawn: {
      text: 'Adonis Test: Aynı anda tüm karakterleri basma',
      details: 'Admin test simülasyonu: 0.4 saniyede 10 birim arka arkaya sahaya sürüldü.',
    },
    mass_kill: {
      text: 'Adonis Test: Tüm düşmanları anında öldürme',
      details: 'Admin test simülasyonu: Tek karede 9 düşman birimi anında imha edildi.',
    },
    cooldown_bypass: {
      text: 'Adonis Test: Bekleme süresi & para sınırı aşımı',
      details: 'Admin test simülasyonu: Tank ve jet bekleme süreleri sıfırlanarak ardışık basıldı.',
    },
    state_tamper: {
      text: 'Adonis Test: Maç durumu müdahalesi',
      details: 'Admin test simülasyonu.',
    },
  };

  const secCoords = MAP_BY_ID.kuzey_irak.sectors;
  const frames: AdonisReplayFrame[] = [];
  for (let i = 0; i < 12; i++) {
    const units: AdonisReplayFrame['units'] = [];
    // Friendly baseline squad advancing toward Sector 1/2
    for (let s = 0; s < 3; s++) {
      units.push({
        id: `sim_sal_${s}`,
        defId: s === 2 ? 'altay' : 'piyade',
        side: 'saldiran',
        x: 240 + i * 28 + s * 22,
        y: 280 + s * 36,
        hp: s === 2 ? 1900 : 95,
        maxHp: s === 2 ? 2000 : 100,
      });
    }

    // Cheat burst at frame 5+
    if (cheatType === 'mass_spawn' && i >= 5) {
      const burstDefs = ['piyade', 'komando', 'zirhli_piyade', 'akinci', 'antitank', 'antiucak', 'altay', 'fvs', 'kaan'];
      burstDefs.forEach((defId, idx) => {
        units.push({
          id: `sim_cheat_${idx}`,
          defId,
          side: 'saldiran',
          x: 420 + (i - 5) * 40 + (idx % 3) * 28,
          y: 210 + Math.floor(idx / 3) * 75,
          hp: defId === 'altay' || defId === 'kaan' || defId === 'fvs' ? 2000 : 120,
          maxHp: defId === 'altay' || defId === 'kaan' || defId === 'fvs' ? 2000 : 120,
        });
      });
    }

    if (cheatType === 'cooldown_bypass' && i >= 5) {
      for (let t = 0; t < 4; t++) {
        units.push({
          id: `sim_tank_${t}`,
          defId: t % 2 === 0 ? 'altay' : 'kaan',
          side: 'saldiran',
          x: 340 + (i - 5) * 45 + t * 25,
          y: 220 + t * 55,
          hp: 2000,
          maxHp: 2000,
        });
      }
    }

    // Enemy defenders (wiped out at frame 6 if cheatType === 'mass_kill')
    if (cheatType !== 'mass_kill' || i < 6) {
      for (let e = 0; e < 8; e++) {
        units.push({
          id: `sim_sav_${e}`,
          defId: e === 7 ? 'altay' : e % 2 === 0 ? 'piyade' : 'komando',
          side: 'savunan',
          x: 780 - i * 16 + (e % 3) * 26,
          y: 225 + Math.floor(e / 3) * 65,
          hp: e === 7 ? 1850 : 90,
          maxHp: e === 7 ? 2000 : 100,
        });
      }
    }

    const evs: string[] = [];
    if (i === 5 && cheatType !== 'mass_kill') {
      evs.push(`Adonis: ${reasonMap[cheatType].text}`);
    }
    if (i === 6 && cheatType === 'mass_kill') {
      evs.push(`Adonis: ${reasonMap[cheatType].text}`);
    }

    frames.push({
      t: i * 1.2,
      units,
      sectors: secCoords.map((sc, idx) => ({
        index: idx,
        name: MAP_BY_ID.kuzey_irak.sectorNames[idx] || `Sektör ${idx + 1}`,
        x: sc.x,
        y: sc.y,
        owner: idx === 0 && i >= 8 ? 'saldiran' : 'savunan',
        status: idx === 0 && i >= 8 ? 'attacker_holding' : 'defender_held',
      })),
      attackerPower: cheatType === 'mass_kill' ? 100 : Math.max(72, 100 - i * 2),
      attackerHqHp: ATTACKER_HQ_MAX_HP,
      ...(evs.length > 0 ? { events: evs } : {}),
    });
  }

  const meta = reasonMap[cheatType];
  const incident = recordAdonisIncident({
    usernameKey: targetKey,
    matchId: `adonis_test_${Date.now()}`,
    mapId: 'kuzey_irak',
    mode: 'bot',
    side: 'saldiran',
    reasonCode: cheatType,
    reasonText: meta.text,
    details: meta.details,
    replay: frames,
  });

  if (!incident) {
    res.status(500).json({ error: 'Test kaydı oluşturulamadı.' });
    return;
  }

  res.status(201).json({
    ok: true,
    incident: toAdonisSummary(incident),
    autoBanned: incident.autoBanned,
    message: incident.autoBanned
      ? `Adonis Testi Başarılı! Hile algılandı, maç tekrarı kaydedildi ve ${incident.username} hesabına 1 hafta oto ban uygulandı.`
      : `Adonis Testi Başarılı! Hile algılandı ve maç tekrarı kaydedildi (Admin hesabı oto bandan korundu).`,
  });
});

// Admin-only Moderator Management (Add, Promote, Edit Permissions, Remove)
function sanitizePerms(raw: Record<string, unknown> | undefined): ModeratorPermissions {
  return {
    canReplyTickets: Boolean(raw?.canReplyTickets),
    canBan: Boolean(raw?.canBan),
    canAnnounce: Boolean(raw?.canAnnounce),
    canManageStore: Boolean(raw?.canManageStore),
    canViewAdonis: Boolean(raw?.canViewAdonis),
  };
}

function sanitizeRank(raw: unknown): ModeratorRank {
  if (raw === 'Stajyer Mod' || raw === 'Moderatör' || raw === 'Baş Moderatör') return raw;
  return 'Moderatör';
}

app.get('/api/staff/mods', requireStaff(), (req: StaffRequest, res: Response) => {
  if (req.staffRole !== 'admin') {
    res.status(403).json({ error: 'Sadece Admin moderatör listesini yönetebilir.' });
    return;
  }
  const mods: ModeratorSummary[] = Object.values(store.moderators).map((m) => ({
    username: m.username,
    rank: m.rank,
    permissions: { ...m.permissions },
    createdAt: m.createdAt,
  }));
  res.json({ mods });
});

app.post('/api/staff/mods', requireStaff(), (req: StaffRequest, res: Response) => {
  if (req.staffRole !== 'admin') {
    res.status(403).json({ error: 'Sadece Admin moderatör ekleyebilir.' });
    return;
  }
  const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!isValidUsername(username)) {
    res.status(400).json({ error: 'Geçerli bir kullanıcı adı seçin.' });
    return;
  }
  const key = normalizeKey(username);
  if (key === ADMIN_KEY) {
    res.status(400).json({ error: 'Admin hesabı zaten en üst yetkilidir.' });
    return;
  }
  const acc = store.accounts[key];
  if (!acc && password.length < 4) {
    res.status(400).json({ error: 'Kayıtlı bir oyun hesabı seçin veya en az 4 karakter şifre girin.' });
    return;
  }
  const salt = password.length >= 4 ? crypto.randomBytes(16).toString('hex') : acc!.passwordSalt;
  const hash = password.length >= 4 ? hashPassword(password, salt) : acc!.passwordHash;
  store.moderators[key] = {
    usernameKey: key,
    username: acc ? acc.username : username,
    passwordSalt: salt,
    passwordHash: hash,
    rank: sanitizeRank(req.body?.rank),
    permissions: sanitizePerms(req.body?.permissions),
    createdAt: new Date().toISOString(),
  };
  persistStore();
  notifyPlayerProfileUpdated(key);
  res.status(201).json({ ok: true });
});

app.patch('/api/staff/mods/:username', requireStaff(), (req: StaffRequest, res: Response) => {
  if (req.staffRole !== 'admin') {
    res.status(403).json({ error: 'Sadece Admin moderatör yetkisi düzenleyebilir.' });
    return;
  }
  const key = normalizeKey(req.params.username);
  const mod = store.moderators[key];
  if (!mod) {
    res.status(404).json({ error: 'Moderatör bulunamadı.' });
    return;
  }
  if (req.body?.rank) mod.rank = sanitizeRank(req.body.rank);
  if (req.body?.permissions) mod.permissions = sanitizePerms(req.body.permissions);
  persistStore();
  notifyPlayerProfileUpdated(key);
  res.json({ ok: true });
});

app.delete('/api/staff/mods/:username', requireStaff(), (req: StaffRequest, res: Response) => {
  if (req.staffRole !== 'admin') {
    res.status(403).json({ error: 'Sadece Admin moderatör çıkarabilir.' });
    return;
  }
  const key = normalizeKey(req.params.username);
  delete store.moderators[key];
  persistStore();
  notifyPlayerProfileUpdated(key);
  res.json({ ok: true });
});

function resolveStandaloneApkHtmlPath(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'public', 'apk', 'index.html'),
    path.resolve(process.cwd(), 'dist', 'apk', 'index.html'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

app.get('/apk/download', (_req: Request, res: Response) => {
  const apkHtmlPath = resolveStandaloneApkHtmlPath();
  if (!apkHtmlPath) {
    res.status(404).json({ error: 'Tek dosya index.html paketi bulunamadı.' });
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="index.html"');
  res.sendFile(apkHtmlPath);
});

app.get('/api/staff/game-bundle', requireStaff(), (req: StaffRequest, res: Response) => {
  if (req.staffRole !== 'admin') {
    res.status(403).json({ error: 'Sadece Admin oyun APK çıktısını alabilir.' });
    return;
  }

  const protoHeader = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const safeProto = protoHeader === 'http' ? 'http' : 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000').split(',')[0].trim();
  const safeHost = rawHost.replace(/[^a-zA-Z0-9.:-]/g, '');
  const publicHost = safeHost.startsWith('ais-dev-') ? safeHost.replace(/^ais-dev-/, 'ais-pre-') : safeHost;
  const origin = `${safeProto}://${publicHost}`;

  const apkHtmlPath = resolveStandaloneApkHtmlPath();
  const distHtmlPath = path.resolve(process.cwd(), 'dist', 'index.html');
  const devHtmlPath = path.resolve(process.cwd(), 'index.html');
  const hasBuiltHtml = Boolean(apkHtmlPath);
  const builtHtml = apkHtmlPath
    ? fs.readFileSync(apkHtmlPath, 'utf8')
    : fs.readFileSync(fs.existsSync(distHtmlPath) ? distHtmlPath : devHtmlPath, 'utf8');

  const wrapperHtml = `<!doctype html>
<html lang="tr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="screen-orientation" content="landscape" />
    <title>Sancak Cephesi</title>
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #0b0f0c;
      }
      iframe {
        border: 0;
        width: 100vw;
        height: 100vh;
        display: block;
      }
    </style>
  </head>
  <body>
    <iframe
      src="${origin}/"
      allow="fullscreen; autoplay; gamepad"
      allowfullscreen
      title="Sancak Cephesi"
    ></iframe>
    <script>
      try {
        if (screen.orientation && screen.orientation.lock) {
          screen.orientation.lock('landscape').catch(function () {});
        }
      } catch (e) {}
    </script>
  </body>
</html>
`;

  res.json({
    hasBuiltHtml,
    builtHtml,
    wrapperHtml,
    gameUrl: `${origin}/`,
    portalUrl: `${origin}/?panel=yonetim`,
    apkDownloadUrl: `${origin}/apk/download`,
  });
});

// ==========================================
// Real-Time WebSocket 2-Player Room System
// ==========================================
interface ClientSocket extends WebSocket {
  usernameKey?: string;
  displayName?: string;
  roomCode?: string;
}

interface GameRoom {
  code: string;
  mapId: MapId;
  botDifficulty: BotDifficulty;
  hostKey: string;
  status: 'waiting' | 'playing';
  saldiran: { ws: ClientSocket | null; key: string | null; name: string; commanderId: string; unlocked: string[] };
  savunan: { ws: ClientSocket | null; key: string | null; name: string; commanderId: string; unlocked: string[] };
  match: MatchState | null;
  interval: NodeJS.Timeout | null;
  rewarded: boolean;
  replayFrames: AdonisReplayFrame[];
  replayTimer: number;
  spawnLog: Record<Side, Array<{ t: number; defId: string; blocked: boolean }>>;
  adonisFlagged: Record<Side, boolean>;
}

const rooms = new Map<string, GameRoom>();

function parseBotDifficulty(val: unknown): BotDifficulty {
  if (val === 'kolay' || val === 'orta' || val === 'zor') return val;
  return 'orta';
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? generateRoomCode() : code;
}

function sendJson(ws: WebSocket | null, payload: unknown): void {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

function listOpenRooms(): RoomSummary[] {
  const out: RoomSummary[] = [];
  for (const room of rooms.values()) {
    if (room.status === 'waiting') {
      const hostIsSal = room.saldiran.key === room.hostKey;
      out.push({
        code: room.code,
        mapId: room.mapId,
        hostName: hostIsSal ? room.saldiran.name : room.savunan.name,
        hostSide: hostIsSal ? 'saldiran' : 'savunan',
        openSide: hostIsSal ? 'savunan' : 'saldiran',
        playerCount: (room.saldiran.ws ? 1 : 0) + (room.savunan.ws ? 1 : 0),
        status: room.status,
      });
    }
  }
  return out;
}

function broadcastRoomList(): void {
  const list = listOpenRooms();
  wss.clients.forEach((client) => sendJson(client, { type: 'room:list', rooms: list }));
}

function startRoomMatch(room: GameRoom): void {
  if (room.status === 'playing') return;
  room.status = 'playing';

  const salIsBot = !room.saldiran.ws;
  const savIsBot = !room.savunan.ws;
  const diffLabel = room.botDifficulty === 'kolay' ? 'Kolay' : room.botDifficulty === 'orta' ? 'Orta' : 'Zor';

  room.match = createMatchState({
    id: `rm_${room.code}_${Date.now()}`,
    mapId: room.mapId,
    botDifficulty: room.botDifficulty,
    saldiranName: salIsBot ? `Bot (${diffLabel})` : room.saldiran.name,
    savunanName: savIsBot ? `Bot (${diffLabel})` : room.savunan.name,
    saldiranCommanderId: salIsBot ? (room.botDifficulty === 'zor' ? 'metin' : 'mehmet') : room.saldiran.commanderId,
    savunanCommanderId: savIsBot ? (room.botDifficulty === 'zor' ? 'metin' : 'mehmet') : room.savunan.commanderId,
    saldiranIsBot: salIsBot,
    savunanIsBot: savIsBot,
    unlockedSaldiran: room.saldiran.unlocked,
    unlockedSavunan: room.savunan.unlocked,
  });

  sendJson(room.saldiran.ws, { type: 'match:start', side: 'saldiran', roomCode: room.code, state: room.match });
  sendJson(room.savunan.ws, { type: 'match:start', side: 'savunan', roomCode: room.code, state: room.match });
  broadcastRoomList();

  let lastTick = Date.now();
  room.interval = setInterval(() => {
    if (!room.match) return;
    const now = Date.now();
    const dt = (now - lastTick) / 1000;
    lastTick = now;

    const events: Array<{ kind: string; side?: Side; name?: string; locked?: boolean }> = [];
    stepMatchState(room.match, dt, {
      onShot: (kind, side) => events.push({ kind: `shot:${kind}`, side }),
      onExplosion: (_size, side) => events.push({ kind: 'explosion', side }),
      onCapture: (name, newOwner, locked) => events.push({ kind: 'capture', side: newOwner, name, locked }),
      onHqAlert: (message) => events.push({ kind: 'hq_alert', name: message }),
      onHqUnderAttack: () => events.push({ kind: 'hq_under_attack' }),
      onSectorEntered: (name, isFinal) => events.push({ kind: 'sector_entered', name, locked: isFinal }),
      onPhaseChange: (phase, name) => events.push({ kind: `phase:${phase}`, name }),
    });

    room.replayTimer += dt;
    if (room.replayTimer >= 1.2) {
      room.replayTimer = 0;
      const frameEvents = events
        .filter((e) => e.kind === 'capture' || e.kind === 'hq_alert' || e.kind.startsWith('phase:'))
        .map((e) => e.name || e.kind);
      room.replayFrames.push(captureMatchReplayFrame(room.match, frameEvents));
      if (room.replayFrames.length > 90) {
        room.replayFrames = room.replayFrames.slice(-90);
      }
    }

    const payload = { type: 'match:state', state: room.match, events };
    sendJson(room.saldiran.ws, payload);
    sendJson(room.savunan.ws, payload);

    if (room.match.status === 'finished' && !room.rewarded) {
      room.rewarded = true;
      const winner = room.match.winner;
      if (room.saldiran.key && store.accounts[room.saldiran.key]) {
        const updated = applyMatchOutcomeToAccount(store.accounts[room.saldiran.key], room.match.id, winner === 'saldiran');
        sendJson(room.saldiran.ws, { type: 'profile:updated', profile: updated });
      }
      if (room.savunan.key && store.accounts[room.savunan.key]) {
        const updated = applyMatchOutcomeToAccount(store.accounts[room.savunan.key], room.match.id, winner === 'savunan');
        sendJson(room.savunan.ws, { type: 'profile:updated', profile: updated });
      }
      if (room.interval) {
        clearInterval(room.interval);
        room.interval = null;
      }
      setTimeout(() => {
        if (rooms.get(room.code) === room) {
          rooms.delete(room.code);
          broadcastRoomList();
        }
      }, 12000);
    }
  }, 50);
}

function detachClientFromRoom(ws: ClientSocket): void {
  const code = ws.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  ws.roomCode = undefined;
  if (!room) return;

  if (room.saldiran.ws === ws) {
    room.saldiran.ws = null;
    if (room.match && room.status === 'playing') {
      room.match.saldiran.isBot = true;
      room.match.saldiran.playerName = 'Bot (Devraldı)';
    }
  }
  if (room.savunan.ws === ws) {
    room.savunan.ws = null;
    if (room.match && room.status === 'playing') {
      room.match.savunan.isBot = true;
      room.match.savunan.playerName = 'Bot (Devraldı)';
    }
  }
  if (!room.saldiran.ws && !room.savunan.ws) {
    if (room.interval) clearInterval(room.interval);
    room.interval = null;
    rooms.delete(code);
  }
  broadcastRoomList();
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (rawWs) => {
  const ws = rawWs as ClientSocket;
  sendJson(ws, { type: 'room:list', rooms: listOpenRooms() });

  ws.on('message', (buf) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = msg.type;
    if (type === 'auth') {
      const token = typeof msg.token === 'string' ? msg.token : '';
      const payload = verifyToken(token, 'player');
      if (payload && store.accounts[payload.sub]) {
        const banMsg = checkBanMessage(store.accounts[payload.sub]);
        if (banMsg) {
          sendJson(ws, { type: 'error', message: banMsg });
          return;
        }
        ws.usernameKey = payload.sub;
        ws.displayName = store.accounts[payload.sub].username;
        sendJson(ws, { type: 'auth:ok', username: ws.displayName });
      } else {
        sendJson(ws, { type: 'error', message: 'Oturum doğrulanamadı.' });
      }
      return;
    }

    if (type === 'room:list') {
      sendJson(ws, { type: 'room:list', rooms: listOpenRooms() });
      return;
    }

    if (!ws.usernameKey || !store.accounts[ws.usernameKey]) {
      sendJson(ws, { type: 'error', message: 'Oda işlemi için önce giriş yapmalısın.' });
      return;
    }
    const account = store.accounts[ws.usernameKey];

    if (type === 'room:create') {
      detachClientFromRoom(ws);
      const mapId = (typeof msg.mapId === 'string' && msg.mapId in MAP_BY_ID ? msg.mapId : 'kuzey_irak') as MapId;
      const side: Side = msg.side === 'savunan' ? 'savunan' : 'saldiran';
      const cmdId = typeof msg.commanderId === 'string' && account.unlockedCommanders.includes(msg.commanderId) ? msg.commanderId : account.selectedCommander;
      const unlocked = [...account.unlockedSoldiers, ...account.unlockedVehicles];
      const code = generateRoomCode();
      const emptySlot = { ws: null, key: null, name: 'Bekleniyor...', commanderId: 'metin', unlocked: [...DEFAULT_UNLOCKED_SOLDIERS, ...DEFAULT_UNLOCKED_VEHICLES] };
      const playerSlot = { ws, key: ws.usernameKey, name: account.username, commanderId: cmdId, unlocked };

      const room: GameRoom = {
        code,
        mapId,
        botDifficulty: parseBotDifficulty(msg.botDifficulty),
        hostKey: ws.usernameKey,
        status: 'waiting',
        saldiran: side === 'saldiran' ? playerSlot : emptySlot,
        savunan: side === 'savunan' ? playerSlot : emptySlot,
        match: null,
        interval: null,
        rewarded: false,
        replayFrames: [],
        replayTimer: 0,
        spawnLog: { saldiran: [], savunan: [] },
        adonisFlagged: { saldiran: false, savunan: false },
      };
      rooms.set(code, room);
      ws.roomCode = code;
      sendJson(ws, { type: 'room:created', code, side, mapId });
      broadcastRoomList();
      return;
    }

    if (type === 'room:join') {
      const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
      const room = rooms.get(code);
      if (!room || room.status !== 'waiting') {
        sendJson(ws, { type: 'error', message: 'Oda bulunamadı veya maç zaten başladı.' });
        return;
      }
      detachClientFromRoom(ws);
      const cmdId = typeof msg.commanderId === 'string' && account.unlockedCommanders.includes(msg.commanderId) ? msg.commanderId : account.selectedCommander;
      const unlocked = [...account.unlockedSoldiers, ...account.unlockedVehicles];
      const joinSide: Side = !room.saldiran.ws ? 'saldiran' : !room.savunan.ws ? 'savunan' : 'saldiran';
      const slot = { ws, key: ws.usernameKey, name: account.username, commanderId: cmdId, unlocked };
      if (joinSide === 'saldiran') room.saldiran = slot;
      else room.savunan = slot;
      ws.roomCode = code;
      startRoomMatch(room);
      return;
    }

    if (type === 'room:start_with_bot') {
      const room = ws.roomCode ? rooms.get(ws.roomCode) : undefined;
      if (!room || room.hostKey !== ws.usernameKey) return;
      startRoomMatch(room);
      return;
    }

    if (type === 'room:leave') {
      detachClientFromRoom(ws);
      return;
    }

    if (type === 'match:spawn') {
      const room = ws.roomCode ? rooms.get(ws.roomCode) : undefined;
      if (!room || !room.match || room.status !== 'playing') return;
      const side: Side | null = room.saldiran.ws === ws ? 'saldiran' : room.savunan.ws === ws ? 'savunan' : null;
      if (!side) return;
      const defId = typeof msg.defId === 'string' ? msg.defId : '';
      const result = spawnUnit(room.match, side, defId, typeof msg.x === 'number' ? msg.x : undefined, typeof msg.y === 'number' ? msg.y : undefined, false);
      const nowMs = Date.now();
      const log = room.spawnLog[side];
      log.push({ t: nowMs, defId, blocked: !result.ok });
      while (log.length > 0 && nowMs - log[0].t > 1500) log.shift();

      const recentOk = log.filter((x) => !x.blocked && nowMs - x.t <= 1000);
      const recentSame = log.filter((x) => x.defId === defId && nowMs - x.t <= 1000);
      const playerKey = side === 'saldiran' ? room.saldiran.key : room.savunan.key;
      if (playerKey && !room.adonisFlagged[side] && (recentOk.length >= 6 || recentSame.length >= 6)) {
        room.adonisFlagged[side] = true;
        const frames = [...room.replayFrames, captureMatchReplayFrame(room.match, [`Adonis: ${defId} toplu basım / spam`])].slice(-90);
        recordAdonisIncident({
          usernameKey: playerKey,
          matchId: room.match.id,
          mapId: room.match.mapId,
          mode: 'mp',
          side,
          reasonCode: recentOk.length >= 6 ? 'mass_spawn' : 'cooldown_bypass',
          reasonText: recentOk.length >= 6 ? 'Aynı anda çoklu karakter basma' : 'Bekleme süresi aşım denemesi',
          details: `1 sn içinde ${recentOk.length} başarılı / ${recentSame.length} tekrarlı ${defId} isteği algılandı.`,
          replay: frames,
        });
      }

      if (!result.ok) sendJson(ws, { type: 'error', message: result.reason || 'Birlik konuşlandırılamadı.' });
      return;
    }

    if (type === 'match:use_pack') {
      const room = ws.roomCode ? rooms.get(ws.roomCode) : undefined;
      if (!room || !room.match || room.status !== 'playing') return;
      const side: Side | null = room.saldiran.ws === ws ? 'saldiran' : room.savunan.ws === ws ? 'savunan' : null;
      if (!side) return;
      const packId = typeof msg.itemId === 'string' ? msg.itemId : '';
      const inv = (account.inventory || []).find((i) => i.itemId === packId && i.remainingMatches > 0);
      if (!inv) {
        sendJson(ws, { type: 'error', message: 'Bu paket hesabında mevcut değil.' });
        return;
      }
      const resPack = deployStorePack(room.match, side, inv.itemId, getPackEntries(inv));
      if (!resPack.ok) sendJson(ws, { type: 'error', message: resPack.reason || 'Paket kullanılamadı.' });
    }
  });

  ws.on('close', () => detachClientFromRoom(ws));
});

async function startServer() {
  if (!IS_PROD) {
    // HMR is disabled in this environment; provide Vite client style/context exports without opening an HMR WebSocket.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get(['/yonetim', '/yonetim/', '/admin', '/admin/', '/mod', '/mod/'], (_req, res) => {
      res.sendFile(indexHtml);
    });
    app.get('*', (_req, res) => res.sendFile(indexHtml));
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Sancak Cephesi server listening on http://0.0.0.0:${PORT}`);
  });
}

// Always flush player progress & accounts to disk when server stops
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    persistStore();
    process.exit(0);
  });
}
process.on('beforeExit', () => {
  persistStore();
});

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
