import type {
  AdminPlayerSummary,
  AdonisIncident,
  AdonisIncidentDetail,
  AdonisIncidentReason,
  AdonisReplayFrame,
  Announcement,
  MapId,
  ModeratorPermissions,
  ModeratorRank,
  ModeratorSummary,
  PackEntry,
  Side,
  StoreItem,
  SupportTicket,
  UserProfile,
} from './data.ts';

async function parseJson(res: Response) {
  const text = await res.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { error: 'Sunucu yanıtı okunamadı.' };
  }
}

declare global {
  interface Window {
    __SANCAK_SERVER_ORIGIN__?: string;
    __SANCAK_APK_MODE__?: boolean;
  }
}

export function getServerOrigin(): string {
  if (typeof window === 'undefined') return '';
  try {
    const saved = window.localStorage.getItem('sancak_server_origin')?.trim();
    if (saved && /^https?:\/\//i.test(saved)) return saved.replace(/\/+$/, '');
  } catch {
    // ignore storage errors
  }
  const injected = window.__SANCAK_SERVER_ORIGIN__?.trim();
  if (injected && /^https?:\/\//i.test(injected)) return injected.replace(/\/+$/, '');
  return '';
}

export function apiUrl(path: string): string {
  const origin = getServerOrigin();
  return origin ? `${origin}${path}` : path;
}

export function assetUrl(path: string): string {
  const origin = getServerOrigin();
  if (!origin || /^https?:\/\//i.test(path)) return path;
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

function headers(token?: string | null): HeadersInit {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export async function apiRestoreSession(): Promise<{
  authenticated: boolean;
  token?: string;
  profile?: UserProfile;
  error?: string;
}> {
  const res = await fetch(apiUrl('/api/auth/session'), { credentials: 'include' });
  const data = await parseJson(res);
  if (!res.ok) return { authenticated: false, error: String(data.error || '') };
  return data as { authenticated: boolean; token?: string; profile?: UserProfile };
}

export async function apiRegister(username: string, password: string): Promise<{ token: string; profile: UserProfile }> {
  const res = await fetch(apiUrl('/api/auth/register'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(),
    body: JSON.stringify({ username, password }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Kayıt başarısız.'));
  return data as { token: string; profile: UserProfile };
}

export async function apiLogin(username: string, password: string): Promise<{ token: string; profile: UserProfile }> {
  const res = await fetch(apiUrl('/api/auth/login'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(),
    body: JSON.stringify({ username, password }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Giriş başarısız.'));
  return data as { token: string; profile: UserProfile };
}

export async function apiGetMe(token: string): Promise<UserProfile> {
  const res = await fetch(apiUrl('/api/auth/me'), {
    credentials: 'include',
    headers: headers(token),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Profil alınamadı.'));
  return data.profile as UserProfile;
}

export async function apiFirebaseSync(token: string, idToken: string): Promise<UserProfile> {
  const res = await fetch(apiUrl('/api/auth/firebase-sync'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(token),
    body: JSON.stringify({ idToken }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Bulut senkronizasyonu başarısız.'));
  return data.profile as UserProfile;
}

export async function apiLogout(token: string): Promise<void> {
  await fetch(apiUrl('/api/auth/logout'), { method: 'POST', credentials: 'include', headers: headers(token) }).catch(() => {});
}

export async function apiSaveOnExit(token: string): Promise<UserProfile | null> {
  try {
    const res = await fetch(apiUrl('/api/account/save-exit'), {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: headers(token),
    });
    if (!res.ok) return null;
    const data = await parseJson(res);
    return (data.profile as UserProfile) || null;
  } catch {
    return null;
  }
}

export async function apiUpdateUsername(token: string, newUsername: string): Promise<{ token: string; profile: UserProfile }> {
  const res = await fetch(apiUrl('/api/account/update-username'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(token),
    body: JSON.stringify({ newUsername }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Kullanıcı adı değiştirilemedi.'));
  return data as { token: string; profile: UserProfile };
}

export async function apiChangePassword(token: string, currentPassword: string, newPassword: string): Promise<string> {
  const res = await fetch(apiUrl('/api/account/change-password'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(token),
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Şifre değiştirilemedi.'));
  return String(data.message || 'Şifre güncellendi.');
}

export async function apiUnlock(token: string, kind: 'commander' | 'soldier' | 'vehicle', id: string): Promise<UserProfile> {
  const res = await fetch(apiUrl('/api/profile/unlock'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(token),
    body: JSON.stringify({ kind, id }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Satın alma başarısız.'));
  return data.profile as UserProfile;
}

export async function apiEquip(token: string, payload: { commanderId?: string; soldierId?: string; vehicleId?: string }): Promise<UserProfile> {
  const res = await fetch(apiUrl('/api/profile/equip'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Seçim kaydedilemedi.'));
  return data.profile as UserProfile;
}

export async function apiSubmitMatchResult(token: string, matchId: string, won: boolean): Promise<UserProfile> {
  const res = await fetch(apiUrl('/api/profile/match-result'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(token),
    body: JSON.stringify({ matchId, won }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Maç sonucu kaydedilemedi.'));
  return data.profile as UserProfile;
}

export async function apiGetAnnouncements(): Promise<Announcement[]> {
  const res = await fetch(apiUrl('/api/announcements'));
  const data = await parseJson(res);
  return Array.isArray(data.announcements) ? (data.announcements as Announcement[]) : [];
}

export async function apiGetStore(): Promise<StoreItem[]> {
  const res = await fetch(apiUrl('/api/store'));
  const data = await parseJson(res);
  return Array.isArray(data.items) ? (data.items as StoreItem[]) : [];
}

export async function apiBuyStoreItem(token: string, itemId: string): Promise<{ profile: UserProfile; message: string }> {
  const res = await fetch(apiUrl('/api/store/buy'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(token),
    body: JSON.stringify({ itemId }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Satın alınamadı.'));
  return data as { profile: UserProfile; message: string };
}

export async function apiSendSupport(token: string, category: string, message: string): Promise<SupportTicket> {
  const res = await fetch(apiUrl('/api/support'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(token),
    body: JSON.stringify({ category, message }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Mesaj gönderilemedi.'));
  return data.ticket as SupportTicket;
}

export async function apiGetMyTickets(token: string): Promise<SupportTicket[]> {
  const res = await fetch(apiUrl('/api/support/mine'), { credentials: 'include', headers: headers(token) });
  const data = await parseJson(res);
  return Array.isArray(data.tickets) ? (data.tickets as SupportTicket[]) : [];
}

// ==========================================
// Staff (Admin & Moderator) API
// ==========================================
export interface StaffSession {
  token: string;
  role: 'admin' | 'mod';
  name: string;
  rank?: ModeratorRank;
  permissions: ModeratorPermissions;
}

export async function apiStaffEnter(token: string): Promise<StaffSession> {
  const res = await fetch(apiUrl('/api/staff/enter'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(token),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Yetkili portalına giriş yapılamadı.'));
  return data as unknown as StaffSession;
}

export async function apiAdminStatus(): Promise<{ claimed: boolean; configuredByEnv: boolean }> {
  const res = await fetch(apiUrl('/api/staff/admin/status'));
  const data = await parseJson(res);
  return { claimed: Boolean(data.claimed), configuredByEnv: Boolean(data.configuredByEnv) };
}

export async function apiAdminClaim(password: string): Promise<StaffSession> {
  const res = await fetch(apiUrl('/api/staff/admin/claim'), {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ password }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Admin şifresi oluşturulamadı.'));
  return data as unknown as StaffSession;
}

export async function apiAdminLogin(password: string): Promise<StaffSession> {
  const res = await fetch(apiUrl('/api/staff/admin/login'), {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ password }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Giriş başarısız.'));
  return data as unknown as StaffSession;
}

export async function apiAdminChangePassword(token: string, currentPassword: string, newPassword: string): Promise<string> {
  const res = await fetch(apiUrl('/api/staff/admin/change-password'), {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Şifre değiştirilemedi.'));
  return String(data.message || 'Güncellendi.');
}

export async function apiModLogin(username: string, password: string): Promise<StaffSession> {
  const res = await fetch(apiUrl('/api/staff/mod/login'), {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ username, password }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Moderatör girişi başarısız.'));
  return data as unknown as StaffSession;
}

export async function apiStaffGetPlayers(token: string): Promise<AdminPlayerSummary[]> {
  const res = await fetch(apiUrl('/api/staff/players'), { headers: headers(token) });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Oyuncular alınamadı.'));
  return (data.players as AdminPlayerSummary[]) || [];
}

export async function apiStaffBanPlayer(
  token: string,
  payload: { username: string; mode: 'permanent' | 'temp' | 'unban'; hours?: number; reason?: string }
): Promise<void> {
  const res = await fetch(apiUrl('/api/staff/players/ban'), {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Ban işlemi başarısız.'));
}

export async function apiAdminAddPlayerMoney(
  token: string,
  username: string,
  amount: number
): Promise<{ username: string; money: number; added: number }> {
  const res = await fetch(apiUrl('/api/staff/players/add-money'), {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ username, amount }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Para eklenemedi.'));
  return data as { username: string; money: number; added: number };
}

export async function apiStaffGetTickets(token: string): Promise<SupportTicket[]> {
  const res = await fetch(apiUrl('/api/staff/tickets'), { headers: headers(token) });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Talepler alınamadı.'));
  return (data.tickets as SupportTicket[]) || [];
}

export async function apiStaffReplyTicket(token: string, id: string, reply: string): Promise<SupportTicket> {
  const res = await fetch(apiUrl(`/api/staff/tickets/${encodeURIComponent(id)}/reply`), {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ reply }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Yanıt gönderilemedi.'));
  return data.ticket as SupportTicket;
}

export async function apiStaffCreateAnnouncement(
  token: string,
  payload: { title: string; body: string; priority: 'normal' | 'onemli' }
): Promise<Announcement> {
  const res = await fetch(apiUrl('/api/staff/announcements'), {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Duyuru yayınlanamadı.'));
  return data.announcement as Announcement;
}

export async function apiStaffUpdateAnnouncement(
  token: string,
  id: string,
  payload: { title: string; body: string; priority: 'normal' | 'onemli' }
): Promise<Announcement> {
  const res = await fetch(apiUrl(`/api/staff/announcements/${encodeURIComponent(id)}`), {
    method: 'PATCH',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Duyuru güncellenemedi.'));
  return data.announcement as Announcement;
}

export async function apiStaffDeleteAnnouncement(token: string, id: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/staff/announcements/${encodeURIComponent(id)}`), {
    method: 'DELETE',
    headers: headers(token),
  });
  if (!res.ok) throw new Error('Duyuru silinemedi.');
}

export async function apiStaffCreateStoreItem(
  token: string,
  payload: {
    name: string;
    description: string;
    items: PackEntry[];
    price: number;
    usesLimit: number;
  }
): Promise<StoreItem> {
  const res = await fetch(apiUrl('/api/staff/store'), {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Ürün eklenemedi.'));
  return data.item as StoreItem;
}

export async function apiStaffUpdateStoreItem(
  token: string,
  id: string,
  payload: {
    name: string;
    description: string;
    items: PackEntry[];
    price: number;
    usesLimit: number;
  }
): Promise<StoreItem> {
  const res = await fetch(apiUrl(`/api/staff/store/${encodeURIComponent(id)}`), {
    method: 'PATCH',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Ürün güncellenemedi.'));
  return data.item as StoreItem;
}

export async function apiStaffDeleteStoreItem(token: string, id: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/staff/store/${encodeURIComponent(id)}`), {
    method: 'DELETE',
    headers: headers(token),
  });
  if (!res.ok) throw new Error('Ürün silinemedi.');
}

export async function apiReportAdonisIncident(
  token: string,
  payload: {
    matchId: string;
    mapId: MapId;
    mode: 'bot' | 'mp';
    side: Side;
    reasonCode: AdonisIncidentReason;
    reasonText: string;
    details: string;
    replay: AdonisReplayFrame[];
  }
): Promise<{ ok: boolean; autoBanned: boolean; autoBanUntil: number | null; message: string }> {
  const res = await fetch(apiUrl('/api/adonis/report'), {
    method: 'POST',
    credentials: 'include',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Adonis raporu gönderilemedi.'));
  return data as { ok: boolean; autoBanned: boolean; autoBanUntil: number | null; message: string };
}

export async function apiStaffGetAdonis(token: string): Promise<AdonisIncident[]> {
  const res = await fetch(apiUrl('/api/staff/adonis'), { headers: headers(token) });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Adonis kayıtları alınamadı.'));
  return (data.incidents as AdonisIncident[]) || [];
}

export async function apiStaffGetAdonisDetail(token: string, id: string): Promise<AdonisIncidentDetail> {
  const res = await fetch(apiUrl(`/api/staff/adonis/${encodeURIComponent(id)}`), { headers: headers(token) });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Maç tekrarı yüklenemedi.'));
  return data.incident as AdonisIncidentDetail;
}

export async function apiStaffReviewAdonis(
  token: string,
  id: string,
  decision: 'clean' | 'perm_banned'
): Promise<AdonisIncident> {
  const res = await fetch(apiUrl(`/api/staff/adonis/${encodeURIComponent(id)}/review`), {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify({ decision }),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Adonis kararı kaydedilemedi.'));
  return data.incident as AdonisIncident;
}

export async function apiStaffDeleteAdonis(token: string, id: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/staff/adonis/${encodeURIComponent(id)}`), {
    method: 'DELETE',
    headers: headers(token),
  });
  if (!res.ok) throw new Error('Adonis kaydı silinemedi.');
}

export async function apiAdminRunAdonisTest(
  token: string,
  payload: {
    cheatType: 'mass_spawn' | 'mass_kill' | 'cooldown_bypass';
    targetMode: 'admin' | 'test_player';
  }
): Promise<{ ok: boolean; incident: AdonisIncident; autoBanned: boolean; message: string }> {
  const res = await fetch(apiUrl('/api/staff/adonis/test'), {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Adonis testi çalıştırılamadı.'));
  return data as { ok: boolean; incident: AdonisIncident; autoBanned: boolean; message: string };
}

export async function apiAdminGetMods(token: string): Promise<ModeratorSummary[]> {
  const res = await fetch(apiUrl('/api/staff/mods'), { headers: headers(token) });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Moderatörler alınamadı.'));
  return (data.mods as ModeratorSummary[]) || [];
}

export async function apiAdminAddMod(
  token: string,
  payload: { username: string; password?: string; rank: ModeratorRank; permissions: ModeratorPermissions }
): Promise<void> {
  const res = await fetch(apiUrl('/api/staff/mods'), {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Moderatör eklenemedi.'));
}

export async function apiAdminUpdateMod(
  token: string,
  username: string,
  payload: { rank: ModeratorRank; permissions: ModeratorPermissions }
): Promise<void> {
  const res = await fetch(apiUrl(`/api/staff/mods/${encodeURIComponent(username)}`), {
    method: 'PATCH',
    headers: headers(token),
    body: JSON.stringify(payload),
  });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Moderatör güncellenemedi.'));
}

export async function apiAdminDeleteMod(token: string, username: string): Promise<void> {
  const res = await fetch(apiUrl(`/api/staff/mods/${encodeURIComponent(username)}`), {
    method: 'DELETE',
    headers: headers(token),
  });
  if (!res.ok) throw new Error('Moderatör silinemedi.');
}

export function getWebSocketUrl(): string {
  const origin = getServerOrigin();
  if (origin) {
    return origin.replace(/^http/i, 'ws') + '/ws';
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

export interface GameBundleExport {
  hasBuiltHtml: boolean;
  builtHtml: string;
  wrapperHtml: string;
  gameUrl: string;
  portalUrl: string;
  apkDownloadUrl?: string;
}

export async function apiAdminGetGameBundle(token: string): Promise<GameBundleExport> {
  const res = await fetch(apiUrl('/api/staff/game-bundle'), { headers: headers(token) });
  const data = await parseJson(res);
  if (!res.ok) throw new Error(String(data.error || 'Oyun paketi alınamadı.'));
  return data as unknown as GameBundleExport;
}

