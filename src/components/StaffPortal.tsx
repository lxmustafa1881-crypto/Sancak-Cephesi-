import { useEffect, useRef, useState } from 'react';
import {
  Ban,
  Check,
  Coins,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  LogOut,
  Megaphone,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ALL_UNITS,
  UNIT_MAP,
  getPackEntries,
  type AdminPlayerSummary,
  type AdonisIncident,
  type Announcement,
  type ModeratorPermissions,
  type ModeratorRank,
  type ModeratorSummary,
  type PackEntry,
  type StoreItem,
  type SupportTicket,
} from '../game/data.ts';
import { AdonisPanel } from './AdonisPanel.tsx';
import {
  apiAdminAddMod,
  apiAdminAddPlayerMoney,
  apiAdminChangePassword,
  apiAdminClaim,
  apiAdminDeleteMod,
  apiAdminGetGameBundle,
  apiAdminGetMods,
  apiAdminLogin,
  apiAdminStatus,
  apiAdminUpdateMod,
  apiGetAnnouncements,
  apiGetStore,
  apiModLogin,
  apiStaffBanPlayer,
  apiStaffCreateAnnouncement,
  apiStaffCreateStoreItem,
  apiStaffDeleteAnnouncement,
  apiStaffDeleteStoreItem,
  apiStaffGetAdonis,
  apiStaffGetPlayers,
  apiStaffGetTickets,
  apiStaffReplyTicket,
  apiStaffUpdateAnnouncement,
  apiStaffUpdateStoreItem,
  type GameBundleExport,
  type StaffSession,
} from '../game/api.ts';

type PortalTab = 'announcements' | 'players' | 'tickets' | 'store' | 'adonis' | 'mods' | 'apk' | 'password';

const RANKS_MOD: ModeratorRank[] = ['Stajyer Mod', 'Moderatör', 'Baş Moderatör'];

export function StaffPortal({
  onClose,
  standalone = false,
  initialSession = null,
  onProfileRefresh,
  onStartAdonisTestMatch,
}: {
  onClose?: () => void;
  standalone?: boolean;
  initialSession?: StaffSession | null;
  onProfileRefresh?: () => void;
  onStartAdonisTestMatch?: () => void;
}) {
  const [loginMode, setLoginMode] = useState<'admin' | 'mod'>('admin');
  const [session, setSession] = useState<StaffSession | null>(initialSession);

  // Admin status & login state
  const [adminClaimed, setAdminClaimed] = useState<boolean | null>(null);
  const [configuredByEnv, setConfiguredByEnv] = useState(false);
  const [adminPass, setAdminPass] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');

  // Mod login state
  const [modUser, setModUser] = useState('');
  const [modPass, setModPass] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Dashboard state
  const [tab, setTab] = useState<PortalTab>('announcements');
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [players, setPlayers] = useState<AdminPlayerSummary[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [storeItems, setStoreItems] = useState<StoreItem[]>([]);
  const [adonisIncidents, setAdonisIncidents] = useState<AdonisIncident[]>([]);
  const [mods, setMods] = useState<ModeratorSummary[]>([]);

  // Form states
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPriority, setAnnPriority] = useState<'normal' | 'onemli'>('normal');

  const [banHours, setBanHours] = useState<Record<string, string>>({});
  const [banReason, setBanReason] = useState<Record<string, string>>({});
  const [moneyAmounts, setMoneyAmounts] = useState<Record<string, string>>({});
  const [busyMoneyUser, setBusyMoneyUser] = useState<string | null>(null);
  const [moneyFeedback, setMoneyFeedback] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [refreshingPlayers, setRefreshingPlayers] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const [editingStoreId, setEditingStoreId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemDesc, setItemDesc] = useState('');
  const [itemUnit, setItemUnit] = useState('altay');
  const [itemQty, setItemQty] = useState('1');
  const [packItems, setPackItems] = useState<PackEntry[]>([{ unitId: 'altay', quantity: 1 }]);
  const [itemPrice, setItemPrice] = useState('500');
  const [itemUses, setItemUses] = useState('3');

  const [newModUser, setNewModUser] = useState('');
  const [newModPass, setNewModPass] = useState('');
  const [newModRank, setNewModRank] = useState<ModeratorRank>('Stajyer Mod');
  const [newModPerms, setNewModPerms] = useState<ModeratorPermissions>({
    canReplyTickets: true,
    canBan: false,
    canAnnounce: false,
    canManageStore: false,
    canViewAdonis: false,
  });

  const [curAdminPass, setCurAdminPass] = useState('');
  const [nextAdminPass, setNextAdminPass] = useState('');

  const [gameBundle, setGameBundle] = useState<GameBundleExport | null>(null);
  const [bundleMode, setBundleMode] = useState<'wrapper' | 'built'>('built');
  const [copiedFlag, setCopiedFlag] = useState<'code' | 'gameUrl' | 'portalUrl' | null>(null);
  const notifyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialSession) {
      setSession(initialSession);
      setTab(pickDefaultTab(initialSession));
    }
  }, [initialSession]);

  useEffect(() => {
    if (initialSession) return;
    apiAdminStatus()
      .then((s) => {
        setAdminClaimed(s.claimed);
        setConfiguredByEnv(s.configuredByEnv);
      })
      .catch(() => setAdminClaimed(true));
  }, [initialSession]);

  const notify = (ok: boolean, text: string) => {
    setStatusMsg({ ok, text });
    if (notifyTimerRef.current) window.clearTimeout(notifyTimerRef.current);
    notifyTimerRef.current = window.setTimeout(() => setStatusMsg(null), 4500);
  };

  const pickDefaultTab = (sess: StaffSession): PortalTab => {
    if (sess.role === 'admin' || sess.permissions.canAnnounce) return 'announcements';
    if (sess.permissions.canReplyTickets) return 'tickets';
    if (sess.permissions.canBan) return 'players';
    if (sess.permissions.canViewAdonis) return 'adonis';
    if (sess.permissions.canManageStore) return 'store';
    return 'tickets';
  };

  const loadTabData = async (sess: StaffSession, activeTab: PortalTab) => {
    try {
      if (activeTab === 'announcements') {
        setAnnouncements(await apiGetAnnouncements());
      } else if (activeTab === 'players' && (sess.role === 'admin' || sess.permissions.canBan)) {
        setPlayers(await apiStaffGetPlayers(sess.token));
      } else if (activeTab === 'tickets' && (sess.role === 'admin' || sess.permissions.canReplyTickets)) {
        setTickets(await apiStaffGetTickets(sess.token));
      } else if (activeTab === 'store') {
        setStoreItems(await apiGetStore());
      } else if (activeTab === 'adonis' && (sess.role === 'admin' || sess.permissions.canViewAdonis)) {
        setAdonisIncidents(await apiStaffGetAdonis(sess.token));
      } else if (activeTab === 'mods' && sess.role === 'admin') {
        const [modList, playerList] = await Promise.all([
          apiAdminGetMods(sess.token),
          apiStaffGetPlayers(sess.token),
        ]);
        setMods(modList);
        setPlayers(playerList);
      } else if (activeTab === 'apk' && sess.role === 'admin') {
        setGameBundle(await apiAdminGetGameBundle(sess.token));
      }
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'Veri alınamadı.');
    }
  };

  useEffect(() => {
    if (session) {
      loadTabData(session, tab);
    }
  }, [session, tab]);

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      let sess: StaffSession;
      if (!adminClaimed) {
        if (adminPass !== adminConfirm) {
          throw new Error('Şifreler birbiriyle eşleşmiyor.');
        }
        sess = await apiAdminClaim(adminPass);
        setAdminClaimed(true);
      } else {
        sess = await apiAdminLogin(adminPass);
      }
      setSession(sess);
      setTab(pickDefaultTab(sess));
      setAdminPass('');
      setAdminConfirm('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Giriş yapılamadı.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleModAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const sess = await apiModLogin(modUser.trim(), modPass);
      setSession(sess);
      setTab(pickDefaultTab(sess));
      setModPass('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Moderatör girişi başarısız.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleStartEditAnnouncement = (a: Announcement) => {
    setEditingAnnId(a.id);
    setAnnTitle(a.title);
    setAnnBody(a.body);
    setAnnPriority(a.priority);
  };

  const handleCancelEditAnnouncement = () => {
    setEditingAnnId(null);
    setAnnTitle('');
    setAnnBody('');
    setAnnPriority('normal');
  };

  const handleSubmitAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      if (editingAnnId) {
        const updated = await apiStaffUpdateAnnouncement(session.token, editingAnnId, {
          title: annTitle,
          body: annBody,
          priority: annPriority,
        });
        setAnnouncements((prev) => prev.map((a) => (a.id === editingAnnId ? updated : a)));
        handleCancelEditAnnouncement();
        notify(true, 'Duyuru güncellendi.');
      } else {
        const ann = await apiStaffCreateAnnouncement(session.token, {
          title: annTitle,
          body: annBody,
          priority: annPriority,
        });
        setAnnouncements((prev) => [ann, ...prev]);
        setAnnTitle('');
        setAnnBody('');
        setAnnPriority('normal');
        notify(true, 'Duyuru yayınlandı.');
      }
    } catch (err) {
      notify(false, err instanceof Error ? err.message : editingAnnId ? 'Güncellenemedi.' : 'Yayınlanamadı.');
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    if (!session) return;
    try {
      await apiStaffDeleteAnnouncement(session.token, id);
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      if (editingAnnId === id) {
        handleCancelEditAnnouncement();
      }
      notify(true, 'Duyuru silindi.');
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'Silinemedi.');
    }
  };

  const handleBanAction = async (username: string, mode: 'permanent' | 'temp' | 'unban') => {
    if (!session) return;
    try {
      const hrs = Number(banHours[username] || '24');
      await apiStaffBanPlayer(session.token, {
        username,
        mode,
        hours: hrs,
        reason: banReason[username] || 'Kural ihlali',
      });
      setPlayers(await apiStaffGetPlayers(session.token));
      notify(
        true,
        mode === 'unban'
          ? `${username} banı kaldırıldı.`
          : mode === 'permanent'
            ? `${username} kalıcı olarak banlandı.`
            : `${username} ${hrs} saat banlandı.`
      );
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'İşlem başarısız.');
    }
  };

  const handleReplyTicket = async (id: string) => {
    if (!session) return;
    const reply = (replyDrafts[id] || '').trim();
    if (!reply) return;
    try {
      const updated = await apiStaffReplyTicket(session.token, id, reply);
      setTickets((prev) => prev.map((t) => (t.id === id ? updated : t)));
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      notify(true, 'Yanıt oyuncuya iletildi.');
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'Yanıt gönderilemedi.');
    }
  };

  const handleRefreshPlayers = async () => {
    if (!session || refreshingPlayers) return;
    setRefreshingPlayers(true);
    try {
      setPlayers(await apiStaffGetPlayers(session.token));
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'Oyuncu listesi alınamadı.');
    } finally {
      setRefreshingPlayers(false);
    }
  };

  const handleAddMoney = async (username: string, presetAmount?: number) => {
    if (!session || session.role !== 'admin' || busyMoneyUser) return;
    const rawStr = (moneyAmounts[username] || '').trim().replace(/[.,\s]/g, '');
    const raw = presetAmount ?? (rawStr ? Number(rawStr) : 500);
    if (!Number.isFinite(raw) || Math.round(raw) <= 0) {
      const msg = 'Geçerli ve pozitif bir para miktarı girin.';
      setMoneyFeedback((prev) => ({ ...prev, [username]: { ok: false, text: msg } }));
      notify(false, msg);
      return;
    }
    setBusyMoneyUser(username);
    try {
      const res = await apiAdminAddPlayerMoney(session.token, username, Math.round(raw));
      setPlayers((prev) =>
        prev.map((pl) =>
          pl.username.toLowerCase() === res.username.toLowerCase() ? { ...pl, money: res.money } : pl
        )
      );
      if (!presetAmount) {
        setMoneyAmounts((prev) => ({ ...prev, [username]: '' }));
      }
      const okMsg = `+${res.added} Para eklendi (Yeni: ${res.money})`;
      setMoneyFeedback((prev) => ({ ...prev, [username]: { ok: true, text: okMsg } }));
      notify(true, `${res.username} hesabına +${res.added} Para eklendi (Yeni bakiye: ${res.money}).`);
      onProfileRefresh?.();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Para eklenemedi.';
      setMoneyFeedback((prev) => ({ ...prev, [username]: { ok: false, text: errMsg } }));
      notify(false, errMsg);
    } finally {
      setBusyMoneyUser(null);
    }
  };

  const handleAddUnitToPack = () => {
    const qty = Math.max(1, Math.min(10, Math.round(Number(itemQty || 1))));
    setPackItems((prev) => {
      const idx = prev.findIndex((e) => e.unitId === itemUnit);
      if (idx >= 0) {
        return prev.map((e, i) => (i === idx ? { ...e, quantity: Math.min(10, e.quantity + qty) } : e));
      }
      return [...prev, { unitId: itemUnit, quantity: qty }];
    });
    setItemQty('1');
  };

  const handleRemoveUnitFromPack = (unitId: string) => {
    setPackItems((prev) => prev.filter((e) => e.unitId !== unitId));
  };

  const handleStartEditStoreItem = (item: StoreItem) => {
    setEditingStoreId(item.id);
    setItemName(item.name);
    setItemDesc(item.description || '');
    setPackItems(getPackEntries(item).map((e) => ({ ...e })));
    setItemPrice(String(item.price));
    setItemUses(String(item.usesLimit));
  };

  const handleCancelEditStoreItem = () => {
    setEditingStoreId(null);
    setItemName('');
    setItemDesc('');
    setPackItems([{ unitId: 'altay', quantity: 1 }]);
    setItemPrice('500');
    setItemUses('3');
  };

  const handleCreateStoreItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    if (packItems.length === 0) {
      notify(false, 'Pakete en az 1 birlik (asker, tank veya uçak) ekleyin.');
      return;
    }
    try {
      if (editingStoreId) {
        const updated = await apiStaffUpdateStoreItem(session.token, editingStoreId, {
          name: itemName,
          description: itemDesc,
          items: packItems,
          price: Number(itemPrice),
          usesLimit: Number(itemUses),
        });
        setStoreItems((prev) => prev.map((it) => (it.id === editingStoreId ? updated : it)));
        handleCancelEditStoreItem();
        notify(true, 'Mağaza ürünü güncellendi.');
      } else {
        const created = await apiStaffCreateStoreItem(session.token, {
          name: itemName,
          description: itemDesc,
          items: packItems,
          price: Number(itemPrice),
          usesLimit: Number(itemUses),
        });
        setStoreItems((prev) => [created, ...prev]);
        setItemName('');
        setItemDesc('');
        setPackItems([]);
        notify(true, 'Çoklu ürün mağaza paketi eklendi.');
      }
    } catch (err) {
      notify(false, err instanceof Error ? err.message : editingStoreId ? 'Ürün güncellenemedi.' : 'Ürün eklenemedi.');
    }
  };

  const handleDeleteStoreItem = async (id: string) => {
    if (!session) return;
    try {
      await apiStaffDeleteStoreItem(session.token, id);
      setStoreItems((prev) => prev.filter((i) => i.id !== id));
      if (editingStoreId === id) handleCancelEditStoreItem();
      notify(true, 'Mağaza ürünü kaldırıldı.');
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'Kaldırılamadı.');
    }
  };

  const handleAddMod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      await apiAdminAddMod(session.token, {
        username: newModUser.trim(),
        ...(newModPass.trim().length >= 4 ? { password: newModPass.trim() } : {}),
        rank: newModRank,
        permissions: newModPerms,
      });
      const [modList, playerList] = await Promise.all([
        apiAdminGetMods(session.token),
        apiStaffGetPlayers(session.token),
      ]);
      setMods(modList);
      setPlayers(playerList);
      setNewModUser('');
      setNewModPass('');
      notify(true, 'Moderatör yetkisi verildi! Oyuncunun sağ üst köşesinde Mod Portalı açılacak.');
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'Eklenemedi.');
    }
  };

  const handleQuickToggleMod = async (username: string, currentlyMod: boolean) => {
    if (!session || session.role !== 'admin') return;
    try {
      if (currentlyMod) {
        await apiAdminDeleteMod(session.token, username);
        setMods((prev) => prev.filter((m) => m.username !== username));
        setPlayers((prev) => prev.map((pl) => (pl.username === username ? { ...pl, isModerator: false } : pl)));
        notify(true, `${username} moderatörlükten çıkarıldı.`);
      } else {
        await apiAdminAddMod(session.token, {
          username,
          rank: 'Moderatör',
          permissions: {
            canReplyTickets: true,
            canBan: true,
            canAnnounce: false,
            canManageStore: false,
            canViewAdonis: false,
          },
        });
        const [modList, playerList] = await Promise.all([
          apiAdminGetMods(session.token),
          apiStaffGetPlayers(session.token),
        ]);
        setMods(modList);
        setPlayers(playerList);
        notify(true, `${username} moderatör yapıldı! Sağ üst köşesinde Mod Portalı görünecek.`);
      }
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'İşlem başarısız.');
    }
  };

  const handleUpdateMod = async (mod: ModeratorSummary, nextRank: ModeratorRank, nextPerms: ModeratorPermissions) => {
    if (!session) return;
    try {
      await apiAdminUpdateMod(session.token, mod.username, { rank: nextRank, permissions: nextPerms });
      setMods(await apiAdminGetMods(session.token));
      notify(true, `${mod.username} yetkileri güncellendi.`);
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'Güncellenemedi.');
    }
  };

  const handleDeleteMod = async (username: string) => {
    if (!session) return;
    try {
      await apiAdminDeleteMod(session.token, username);
      setMods((prev) => prev.filter((m) => m.username !== username));
      setPlayers((prev) => prev.map((pl) => (pl.username === username ? { ...pl, isModerator: false } : pl)));
      notify(true, `${username} moderatörlükten çıkarıldı.`);
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'Çıkarılamadı.');
    }
  };

  const handleAdminPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    try {
      const msg = await apiAdminChangePassword(session.token, curAdminPass, nextAdminPass);
      setCurAdminPass('');
      setNextAdminPass('');
      notify(true, msg);
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'Değiştirilemedi.');
    }
  };

  const copyText = async (text: string, flag: 'code' | 'gameUrl' | 'portalUrl') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard fallback
    }
    setCopiedFlag(flag);
    window.setTimeout(() => setCopiedFlag(null), 2200);
  };

  const downloadHtml = (html: string, filename: string) => {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify(true, `${filename} indirildi.`);
  };

  // Unauthenticated Staff Login (Single separate link for both Admin & Moderator)
  if (!session) {
    return (
      <div
        className={
          standalone
            ? 'flex min-h-screen w-full items-center justify-center bg-[#0d120e] p-3 sm:p-5'
            : 'fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-2 sm:p-4 backdrop-blur-sm'
        }
      >
        <div className="w-full max-w-2xl max-h-[94vh] flex flex-col border border-[#3a473c] bg-[#121713] text-[#eef1ec] overflow-hidden shadow-2xl">
          <div className="flex items-center justify-between border-b border-[#273129] px-5 py-2.5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              <h2 className="font-display text-xl font-bold tracking-wide">
                Sancak Cephesi · Yönetici ve Moderatör Portalı
              </h2>
            </div>
            {standalone ? (
              <a
                href="/"
                className="flex items-center gap-1 border border-[#313d33] bg-[#161c17] px-2.5 py-1 text-[11px] text-[#b8c4b4] hover:border-amber-500/60 hover:text-white whitespace-nowrap"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Oyuna Git</span>
              </a>
            ) : (
              onClose && (
                <button onClick={onClose} className="p-1 text-[#9fb09a] hover:text-white" aria-label="Kapat">
                  <X className="h-4 w-4" />
                </button>
              )
            )}
          </div>

          <div className="flex border-b border-[#273129]">
            <button
              onClick={() => {
                setLoginMode('admin');
                setAuthError('');
              }}
              className={`flex-1 py-2.5 text-sm font-semibold ${
                loginMode === 'admin'
                  ? 'border-b-2 border-amber-500 bg-[#19211a] text-amber-300'
                  : 'text-[#8e9e8a] hover:text-white'
              }`}
            >
              Admin Portalı
            </button>
            <button
              onClick={() => {
                setLoginMode('mod');
                setAuthError('');
              }}
              className={`flex-1 py-2.5 text-sm font-semibold ${
                loginMode === 'mod'
                  ? 'border-b-2 border-sky-400 bg-[#161f24] text-sky-300'
                  : 'text-[#8e9e8a] hover:text-white'
              }`}
            >
              Moderatör Portalı
            </button>
          </div>

          <div className="overflow-y-auto p-4 sm:p-5">
            {loginMode === 'admin' ? (
              <form onSubmit={handleAdminAuth} className="space-y-4">
                {adminClaimed === false ? (
                  <p className="border border-amber-500/40 bg-amber-950/25 p-3 text-xs text-amber-200 leading-relaxed">
                    Henüz bir Admin şifresi belirlenmemiş. Şimdi ilk Admin şifreni oluşturarak portalı güvenli biçimde devreye al (sonra portal içinden değiştirebilirsin).
                  </p>
                ) : (
                  <p className="text-xs text-[#9fb09a]">
                    Ayrı Admin hesabınla giriş yap. {configuredByEnv ? 'Sunucu anahtarı aktif.' : ''}
                  </p>
                )}

                <div>
                  <label className="mb-1 block text-xs text-[#9fb09a]">
                    {adminClaimed === false ? 'Yeni Admin Şifresi (en az 6 karakter)' : 'Admin Şifresi'}
                  </label>
                  <input
                    type="password"
                    value={adminPass}
                    onChange={(e) => setAdminPass(e.target.value)}
                    minLength={adminClaimed === false ? 6 : 1}
                    required
                    className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2.5 text-sm outline-none focus:border-amber-500"
                  />
                </div>

                {adminClaimed === false && (
                  <div>
                    <label className="mb-1 block text-xs text-[#9fb09a]">Şifreyi Tekrar Gir</label>
                    <input
                      type="password"
                      value={adminConfirm}
                      onChange={(e) => setAdminConfirm(e.target.value)}
                      minLength={6}
                      required
                      className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2.5 text-sm outline-none focus:border-amber-500"
                    />
                  </div>
                )}

                {authError && <p className="text-xs text-red-400">{authError}</p>}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full bg-amber-600 py-2.5 text-sm font-bold text-[#111510] hover:bg-amber-500 disabled:opacity-60"
                >
                  {authBusy
                    ? 'Doğrulanıyor...'
                    : adminClaimed === false
                      ? 'Admin Şifresini Oluştur ve Gir'
                      : 'Admin Girişi Yap'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleModAuth} className="space-y-4">
                <p className="text-xs text-[#9fb09a]">
                  Admin tarafından oluşturulan moderatör kullanıcı adı ve şifrenle giriş yap.
                </p>
                <div>
                  <label className="mb-1 block text-xs text-[#9fb09a]">Moderatör Kullanıcı Adı</label>
                  <input
                    type="text"
                    value={modUser}
                    onChange={(e) => setModUser(e.target.value)}
                    required
                    className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2.5 text-sm outline-none focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#9fb09a]">Moderatör Şifresi</label>
                  <input
                    type="password"
                    value={modPass}
                    onChange={(e) => setModPass(e.target.value)}
                    required
                    className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2.5 text-sm outline-none focus:border-sky-400"
                  />
                </div>
                {authError && <p className="text-xs text-red-400">{authError}</p>}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full bg-sky-600 py-2.5 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-60"
                >
                  {authBusy ? 'Doğrulanıyor...' : 'Moderatör Girişi Yap'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  const isAdmin = session.role === 'admin';
  const canAnnounce = isAdmin || session.permissions.canAnnounce;
  const canBan = isAdmin || session.permissions.canBan;
  const canReply = isAdmin || session.permissions.canReplyTickets;
  const canStore = isAdmin || session.permissions.canManageStore;
  const canAdonis = isAdmin || Boolean(session.permissions.canViewAdonis);

  return (
    <div
      className={
        standalone
          ? 'flex min-h-screen w-full flex-col bg-[#0d120e] p-1.5 sm:p-3'
          : 'fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-1.5 sm:p-3 backdrop-blur-sm'
      }
    >
      <div
        className={`flex w-full flex-col border border-[#3a473c] bg-[#111612] text-[#eef1ec] ${
          standalone ? 'min-h-[calc(100vh-1.5rem)] flex-1' : 'h-[95vh] max-w-[97vw]'
        }`}
      >
        {/* Compact Landscape Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#273129] bg-[#141a15] px-3 py-2 sm:px-5">
          <div className="flex items-center gap-2 min-w-0">
            {isAdmin ? (
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
            ) : (
              <ShieldCheck className="h-4 w-4 shrink-0 text-sky-400" />
            )}
            <div className="flex items-baseline gap-2 min-w-0">
              <h2 className="font-display text-xl font-bold tracking-wide whitespace-nowrap">
                {isAdmin ? 'Admin Portalı' : 'Moderatör Portalı'}
              </h2>
              <p className="font-mono text-[10px] text-[#9fb09a] truncate">
                {session.name} {session.rank ? `· ${session.rank}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {standalone && (
              <a
                href="/"
                className="flex items-center gap-1 border border-[#344036] px-2.5 py-1 text-xs text-[#b8c4b4] hover:border-amber-500/60 hover:text-white whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Oyun Sayfası</span>
              </a>
            )}
            <button
              onClick={() => {
                if (initialSession && onClose) onClose();
                else setSession(null);
              }}
              className="flex items-center gap-1 border border-[#344036] px-2.5 py-1 text-xs text-[#cbd5c8] hover:border-amber-500/60 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{initialSession ? 'Oyuna Dön' : 'Çıkış'}</span>
            </button>
            {!standalone && onClose && (
              <button
                onClick={onClose}
                className="flex h-7 w-7 items-center justify-center border border-[#344036] text-[#cbd5c8] hover:text-white"
                aria-label="Kapat"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Permission-Gated Horizontal Tabs */}
        <div className="flex overflow-x-auto border-b border-[#273129] bg-[#0e130f]">
          {canAnnounce && (
            <TabBtn active={tab === 'announcements'} onClick={() => setTab('announcements')} icon={<Megaphone className="h-3.5 w-3.5" />} label="Duyurular" />
          )}
          {canBan && (
            <TabBtn active={tab === 'players'} onClick={() => setTab('players')} icon={<Ban className="h-3.5 w-3.5" />} label="Oyuncular & Ban" />
          )}
          {canReply && (
            <TabBtn active={tab === 'tickets'} onClick={() => setTab('tickets')} icon={<MessageSquare className="h-3.5 w-3.5" />} label="Destek / Şikayet" />
          )}
          {canStore && (
            <TabBtn active={tab === 'store'} onClick={() => setTab('store')} icon={<ShoppingBag className="h-3.5 w-3.5" />} label="Mağaza Yönetimi" />
          )}
          {canAdonis && (
            <TabBtn active={tab === 'adonis'} onClick={() => setTab('adonis')} icon={<ShieldAlert className="h-3.5 w-3.5" />} label="Adonis Güvenlik" />
          )}
          {isAdmin && (
            <TabBtn active={tab === 'mods'} onClick={() => setTab('mods')} icon={<Users className="h-3.5 w-3.5" />} label="Moderatörler" />
          )}
          {isAdmin && (
            <TabBtn active={tab === 'apk'} onClick={() => setTab('apk')} icon={<Smartphone className="h-3.5 w-3.5" />} label="Oyun & APK" />
          )}
          {isAdmin && (
            <TabBtn active={tab === 'password'} onClick={() => setTab('password')} icon={<KeyRound className="h-3.5 w-3.5" />} label="Admin Şifresi" />
          )}
        </div>

        {statusMsg && (
          <div
            className={`px-4 py-1.5 text-xs font-medium ${
              statusMsg.ok ? 'bg-emerald-950/60 text-emerald-300' : 'bg-red-950/60 text-red-300'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {/* Landscape Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4">
          {/* DUYURULAR */}
          {tab === 'announcements' && canAnnounce && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-5">
              <form onSubmit={handleSubmitAnnouncement} className="space-y-2.5 border border-[#2c362e] bg-[#141a15] p-3.5 sm:col-span-2 h-fit">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold">
                    {editingAnnId ? 'Duyuruyu Düzenle' : 'Yeni Duyuru Yayınla'}
                  </h3>
                  {editingAnnId && (
                    <button
                      type="button"
                      onClick={handleCancelEditAnnouncement}
                      className="border border-[#344036] px-2 py-0.5 text-[11px] text-[#b8c4b4] hover:text-white"
                    >
                      İptal
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Duyuru başlığı"
                  required
                  maxLength={90}
                  className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2 text-sm outline-none focus:border-amber-500"
                />
                <select
                  value={annPriority}
                  onChange={(e) => setAnnPriority(e.target.value as 'normal' | 'onemli')}
                  className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2 text-sm outline-none focus:border-amber-500"
                >
                  <option value="normal">Normal Duyuru</option>
                  <option value="onemli">Önemli Duyuru</option>
                </select>
                <textarea
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  placeholder="Oyunculara iletilecek duyuru içeriği..."
                  rows={5}
                  required
                  maxLength={700}
                  className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2 text-sm outline-none focus:border-amber-500"
                />
                <button type="submit" className="w-full bg-amber-600 py-2 text-sm font-bold text-[#111510] hover:bg-amber-500">
                  {editingAnnId ? 'Değişiklikleri Kaydet' : 'Yayınla'}
                </button>
              </form>

              <div className="space-y-2.5 sm:col-span-3 max-h-[calc(95vh-9.5rem)] overflow-y-auto pr-1">
                {announcements.length === 0 ? (
                  <p className="text-sm text-[#8d9d89]">Henüz duyuru yok.</p>
                ) : (
                  announcements.map((a) => (
                    <div
                      key={a.id}
                      className={`flex items-start justify-between gap-3 border p-4 ${
                        editingAnnId === a.id
                          ? 'border-amber-500 bg-[#1a1811]'
                          : 'border-[#2c362e] bg-[#141a15]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#f2f4ef]">
                          {a.priority === 'onemli' && <span className="text-amber-400 mr-1.5">[ÖNEMLİ]</span>}
                          {a.title}
                        </div>
                        <p className="mt-1 text-xs text-[#b5c2b1] whitespace-pre-wrap">{a.body}</p>
                        <div className="mt-2 font-mono text-[10px] text-[#7c8c79]">
                          {a.author} · {new Date(a.createdAt).toLocaleString('tr-TR')}
                          {a.updatedAt ? ` · Düzenlendi: ${new Date(a.updatedAt).toLocaleString('tr-TR')}` : ''}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={() => handleStartEditAnnouncement(a)}
                          className="p-1.5 text-amber-400 hover:bg-amber-950/40"
                          title="Duyuruyu düzenle"
                          aria-label="Duyuruyu düzenle"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteAnnouncement(a.id)}
                          className="p-1.5 text-red-400 hover:bg-red-950/40"
                          title="Duyuruyu sil"
                          aria-label="Duyuruyu sil"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* OYUNCULAR & BAN */}
          {tab === 'players' && canBan && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border border-[#273129] bg-[#141a15] px-3.5 py-2">
                <div className="text-xs text-[#b5c2b1]">
                  Kayıtlı Oyuncular: <span className="font-mono font-bold text-amber-300">{players.length}</span>
                  {isAdmin && (
                    <span className="ml-2 text-emerald-300">· Her oyuncuya doğrudan Para Ekle veya hızlı tutar butonlarını kullan.</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleRefreshPlayers}
                  disabled={refreshingPlayers}
                  className="flex items-center gap-1.5 border border-[#344036] bg-[#0e130f] px-2.5 py-1 text-xs text-[#dce5d9] hover:border-amber-500/60 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshingPlayers ? 'animate-spin' : ''}`} />
                  <span>{refreshingPlayers ? 'Yenileniyor...' : 'Listeyi Yenile'}</span>
                </button>
              </div>

              {players.length === 0 ? (
                <p className="text-sm text-[#8d9d89]">Kayıtlı oyuncu bulunamadı.</p>
              ) : (
                players.map((p) => {
                  const isTempBanned = Boolean(p.bannedUntil && p.bannedUntil > Date.now());
                  const isBanned = p.bannedPermanent || isTempBanned;
                  const rowFeedback = moneyFeedback[p.username];
                  const isAddingMoney = busyMoneyUser === p.username;
                  return (
                    <div key={p.username} className="border border-[#2c362e] bg-[#141a15] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-display text-xl font-bold">{p.username}</span>
                            {p.username.toLowerCase() === 'mustafafrizcthe1' && (
                              <span className="font-mono text-[10px] text-amber-400">[ADMIN]</span>
                            )}
                            {p.isModerator && <span className="font-mono text-[10px] text-sky-400">[MOD]</span>}
                            {p.bannedPermanent && <span className="font-mono text-[10px] text-red-400">[KALICI BAN]</span>}
                            {isTempBanned && !p.bannedPermanent && (
                              <span className="font-mono text-[10px] text-amber-400">
                                [SÜRELİ BAN: {new Date(p.bannedUntil!).toLocaleString('tr-TR')}]
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-xs text-[#9fb09a] tabular-nums">
                            {p.money} Para · {p.achievementPoints} Puan · {p.wins}G / {p.losses}M
                          </div>
                          {rowFeedback && (
                            <div className={`mt-1 text-xs font-medium ${rowFeedback.ok ? 'text-emerald-300' : 'text-red-300'}`}>
                              {rowFeedback.text}
                            </div>
                          )}
                          {p.banReason && isBanned && (
                            <div className="mt-1 text-xs text-red-300">Sebep: {p.banReason}</div>
                          )}
                        </div>

                        <div className="flex flex-col items-start gap-2 sm:items-end">
                          {isAdmin && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {p.username.toLowerCase() !== 'mustafafrizcthe1' && (
                                <button
                                  type="button"
                                  onClick={() => handleQuickToggleMod(p.username, p.isModerator)}
                                  className={`px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                                    p.isModerator
                                      ? 'border border-sky-500/60 bg-sky-950/50 text-sky-200 hover:bg-red-950/50 hover:text-red-200 hover:border-red-500/60'
                                      : 'bg-sky-600 text-white hover:bg-sky-500'
                                  }`}
                                >
                                  {p.isModerator ? 'Mod Yetkisini Al' : 'Moderatör Yap'}
                                </button>
                              )}
                              <span className="flex items-center gap-1 text-[11px] font-mono text-emerald-400 ml-1">
                                <Coins className="h-3.5 w-3.5" />
                                Para:
                              </span>
                              <input
                                type="number"
                                inputMode="numeric"
                                min={1}
                                max={1000000}
                                placeholder="500"
                                value={moneyAmounts[p.username] ?? ''}
                                onChange={(e) =>
                                  setMoneyAmounts((prev) => ({ ...prev, [p.username]: e.target.value }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleAddMoney(p.username);
                                  }
                                }}
                                className="w-24 border border-emerald-700/60 bg-[#0c110d] px-2 py-1 text-xs font-mono outline-none focus:border-emerald-400"
                              />
                              <button
                                type="button"
                                disabled={isAddingMoney}
                                onClick={() => handleAddMoney(p.username)}
                                className="bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 whitespace-nowrap"
                              >
                                {isAddingMoney ? 'Ekleniyor...' : 'Para Ekle'}
                              </button>
                              {[500, 1000, 5000].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  disabled={isAddingMoney}
                                  onClick={() => handleAddMoney(p.username, preset)}
                                  className="border border-emerald-600/50 bg-emerald-950/40 px-2 py-1 font-mono text-[11px] font-semibold text-emerald-300 hover:bg-emerald-900/50 disabled:opacity-60 whitespace-nowrap"
                                >
                                  +{preset}
                                </button>
                              ))}
                            </div>
                          )}

                          {p.username.toLowerCase() !== 'mustafafrizcthe1' && (
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                placeholder="Sebep"
                                value={banReason[p.username] ?? ''}
                                onChange={(e) => setBanReason((prev) => ({ ...prev, [p.username]: e.target.value }))}
                                className="w-32 border border-[#313d33] bg-[#0c110d] px-2 py-1.5 text-xs outline-none"
                              />
                              <input
                                type="number"
                                min={1}
                                max={8760}
                                placeholder="Saat"
                                value={banHours[p.username] ?? '24'}
                                onChange={(e) => setBanHours((prev) => ({ ...prev, [p.username]: e.target.value }))}
                                className="w-16 border border-[#313d33] bg-[#0c110d] px-2 py-1.5 text-xs outline-none font-mono"
                              />
                              <button
                                onClick={() => handleBanAction(p.username, 'temp')}
                                className="bg-amber-600 px-2.5 py-1.5 text-xs font-semibold text-[#111510] hover:bg-amber-500 whitespace-nowrap"
                              >
                                Süreli Ban
                              </button>
                              <button
                                onClick={() => handleBanAction(p.username, 'permanent')}
                                className="bg-red-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-600 whitespace-nowrap"
                              >
                                Kalıcı Ban
                              </button>
                              {isBanned && (
                                <button
                                  onClick={() => handleBanAction(p.username, 'unban')}
                                  className="border border-emerald-500/60 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-950/40 whitespace-nowrap"
                                >
                                  Banı Kaldır
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* DESTEK / ŞİKAYET / ÖNERİ */}
          {tab === 'tickets' && canReply && (
            <div className="space-y-4">
              {tickets.length === 0 ? (
                <p className="text-sm text-[#8d9d89]">Henüz gelen talep veya şikayet yok.</p>
              ) : (
                tickets.map((t) => (
                  <div key={t.id} className="border border-[#2c362e] bg-[#141a15] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="font-mono font-bold text-amber-400">{t.category}</span>
                        <span className="mx-2 text-[#5f6e5c]">·</span>
                        <span className="font-semibold text-[#f0f3ee]">{t.username}</span>
                      </div>
                      <span className="font-mono text-[11px] text-[#7c8c79]">
                        {new Date(t.createdAt).toLocaleString('tr-TR')}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-[#dce5d9] whitespace-pre-wrap">{t.message}</p>

                    {t.reply && (
                      <div className="mt-3 border-l-2 border-emerald-500 bg-emerald-950/25 px-3 py-2 text-xs">
                        <div className="font-mono font-semibold text-emerald-400">
                          Gönderilen Yanıt ({t.repliedBy})
                        </div>
                        <p className="mt-1 text-emerald-100 whitespace-pre-wrap">{t.reply}</p>
                      </div>
                    )}

                    <div className="mt-3 flex gap-2">
                      <input
                        type="text"
                        value={replyDrafts[t.id] ?? ''}
                        onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                        placeholder={t.reply ? 'Yanıtı güncelle...' : 'Oyuncuya yanıt yaz...'}
                        className="flex-1 border border-[#313d33] bg-[#0c110d] px-3 py-2 text-xs outline-none focus:border-emerald-500"
                      />
                      <button
                        onClick={() => handleReplyTicket(t.id)}
                        className="bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap"
                      >
                        Yanıtla
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* MAĞAZA YÖNETİMİ */}
          {tab === 'store' && canStore && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-5">
              <form onSubmit={handleCreateStoreItem} className="space-y-2.5 border border-[#2c362e] bg-[#141a15] p-3.5 sm:col-span-2 h-fit">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold">
                    {editingStoreId ? 'Mağaza Paketini Düzenle' : 'Mağaza Paketi Ekle'}
                  </h3>
                  {editingStoreId && (
                    <button
                      type="button"
                      onClick={handleCancelEditStoreItem}
                      className="border border-[#344036] px-2 py-0.5 text-[11px] text-[#b8c4b4] hover:text-white"
                    >
                      İptal
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="Paket adı (ör. Kara & Hava Destek Paketi)"
                  required
                  className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2 text-sm outline-none"
                />
                <textarea
                  value={itemDesc}
                  onChange={(e) => setItemDesc(e.target.value)}
                  placeholder="Kısa açıklama"
                  rows={2}
                  className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2 text-sm outline-none"
                />

                {/* Multi-unit picker: Soldiers + Tanks + Fighter Jets */}
                <div className="border border-[#273129] bg-[#0f1410] p-2.5 space-y-2">
                  <div className="text-[11px] font-semibold text-amber-300">
                    Pakete Birlik Ekle (Asker, Tank, Uçak)
                  </div>
                  <div className="flex gap-1.5">
                    <select
                      value={itemUnit}
                      onChange={(e) => setItemUnit(e.target.value)}
                      className="flex-1 min-w-0 border border-[#313d33] bg-[#0c110d] px-2 py-1.5 text-xs outline-none"
                    >
                      <optgroup label="Askerler">
                        {ALL_UNITS.filter((u) => u.category === 'soldier').map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.roleLabel})
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Tank & Zırhlı Araçlar">
                        {ALL_UNITS.filter((u) => u.category === 'ground_vehicle').map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.roleLabel})
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Savaş Uçakları">
                        {ALL_UNITS.filter((u) => u.category === 'air').map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.roleLabel})
                          </option>
                        ))}
                      </optgroup>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={itemQty}
                      onChange={(e) => setItemQty(e.target.value)}
                      aria-label="Birlik adedi"
                      className="w-14 border border-[#313d33] bg-[#0c110d] px-2 py-1.5 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleAddUnitToPack}
                      className="flex items-center gap-1 bg-sky-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-600 whitespace-nowrap"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Ekle</span>
                    </button>
                  </div>

                  {packItems.length === 0 ? (
                    <p className="text-[11px] text-[#8d9d89]">
                      Henüz ürün eklenmedi. Yukarıdan asker, tank veya uçak ekleyin.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {packItems.map((entry) => (
                        <span
                          key={entry.unitId}
                          className="inline-flex items-center gap-1.5 border border-amber-500/40 bg-amber-950/25 px-2 py-0.5 text-[11px] text-amber-200"
                        >
                          <span className="font-mono font-bold">{entry.quantity}x</span>
                          <span>{UNIT_MAP[entry.unitId]?.name || entry.unitId}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveUnitFromPack(entry.unitId)}
                            className="text-red-400 hover:text-red-300"
                            aria-label="Kaldır"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-[#95a491]">Paket Fiyatı (Para)</label>
                    <input type="number" min={50} max={50000} value={itemPrice} onChange={(e) => setItemPrice(e.target.value)} className="w-full border border-[#313d33] bg-[#0c110d] px-2 py-1.5 text-sm font-mono" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#95a491]">Kaç Maç Geçerli</label>
                    <input type="number" min={1} max={50} value={itemUses} onChange={(e) => setItemUses(e.target.value)} className="w-full border border-[#313d33] bg-[#0c110d] px-2 py-1.5 text-sm font-mono" />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={packItems.length === 0}
                  className="w-full bg-amber-600 py-2 text-sm font-bold text-[#111510] hover:bg-amber-500 disabled:opacity-50"
                >
                  {editingStoreId
                    ? `Değişiklikleri Kaydet (${packItems.length} çeşit)`
                    : `Paketi Mağazaya Ekle (${packItems.length} çeşit)`}
                </button>
              </form>

              <div className="space-y-2.5 sm:col-span-3 max-h-[calc(95vh-9.5rem)] overflow-y-auto pr-1">
                {storeItems.length === 0 ? (
                  <p className="text-sm text-[#8d9d89]">Mağazada henüz ürün yok.</p>
                ) : (
                  storeItems.map((item) => {
                    const entries = getPackEntries(item);
                    return (
                      <div
                        key={item.id}
                        className={`flex items-start justify-between gap-3 border p-4 ${
                          editingStoreId === item.id
                            ? 'border-amber-500 bg-[#1a1811]'
                            : 'border-[#2c362e] bg-[#141a15]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#f2f4ef]">{item.name}</div>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {entries.map((e) => (
                              <span
                                key={e.unitId}
                                className="border border-[#2f3b31] bg-[#0e130f] px-1.5 py-0.5 font-mono text-[11px] text-amber-300"
                              >
                                {e.quantity}x {UNIT_MAP[e.unitId]?.name || e.unitId}
                              </span>
                            ))}
                          </div>
                          <div className="mt-1 font-mono text-xs text-emerald-400">
                            {item.price} Para · {item.usesLimit} maç geçerli
                          </div>
                          {item.description && <p className="mt-1 text-xs text-[#9fb09a]">{item.description}</p>}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleStartEditStoreItem(item)}
                            className="p-1.5 text-amber-400 hover:bg-amber-950/40"
                            title="Ürünü düzenle"
                            aria-label="Ürünü düzenle"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteStoreItem(item.id)}
                            className="p-1.5 text-red-400 hover:bg-red-950/40"
                            title="Ürünü kaldır"
                            aria-label="Ürünü kaldır"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ADONIS GÜVENLİK SİSTEMLERİ (Admin & Yetkili Moderatörler) */}
          {tab === 'adonis' && canAdonis && (
            <AdonisPanel
              token={session.token}
              isAdmin={isAdmin}
              incidents={adonisIncidents}
              onRefresh={async () => {
                setAdonisIncidents(await apiStaffGetAdonis(session.token));
              }}
              notify={notify}
              onStartCheatTestMatch={isAdmin ? onStartAdonisTestMatch : undefined}
            />
          )}

          {/* MODERATÖR YÖNETİMİ (Admin Only) */}
          {tab === 'mods' && isAdmin && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-5">
              <form onSubmit={handleAddMod} className="space-y-2.5 border border-[#2c362e] bg-[#141a15] p-3.5 sm:col-span-2 h-fit">
                <h3 className="font-display text-xl font-bold">Kayıtlı Hesabı Moderatör Yap</h3>
                <p className="text-[11px] text-[#9fb09a] leading-snug">
                  Oyunda kayıtlı bir hesap seçtiğinde o oyuncunun sağ üst köşesinde otomatik olarak Mod Portalı açılır.
                </p>
                <select
                  value={newModUser}
                  onChange={(e) => setNewModUser(e.target.value)}
                  className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2 text-sm outline-none focus:border-sky-400"
                >
                  <option value="">Kayıtlı oyuncu seç...</option>
                  {players
                    .filter((pl) => pl.username.toLowerCase() !== 'mustafafrizcthe1' && !pl.isModerator)
                    .map((pl) => (
                      <option key={pl.username} value={pl.username}>
                        {pl.username} ({pl.achievementPoints} Puan)
                      </option>
                    ))}
                </select>
                <input
                  type="text"
                  value={newModUser}
                  onChange={(e) => setNewModUser(e.target.value)}
                  placeholder="Veya kullanıcı adını yaz"
                  required
                  className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2 text-sm outline-none"
                />
                <input
                  type="password"
                  value={newModPass}
                  onChange={(e) => setNewModPass(e.target.value)}
                  placeholder="Ayrı şifre (kayıtlı hesapta boş bırakabilirsin)"
                  className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2 text-sm outline-none"
                />
                <select
                  value={newModRank}
                  onChange={(e) => setNewModRank(e.target.value as ModeratorRank)}
                  className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2 text-sm outline-none"
                >
                  {RANKS_MOD.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>

                <div className="space-y-1.5 pt-1 text-xs">
                  <PermToggle label="Taleplere / şikayetlere yanıt verebilsin" checked={newModPerms.canReplyTickets} onChange={(v) => setNewModPerms((p) => ({ ...p, canReplyTickets: v }))} />
                  <PermToggle label="Oyuncu banlayabilsin" checked={newModPerms.canBan} onChange={(v) => setNewModPerms((p) => ({ ...p, canBan: v }))} />
                  <PermToggle label="Duyuru yayınlayabilsin" checked={newModPerms.canAnnounce} onChange={(v) => setNewModPerms((p) => ({ ...p, canAnnounce: v }))} />
                  <PermToggle label="Mağaza ürünlerini düzenleyebilsin" checked={newModPerms.canManageStore} onChange={(v) => setNewModPerms((p) => ({ ...p, canManageStore: v }))} />
                  <PermToggle label="Adonis Güvenlik Sistemlerine erişebilsin" checked={newModPerms.canViewAdonis} onChange={(v) => setNewModPerms((p) => ({ ...p, canViewAdonis: v }))} />
                </div>

                <button type="submit" className="w-full bg-sky-600 py-2 text-sm font-bold text-white hover:bg-sky-500">
                  Moderatör Ata
                </button>
              </form>

              <div className="sm:col-span-3 border border-[#2c362e] bg-[#141a15] flex flex-col max-h-[calc(95vh-9.5rem)] overflow-hidden">
                <div className="flex items-center justify-between border-b border-[#273129] bg-[#182019] px-3.5 py-2 shrink-0">
                  <h3 className="font-display text-lg font-bold tracking-wide text-sky-300">
                    Tüm Moderatörler Listesi
                  </h3>
                  <span className="font-mono text-xs text-[#9fb09a] tabular-nums">
                    Toplam: {mods.length}
                  </span>
                </div>

                {mods.length === 0 ? (
                  <p className="p-4 text-sm text-[#8d9d89]">Henüz moderatör eklenmemiş.</p>
                ) : (
                  <div className="flex-1 overflow-auto">
                    <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                      <thead className="sticky top-0 bg-[#101611] text-[10px] font-mono uppercase tracking-wider text-[#95a491] border-b border-[#273129]">
                        <tr>
                          <th className="py-2 px-3 w-8">#</th>
                          <th className="py-2 px-3">Kullanıcı Adı</th>
                          <th className="py-2 px-3">Rütbe</th>
                          <th className="py-2 px-3">Yetkiler</th>
                          <th className="py-2 px-3 whitespace-nowrap">Tarih</th>
                          <th className="py-2 px-3 text-right">İşlem</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#242e26]">
                        {mods.map((m, idx) => (
                          <tr key={m.username} className="hover:bg-[#19211b] align-middle">
                            <td className="py-2.5 px-3 font-mono text-[#7c8c79] tabular-nums">{idx + 1}</td>
                            <td className="py-2.5 px-3 font-semibold text-sky-300 whitespace-nowrap">
                              {m.username}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <select
                                value={m.rank}
                                onChange={(e) => handleUpdateMod(m, e.target.value as ModeratorRank, m.permissions)}
                                className="border border-[#313d33] bg-[#0c110d] px-2 py-1 text-[11px] outline-none focus:border-sky-400"
                              >
                                {RANKS_MOD.map((r) => (
                                  <option key={r} value={r}>{r}</option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                                <PermToggle label="Talep" checked={m.permissions.canReplyTickets} onChange={(v) => handleUpdateMod(m, m.rank, { ...m.permissions, canReplyTickets: v })} />
                                <PermToggle label="Ban" checked={m.permissions.canBan} onChange={(v) => handleUpdateMod(m, m.rank, { ...m.permissions, canBan: v })} />
                                <PermToggle label="Duyuru" checked={m.permissions.canAnnounce} onChange={(v) => handleUpdateMod(m, m.rank, { ...m.permissions, canAnnounce: v })} />
                                <PermToggle label="Mağaza" checked={m.permissions.canManageStore} onChange={(v) => handleUpdateMod(m, m.rank, { ...m.permissions, canManageStore: v })} />
                                <PermToggle label="Adonis" checked={Boolean(m.permissions.canViewAdonis)} onChange={(v) => handleUpdateMod(m, m.rank, { ...m.permissions, canViewAdonis: v })} />
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[10px] text-[#859581] whitespace-nowrap">
                              {new Date(m.createdAt).toLocaleDateString('tr-TR')}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                onClick={() => handleDeleteMod(m.username)}
                                className="inline-flex items-center justify-center p-1.5 text-red-400 hover:bg-red-950/40"
                                title="Moderatörü çıkar"
                                aria-label="Moderatörü çıkar"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* OYUN & APK AYIRMA / ÇIKTI */}
          {tab === 'apk' && isAdmin && (
            <div className="space-y-4">
              <div className="border border-emerald-500/35 bg-[#131b15] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                      Herkese Açık Oyun ve Portal Adresi (Tek Uygulama)
                    </p>
                    <p className="mt-1 font-mono text-xs text-[#eef1ec] break-all">
                      {gameBundle?.gameUrl || `${window.location.origin.replace('://ais-dev-', '://ais-pre-')}/`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        gameBundle?.gameUrl || `${window.location.origin.replace('://ais-dev-', '://ais-pre-')}/`,
                        'gameUrl'
                      )
                    }
                    className="flex shrink-0 items-center gap-1 border border-emerald-500/50 bg-emerald-950/50 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/50"
                  >
                    {copiedFlag === 'gameUrl' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedFlag === 'gameUrl' ? 'Kopyalandı' : 'Linki Kopyala'}</span>
                  </button>
                </div>
                {window.location.hostname.startsWith('ais-dev-') && (
                  <p className="border-t border-emerald-500/20 pt-2 text-[11px] leading-relaxed text-[#a8bba3]">
                    Not: <span className="font-mono text-[#d4e0d0]">ais-dev-...</span> önizleme adresi yalnızca geliştirici oturumuna açıktır ve dış tarayıcı/telefondan açıldığında 403 hatası verir. Yukarıdaki <span className="font-mono text-emerald-300">ais-pre-...</span> adresinin dışarıdan açılması için AI Studio sağ üstten uygulamayı Paylaş/Yayınla (Share/Publish) yapın.
                  </p>
                )}
              </div>

              <div className="border border-[#2c362e] bg-[#141a15] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-xl font-bold">Oyun APK Çıktısı (`index.html`)</h3>
                    <p className="text-xs text-[#9fb09a]">
                      Dış HTML-to-APK sitelerine doğrudan yapıştırabilir veya `index.html` olarak indirip paketleyebilirsin.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBundleMode('built')}
                      className={`px-3 py-1.5 text-xs font-semibold border ${
                        bundleMode === 'built'
                          ? 'border-amber-500 bg-amber-600 text-[#111510]'
                          : 'border-[#313d33] bg-[#0e130f] text-[#b8c4b4]'
                      }`}
                    >
                      Tek Dosya Tam `index.html`
                    </button>
                    <button
                      type="button"
                      onClick={() => setBundleMode('wrapper')}
                      className={`px-3 py-1.5 text-xs font-semibold border ${
                        bundleMode === 'wrapper'
                          ? 'border-amber-500 bg-amber-600 text-[#111510]'
                          : 'border-[#313d33] bg-[#0e130f] text-[#b8c4b4]'
                      }`}
                    >
                      WebView APK Sarıcı (`index.html`)
                    </button>
                  </div>
                </div>

                {gameBundle ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          copyText(
                            bundleMode === 'wrapper' ? gameBundle.wrapperHtml : gameBundle.builtHtml,
                            'code'
                          )
                        }
                        className="flex items-center gap-1.5 bg-amber-600 px-4 py-2 text-xs font-bold text-[#111510] hover:bg-amber-500"
                      >
                        {copiedFlag === 'code' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedFlag === 'code' ? 'Kopyalandı!' : 'Tüm Kodu Kopyala'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadHtml(
                            bundleMode === 'wrapper' ? gameBundle.wrapperHtml : gameBundle.builtHtml,
                            'index.html'
                          )
                        }
                        className="flex items-center gap-1.5 border border-emerald-500/60 bg-emerald-950/60 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/60"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>index.html Olarak İndir</span>
                      </button>
                      <span className="font-mono text-[11px] text-[#8fa08b]">
                        {bundleMode === 'built'
                          ? gameBundle.hasBuiltHtml
                            ? `Eksiksiz tek dosya APK paketi (${Math.round(gameBundle.builtHtml.length / 1024)} KB) yüklendi.`
                            : 'Geliştirme index.html şablonu gösteriliyor.'
                          : 'Dış HTML-to-APK siteleri için hafif WebView tam ekran yatay sarıcı.'}
                      </span>
                    </div>

                    {(() => {
                      const activeHtml = bundleMode === 'wrapper' ? gameBundle.wrapperHtml : gameBundle.builtHtml;
                      const previewText =
                        activeHtml.length > 24000
                          ? `${activeHtml.slice(0, 12000)}\n\n/* ... (${Math.round(activeHtml.length / 1024)} KB tam index.html — İndir veya Tüm Kodu Kopyala butonunu kullan) ... */\n\n${activeHtml.slice(-4000)}`
                          : activeHtml;
                      return (
                        <textarea
                          readOnly
                          value={previewText}
                          className="h-72 w-full border border-[#313d33] bg-[#0b0f0c] p-3 font-mono text-[11px] leading-relaxed text-[#d7dfd4] outline-none"
                          spellCheck={false}
                        />
                      );
                    })()}
                  </>
                ) : (
                  <p className="text-xs text-[#95a491]">Oyun paketi yükleniyor...</p>
                )}
              </div>
            </div>
          )}

          {/* ADMIN ŞİFRE DEĞİŞTİRME */}
          {tab === 'password' && isAdmin && (
            <form onSubmit={handleAdminPasswordChange} className="max-w-md space-y-4 border border-[#2c362e] bg-[#141a15] p-6">
              <h3 className="font-display text-2xl font-bold">Admin Şifresini Değiştir</h3>
              <div>
                <label className="mb-1 block text-xs text-[#9fb09a]">Mevcut Admin Şifresi</label>
                <input
                  type="password"
                  value={curAdminPass}
                  onChange={(e) => setCurAdminPass(e.target.value)}
                  required
                  className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2 text-sm outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9fb09a]">Yeni Admin Şifresi (en az 6 karakter)</label>
                <input
                  type="password"
                  value={nextAdminPass}
                  onChange={(e) => setNextAdminPass(e.target.value)}
                  minLength={6}
                  required
                  className="w-full border border-[#313d33] bg-[#0c110d] px-3 py-2 text-sm outline-none focus:border-amber-500"
                />
              </div>
              <button type="submit" className="bg-amber-600 px-5 py-2.5 text-sm font-bold text-[#111510] hover:bg-amber-500">
                Şifreyi Güncelle
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

function TabBtn({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 px-4 py-3 text-xs font-semibold transition-colors whitespace-nowrap ${
        active ? 'border-b-2 border-amber-500 bg-[#1a221b] text-amber-300' : 'text-[#95a491] hover:text-white'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function PermToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[#cbd5c8]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-amber-500"
      />
      <span>{label}</span>
    </label>
  );
}
