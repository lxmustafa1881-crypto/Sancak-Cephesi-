/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  LifeBuoy,
  LogOut,
  Maximize2,
  Megaphone,
  Minimize2,
  Play,
  Power,
  RotateCw,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Store,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  COMMANDER_MAP,
  DEFAULT_SETTINGS,
  SCREEN_SCALES,
  clampScreenScale,
  getRankInfo,
  type BotDifficulty,
  type MapId,
  type MatchState,
  type PlayerSettings,
  type RoomSummary,
  type ScreenScale,
  type Side,
  type UserProfile,
} from './game/data.ts';
import {
  apiEquip,
  apiGetAnnouncements,
  apiGetMe,
  apiLogout,
  apiRestoreSession,
  apiSaveOnExit,
  apiStaffEnter,
  apiSubmitMatchResult,
  apiUnlock,
  getWebSocketUrl,
  type StaffSession,
} from './game/api.ts';
import { audio } from './game/audio.ts';
import {
  enterFullscreen,
  exitFullscreen,
  isNativeFullscreen,
  subscribeFullscreenChange,
  tryLockLandscape,
} from './game/fullscreen.ts';
import { BootLoadingScreen, ExitLoadingScreen, MatchLoadingScreen } from './components/LoadingScreens.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { RankModal, SupportModal } from './components/Modals.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { AnnouncementsView, StoreView } from './components/CommunityViews.tsx';
import { RankInsignia } from './components/Insignia.tsx';
import { CommandersView, SoldiersView, VehiclesView } from './components/ArmoryScreens.tsx';
import { PlayFlow } from './components/PlayFlow.tsx';
import { BattlefieldView } from './components/BattlefieldView.tsx';
import { StaffPortal } from './components/StaffPortal.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAComponents.tsx';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  logoutFirebase,
  recordMatchInFirestore,
  subscribeFirebaseAuth,
  syncProfileToFirestore,
} from './firebase.ts';

type AppScreen =
  | 'boot'
  | 'auth'
  | 'menu'
  | 'play'
  | 'store'
  | 'commanders'
  | 'vehicles'
  | 'soldiers'
  | 'announcements'
  | 'match_loading'
  | 'exit_loading'
  | 'battle'
  | 'exited';

const HERO_SOLDIER_IMG = '/src/assets/images/hero_soldier_tr_1798738973984.jpg';
const PREFS_KEY = 'sancak_ui_settings_v1';

function isStaffRoutePath(): boolean {
  if (typeof window === 'undefined' || window.__SANCAK_APK_MODE__) return false;
  const p = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  const h = window.location.hash.replace(/^#\/?/, '').replace(/\/+$/, '').toLowerCase();
  const q = (new URLSearchParams(window.location.search).get('panel') || '').toLowerCase();
  return (
    p === '/yonetim' ||
    p === '/admin' ||
    p === '/mod' ||
    h === 'yonetim' ||
    h === 'admin' ||
    h === 'mod' ||
    q === 'yonetim' ||
    q === 'admin' ||
    q === 'mod'
  );
}

const APP_SCALE_CLASSES: Record<ScreenScale, string> = {
  50: 'scale-[0.50]',
  55: 'scale-[0.55]',
  60: 'scale-[0.60]',
  65: 'scale-[0.65]',
  70: 'scale-[0.70]',
  75: 'scale-[0.75]',
  80: 'scale-[0.80]',
  85: 'scale-[0.85]',
  90: 'scale-[0.90]',
  95: 'scale-[0.95]',
  100: '',
};

function loadSavedSettings(): PlayerSettings {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PlayerSettings>;
    return {
      musicVolume: typeof parsed.musicVolume === 'number' ? Math.max(0, Math.min(100, parsed.musicVolume)) : DEFAULT_SETTINGS.musicVolume,
      sfxVolume: typeof parsed.sfxVolume === 'number' ? Math.max(0, Math.min(100, parsed.sfxVolume)) : DEFAULT_SETTINGS.sfxVolume,
      muted: Boolean(parsed.muted),
      targetFps: parsed.targetFps === 90 || parsed.targetFps === 120 ? parsed.targetFps : 60,
      graphicsQuality:
        parsed.graphicsQuality === 'dusuk' || parsed.graphicsQuality === 'orta' || parsed.graphicsQuality === 'yuksek'
          ? parsed.graphicsQuality
          : 'yuksek',
      screenScale: clampScreenScale(parsed.screenScale),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('boot');
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<PlayerSettings>(() => loadSavedSettings());
  const [sessionChecked, setSessionChecked] = useState(false);
  const [bootDone, setBootDone] = useState(false);
  const [announcementCount, setAnnouncementCount] = useState(0);

  const [showRankModal, setShowRankModal] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [staffSession, setStaffSession] = useState<StaffSession | null>(null);
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [exitReason, setExitReason] = useState<'match_end' | 'match_exit'>('match_exit');
  const [adonisBanNotice, setAdonisBanNotice] = useState<string | null>(null);
  const [isStaffRoute, setIsStaffRoute] = useState<boolean>(() => isStaffRoutePath());
  const [isFullscreen, setIsFullscreen] = useState(() => isNativeFullscreen());
  const [appImmersive, setAppImmersive] = useState(false);
  const [fsNotice, setFsNotice] = useState<string | null>(null);
  const effectiveFullscreen = isFullscreen || appImmersive;
  const appScrollRef = useRef<HTMLDivElement | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [armoryFeedback, setArmoryFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [activeMatch, setActiveMatch] = useState<{
    nonce: number;
    mapId: MapId;
    commanderId: string;
    side: Side;
    botDifficulty: BotDifficulty;
    mode: 'bot' | 'mp';
    roomCode: string | null;
    opponentLabel: string;
    previousPoints: number;
    cheatTestMode?: boolean;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const serverStateRef = useRef<MatchState | null>(null);
  const serverEventsRef = useRef<Array<{ kind: string; side?: Side; name?: string; locked?: boolean }>>([]);
  const [openRooms, setOpenRooms] = useState<RoomSummary[]>([]);
  const [waitingRoomCode, setWaitingRoomCode] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Sync UI preferences (audio & graphics) to localStorage (never auth tokens)
  useEffect(() => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
    audio.setVolumes(settings.musicVolume, settings.sfxVolume, settings.muted);
  }, [settings]);

  // Auto-save settings and flush server progress when app/tab is closed or sent to background
  useEffect(() => {
    const flushState = () => {
      try {
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(settings));
      } catch {
        // ignore storage errors
      }
      if (token) {
        void apiSaveOnExit(token);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushState();
    };
    window.addEventListener('pagehide', flushState);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushState);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [settings, token]);

  // Persistent single-login session restore via HttpOnly cookie
  useEffect(() => {
    apiRestoreSession()
      .then((res) => {
        if (res.authenticated && res.token && res.profile) {
          setToken(res.token);
          setProfile(res.profile);
        }
      })
      .catch(() => {})
      .finally(() => setSessionChecked(true));
  }, []);

  useEffect(() => {
    if (screen === 'boot' && bootDone && sessionChecked) {
      setScreen(token && profile ? 'menu' : 'auth');
    }
  }, [screen, bootDone, sessionChecked, token, profile]);

  useEffect(() => {
    if (screen === 'menu') {
      apiGetAnnouncements()
        .then((list) => setAnnouncementCount(list.length))
        .catch(() => {});
    }
    if (screen === 'battle') {
      audio.setScene('battle');
    } else if (screen === 'exited') {
      audio.setScene('silent');
    } else {
      audio.setScene('menu');
    }
  }, [screen]);

  // Unlock Web Audio on first user interaction so the Turkish march begins automatically
  useEffect(() => {
    const onFirstGesture = () => {
      audio.unlock();
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  useEffect(() => {
    setIsFullscreen(isNativeFullscreen());
    return subscribeFullscreenChange((active) => {
      setIsFullscreen(active);
      if (active) setAppImmersive(false);
    });
  }, []);

  useEffect(() => {
    return subscribeFirebaseAuth((user) => {
      setFirebaseUser(user);
    });
  }, []);

  useEffect(() => {
    const syncRoute = () => setIsStaffRoute(isStaffRoutePath());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  useEffect(() => {
    if (screen === 'battle') return;
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    appScrollRef.current?.scrollTo({ top: 0 });
  }, [screen]);

  const toggleMute = () => {
    setSettings((prev) => ({ ...prev, muted: !prev.muted }));
  };

  const stepScreenScale = (dir: -1 | 1) => {
    audio.playClick();
    setSettings((prev) => {
      const idx = SCREEN_SCALES.indexOf(prev.screenScale);
      const nextIdx = Math.max(0, Math.min(SCREEN_SCALES.length - 1, idx + dir));
      return { ...prev, screenScale: SCREEN_SCALES[nextIdx] };
    });
  };

  const fsNoticeTimerRef = useRef<number | null>(null);
  const showFsNotice = (msg: string) => {
    setFsNotice(msg);
    if (fsNoticeTimerRef.current) window.clearTimeout(fsNoticeTimerRef.current);
    fsNoticeTimerRef.current = window.setTimeout(() => setFsNotice(null), 2600);
  };

  const toggleAppFullscreen = async () => {
    audio.playClick();
    if (isNativeFullscreen() || appImmersive) {
      await exitFullscreen();
      setAppImmersive(false);
      setFsNotice(null);
      return;
    }
    const entered = await enterFullscreen(document.documentElement);
    if (!entered) {
      tryLockLandscape();
      setAppImmersive(true);
      showFsNotice('Geniş tam görünüm açıldı.');
    } else {
      setAppImmersive(false);
      setFsNotice(null);
    }
  };

  // Connect WebSocket when authenticated
  useEffect(() => {
    if (!token) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    const ws = new WebSocket(getWebSocketUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', token }));
      ws.send(JSON.stringify({ type: 'room:list' }));
    };

    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'room:list' && Array.isArray(msg.rooms)) {
        setOpenRooms(msg.rooms as RoomSummary[]);
      } else if (msg.type === 'room:created' && typeof msg.code === 'string') {
        setWaitingRoomCode(msg.code);
        setRoomError(null);
      } else if (msg.type === 'error' && typeof msg.message === 'string') {
        setRoomError(msg.message);
      } else if (msg.type === 'profile:updated' && msg.profile) {
        const updated = msg.profile as UserProfile;
        setProfile(updated);
        if (firebaseUser?.emailVerified) {
          void syncProfileToFirestore(firebaseUser, updated).catch(() => {});
        }
      } else if (msg.type === 'adonis:banned' && typeof msg.message === 'string') {
        setAdonisBanNotice(msg.message);
        setToken(null);
        setProfile(null);
        setWaitingRoomCode(null);
        serverStateRef.current = null;
        setScreen('auth');
      } else if (msg.type === 'match:start' && msg.state) {
        const st = msg.state as MatchState;
        const side = (msg.side === 'savunan' ? 'savunan' : 'saldiran') as Side;
        const enemySide: Side = side === 'saldiran' ? 'savunan' : 'saldiran';
        serverStateRef.current = st;
        serverEventsRef.current = [];
        setWaitingRoomCode(null);
        setRoomError(null);

        setProfile((cur) => {
          setActiveMatch({
            nonce: Date.now(),
            mapId: st.mapId,
            commanderId: st[side].commanderId,
            side,
            botDifficulty: st.botDifficulty ?? 'orta',
            mode: 'mp',
            roomCode: typeof msg.roomCode === 'string' ? msg.roomCode : null,
            opponentLabel: st[enemySide].playerName,
            previousPoints: cur?.achievementPoints ?? 0,
          });
          return cur;
        });

        audio.playJetFlyby();
        setScreen('match_loading');
      } else if (msg.type === 'match:state' && msg.state) {
        serverStateRef.current = msg.state as MatchState;
        if (Array.isArray(msg.events) && msg.events.length > 0) {
          serverEventsRef.current.push(
            ...(msg.events as Array<{ kind: string; side?: Side; name?: string; locked?: boolean }>)
          );
        }
      }
    };

    ws.onclose = () => {
      if (wsRef.current === ws) wsRef.current = null;
    };

    return () => {
      ws.close();
      if (wsRef.current === ws) wsRef.current = null;
    };
  }, [token]);

  const sendWs = (payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const handleAuthSuccess = (newToken: string, newProfile: UserProfile) => {
    audio.unlock();
    audio.playClick();
    setToken(newToken);
    setProfile(newProfile);
    setScreen('menu');
  };

  const handleLogoutAccount = async () => {
    if (token) await apiLogout(token);
    await logoutFirebase().catch(() => {});
    sendWs({ type: 'room:leave' });
    setToken(null);
    setProfile(null);
    setFirebaseUser(null);
    setWaitingRoomCode(null);
    setShowRankModal(false);
    setShowSupportModal(false);
    setShowSettingsModal(false);
    setStaffSession(null);
    setScreen('auth');
  };

  const refreshActiveProfile = useCallback(async () => {
    if (!token) return;
    try {
      const fresh = await apiGetMe(token);
      setProfile(fresh);
      if (firebaseUser?.emailVerified) {
        void syncProfileToFirestore(firebaseUser, fresh).catch(() => {});
      }
    } catch {
      // ignore transient refresh failure
    }
  }, [token, firebaseUser]);

  const openInGamePortal = async () => {
    if (!token || !profile?.staffRole || staffBusy) return;
    audio.playClick();
    setStaffBusy(true);
    setStaffError(null);
    try {
      const sess = await apiStaffEnter(token);
      setStaffSession(sess);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Yetkili portalına giriş yapılamadı.';
      setStaffError(msg);
      window.setTimeout(() => setStaffError(null), 3200);
    } finally {
      setStaffBusy(false);
    }
  };

  const handleExitGame = async () => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
    sendWs({ type: 'room:leave' });
    audio.stopMusic();
    // Save & flush player data on server WITHOUT clearing persistent login cookie!
    if (token) {
      const saved = await apiSaveOnExit(token);
      if (saved) setProfile(saved);
    }
    setWaitingRoomCode(null);
    setScreen('exited');
  };

  const handleUnlock = async (kind: 'commander' | 'soldier' | 'vehicle', id: string) => {
    if (!token) return;
    setBusyId(id);
    setArmoryFeedback(null);
    try {
      const updated = await apiUnlock(token, kind, id);
      setProfile(updated);
      if (firebaseUser?.emailVerified) {
        void syncProfileToFirestore(firebaseUser, updated).catch(() => {});
      }
      audio.playCapture(true);
      setArmoryFeedback('Satın alma tamamlandı ve hesabına kaydedildi.');
    } catch (err) {
      setArmoryFeedback(err instanceof Error ? err.message : 'Satın alınamadı.');
    } finally {
      setBusyId(null);
    }
  };

  const handleEquip = async (payload: { commanderId?: string; soldierId?: string; vehicleId?: string }) => {
    if (!token) return;
    setBusyId(payload.commanderId || payload.soldierId || payload.vehicleId || null);
    setArmoryFeedback(null);
    try {
      const updated = await apiEquip(token, payload);
      setProfile(updated);
      if (firebaseUser?.emailVerified) {
        void syncProfileToFirestore(firebaseUser, updated).catch(() => {});
      }
      audio.playClick();
      setArmoryFeedback('Seçimin güncellendi.');
    } catch (err) {
      setArmoryFeedback(err instanceof Error ? err.message : 'Seçim kaydedilemedi.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStartBotMatch = (
    mapId: MapId,
    commanderId: string,
    side: Side,
    botDifficulty: BotDifficulty,
    cheatTestMode = false
  ) => {
    if (!profile) return;
    audio.unlock();
    audio.playJetFlyby();
    const diffLabel =
      botDifficulty === 'kolay' ? 'Kolay' : botDifficulty === 'orta' ? 'Orta' : 'Zor';
    setActiveMatch({
      nonce: Date.now(),
      mapId,
      commanderId,
      side,
      botDifficulty,
      mode: 'bot',
      roomCode: null,
      opponentLabel: cheatTestMode
        ? 'Adonis Hile Test Hedefi'
        : `${side === 'saldiran' ? 'Savunma' : 'Saldırı'} Botu (${diffLabel})`,
      previousPoints: profile.achievementPoints,
      cheatTestMode,
    });
    setScreen('match_loading');
  };

  const handleStartAdonisTestMatch = () => {
    if (!profile || profile.staffRole !== 'admin') return;
    setStaffSession(null);
    handleStartBotMatch(
      'kuzey_irak',
      profile.selectedCommander || 'mehmet',
      'saldiran',
      'orta',
      true
    );
  };

  const handleSoloFinish = useCallback(
    async (matchId: string, won: boolean) => {
      if (!token) return;
      const updated = await apiSubmitMatchResult(token, matchId, won);
      setProfile(updated);
      if (firebaseUser?.emailVerified) {
        void syncProfileToFirestore(firebaseUser, updated).catch(() => {});
        if (activeMatch) {
          void recordMatchInFirestore(firebaseUser, {
            matchId,
            mapId: activeMatch.mapId,
            mode: activeMatch.mode,
            side: activeMatch.side,
            won,
          }).catch(() => {});
        }
      }
    },
    [token, firebaseUser, activeMatch]
  );

  const handleCreateRoom = (
    mapId: MapId,
    commanderId: string,
    side: Side,
    botDifficulty: BotDifficulty
  ) => {
    setRoomError(null);
    sendWs({ type: 'room:create', mapId, commanderId, side, botDifficulty });
  };

  const handleJoinRoom = (code: string, commanderId: string) => {
    setRoomError(null);
    sendWs({ type: 'room:join', code, commanderId });
  };

  // Dedicated browser-only Admin & Moderator portal (/yonetim, /admin, /mod)
  if (isStaffRoute) {
    return (
      <>
        <StaffPortal standalone />
        <OfflineIndicator />
      </>
    );
  }

  // Boot Tank Loading Screen (auto-skips Auth if persistent session cookie restored!)
  if (screen === 'boot') {
    return <BootLoadingScreen onDone={() => setBootDone(true)} />;
  }

  // Exited Screen (all progress, settings & session remain saved!)
  if (screen === 'exited') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0c100d] px-4 text-center">
        <h1 className="font-display text-4xl font-bold tracking-wide text-[#f2f4ef]">
          Oyundan Çıkıldı
        </h1>
        <p className="mt-2 max-w-md text-sm text-[#9fb09a]">
          Rütben, paran, açık birliklerin, envanterin, ayarların ve oturumun bu cihazda kaydedildi. Tekrar açtığında şifre sormadan devam edebilirsin.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={() => setScreen(token && profile ? 'menu' : 'auth')}
            className="bg-amber-600 px-6 py-3 text-sm font-semibold text-[#111510] hover:bg-amber-500"
          >
            {token && profile ? 'Oyuna Geri Dön' : 'Yeniden Giriş Yap'}
          </button>
        </div>
      </div>
    );
  }

  // Auth Screen
  if (screen === 'auth' || !profile || !token) {
    return (
      <>
        <LandscapeGuard />
        {adonisBanNotice && (
          <div className="fixed top-3 left-1/2 z-[120] w-[92%] max-w-lg -translate-x-1/2 border border-red-500/80 bg-red-950/95 px-4 py-3 text-center text-xs font-medium text-red-100 shadow-2xl">
            <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-red-300">
              Adonis Güvenlik Sistemi
            </div>
            <p className="mt-1">{adonisBanNotice}</p>
            <button
              type="button"
              onClick={() => setAdonisBanNotice(null)}
              className="mt-2 border border-red-400/60 px-3 py-1 text-[11px] hover:bg-red-900/60"
            >
              Tamam
            </button>
          </div>
        )}
        <AuthScreen onSuccess={handleAuthSuccess} />
        <OfflineIndicator />
      </>
    );
  }

  // Post-match / Match Exit Loading Screen (Marching Soldier!)
  if (screen === 'exit_loading') {
    return (
      <ExitLoadingScreen
        reason={exitReason}
        onDone={() => setScreen('menu')}
      />
    );
  }

  // Match Loading Screen (Fighter Jet Flyby!)
  if (screen === 'match_loading' && activeMatch) {
    return (
      <MatchLoadingScreen
        key={activeMatch.nonce}
        mapId={activeMatch.mapId}
        commanderId={activeMatch.commanderId}
        side={activeMatch.side}
        opponentLabel={activeMatch.opponentLabel}
        onDone={() => setScreen('battle')}
      />
    );
  }

  // Active 2D Wide-Theater Battlefield
  if (screen === 'battle' && activeMatch) {
    return (
      <BattlefieldView
        key={activeMatch.nonce}
        token={token}
        profile={profile}
        mapId={activeMatch.mapId}
        mySide={activeMatch.side}
        commanderId={activeMatch.commanderId}
        botDifficulty={activeMatch.botDifficulty}
        mode={activeMatch.mode}
        roomCode={activeMatch.roomCode}
        settings={settings}
        initialServerState={serverStateRef.current}
        serverStateRef={serverStateRef}
        serverEventsRef={serverEventsRef}
        onSendSpawn={(defId, x, y) => sendWs({ type: 'match:spawn', defId, x, y })}
        onUsePack={(itemId) => sendWs({ type: 'match:use_pack', itemId })}
        onSoloFinish={handleSoloFinish}
        onAdonisBanned={(message) => {
          void apiLogout(token);
          sendWs({ type: 'room:leave' });
          serverStateRef.current = null;
          setWaitingRoomCode(null);
          setAdonisBanNotice(message);
          setToken(null);
          setProfile(null);
          setScreen('auth');
        }}
        onLeave={(fromMatchEnd) => {
          sendWs({ type: 'room:leave' });
          serverStateRef.current = null;
          setWaitingRoomCode(null);
          setExitReason(fromMatchEnd ? 'match_end' : 'match_exit');
          setScreen('exit_loading');
        }}
        onPlayAgain={() => {
          if (activeMatch.mode === 'bot') {
            handleStartBotMatch(
              activeMatch.mapId,
              activeMatch.commanderId,
              activeMatch.side,
              activeMatch.botDifficulty
            );
          } else {
            sendWs({ type: 'room:leave' });
            serverStateRef.current = null;
            setScreen('play');
          }
        }}
        muted={settings.muted}
        onToggleMute={toggleMute}
        previousPoints={activeMatch.previousPoints}
        screenScale={settings.screenScale}
        onChangeScreenScale={(next) => setSettings((prev) => ({ ...prev, screenScale: next }))}
        cheatTestMode={Boolean(activeMatch.cheatTestMode)}
      />
    );
  }

  const rankInfo = getRankInfo(profile.achievementPoints);
  const selectedCommander = COMMANDER_MAP[profile.selectedCommander] ?? COMMANDER_MAP.mehmet;

  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-hidden bg-[#070a08]">
    <div
      ref={appScrollRef}
      className={`relative flex h-full w-full flex-col overflow-x-hidden overflow-y-auto overscroll-contain touch-pan-y bg-[#0e120f] text-[#eef1ec] origin-center transition-transform duration-150 ${APP_SCALE_CLASSES[settings.screenScale]} ${
        appImmersive ? 'z-30' : ''
      }`}
    >
      <LandscapeGuard onImmersiveFallback={() => setAppImmersive(true)} />
      {/* Persistent Top Corner Command Bar (compact for landscape screens) */}
      <header className="sticky top-0 z-30 flex h-12 sm:h-14 shrink-0 items-center justify-between gap-2 border-b border-[#263028] bg-[#101511]/95 px-3 backdrop-blur-sm sm:px-5">
        {/* Top-Left Corner: Rank + Account + Money + Points */}
        <button
          onClick={() => {
            audio.playClick();
            setShowRankModal(true);
          }}
          className="flex shrink-0 items-center gap-2 border border-transparent py-0.5 pr-2 pl-1 text-left transition-colors hover:border-[#344136] hover:bg-[#19201a]"
          title="Rütbe ve başarı puanını görüntüle"
        >
          <RankInsignia stars={rankInfo.current.stars} size={28} />
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="font-display text-base font-bold tracking-wide text-[#f2f4ef] whitespace-nowrap">
                {rankInfo.current.name}
              </span>
              <span className="hidden sm:inline text-[11px] text-[#95a491] whitespace-nowrap">
                · {profile.username}
              </span>
            </div>
            <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums">
              <span className="text-amber-400">{profile.money} Para</span>
              <span className="text-[#697866]">·</span>
              <span className="text-[#b8c4b4]">{profile.achievementPoints} Puan</span>
            </div>
          </div>
        </button>

        {/* Top-Right Corner: (Mod Portalı for mods), Öneri/Şikayet/Destek, Ayarlar, Ses, Tam Ekran */}
        <div className="relative flex min-w-0 items-center gap-1.5 overflow-x-auto shrink-0">
          {profile.staffRole === 'mod' && (
            <button
              type="button"
              onClick={openInGamePortal}
              disabled={staffBusy}
              className="flex h-9 shrink-0 items-center gap-1.5 border border-sky-500/70 bg-sky-950/60 px-2.5 text-xs font-semibold text-sky-200 transition-colors hover:border-sky-400 hover:bg-sky-900/70 hover:text-white whitespace-nowrap disabled:opacity-60"
              title="Moderatör Portalına Git"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-sky-300" />
              <span>Mod Portalı</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              audio.playClick();
              setShowSupportModal(true);
            }}
            className="hidden sm:flex h-9 shrink-0 items-center gap-1.5 border border-[#2c362e] bg-[#161c17] px-2.5 text-xs font-medium text-[#cbd5c8] transition-colors hover:border-amber-500/60 hover:text-white whitespace-nowrap"
          >
            <LifeBuoy className="h-3.5 w-3.5 text-amber-400" />
            <span>Öneri / Destek</span>
          </button>

          <button
            type="button"
            onClick={() => {
              audio.playClick();
              setShowSettingsModal(true);
            }}
            className="flex h-9 shrink-0 items-center gap-1.5 border border-[#2c362e] bg-[#161c17] px-2.5 text-xs font-medium text-[#cbd5c8] transition-colors hover:border-amber-500/60 hover:text-white whitespace-nowrap"
            title="Ses, grafik, FPS ve hesap ayarları"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Ayarlar</span>
          </button>

          <PWAInstallButton />

          {/* Top-Right Screen Scale / Zoom Control (Max %100 Full Screen) */}
          <div className="flex h-9 shrink-0 items-center border border-[#2c362e] bg-[#161c17]">
            <button
              type="button"
              onClick={() => stepScreenScale(-1)}
              disabled={settings.screenScale <= SCREEN_SCALES[0]}
              className="flex h-full w-8 items-center justify-center text-[#cbd5c8] hover:bg-[#1e261f] hover:text-white disabled:opacity-35"
              title="Ekranı Küçült"
              aria-label="Ekranı Küçült"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                audio.playClick();
                setSettings((prev) => ({ ...prev, screenScale: 100 }));
              }}
              className="px-1.5 font-mono text-[11px] font-semibold tabular-nums text-amber-300 hover:text-white"
              title="Ekran Ölçeği (Maks %100 tam ekran)"
            >
              %{settings.screenScale}
            </button>
            <button
              type="button"
              onClick={() => stepScreenScale(1)}
              disabled={settings.screenScale >= 100}
              className="flex h-full w-8 items-center justify-center text-[#cbd5c8] hover:bg-[#1e261f] hover:text-white disabled:opacity-35"
              title="Ekranı Büyüt (Maks %100)"
              aria-label="Ekranı Büyüt"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={toggleAppFullscreen}
            className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#2c362e] bg-[#161c17] text-[#cbd5c8] hover:border-amber-500/60 hover:text-white"
            title={effectiveFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran Aç'}
            aria-label={effectiveFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran Aç'}
          >
            {effectiveFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={toggleMute}
            className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#2c362e] bg-[#161c17] text-[#cbd5c8] hover:border-amber-500/60 hover:text-white"
            aria-label={settings.muted ? 'Sesi Aç' : 'Sesi Kapat'}
          >
            {settings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Main Screen Content */}
      <main className={screen === 'menu' ? 'flex-1 min-h-0 min-w-0' : 'flex-1 min-w-0 pb-10'}>
        {screen === 'menu' && (
          <div className="relative flex h-full items-center overflow-hidden">
            {/* Full-bleed Soldier Aiming Toward Viewer */}
            <img
              src={HERO_SOLDIER_IMG}
              alt="Sancak Cephesi askeri"
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right"
            />
            {/* Clean Left-Side Gradient Scrim for Crisp Button Contrast */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0b0f0c]/95 via-[#0d120e]/76 to-[#0b0f0c]/12" />

            <div className="relative z-10 mx-auto flex h-full w-full max-w-6xl overflow-y-auto overscroll-contain touch-pan-y px-4 py-3 sm:px-7">
              <div className="my-auto flex w-60 sm:w-64 flex-col py-2">
                <p className="font-mono text-[10px] tracking-[0.22em] text-amber-400 uppercase whitespace-nowrap">
                  {selectedCommander.fullName} · {rankInfo.current.name}
                </p>
                <h1 className="font-display mt-0.5 text-3xl sm:text-4xl font-bold leading-none tracking-wide text-[#f5f7f2]">
                  Sancak Cephesi
                </h1>

                {/* Compact Exact Requested Top-to-Bottom Vertical Menu Stack */}
                <nav className="mt-3 flex flex-col gap-1.5" aria-label="Ana menü">
                  <VerticalMenuBtn
                    primary
                    icon={<Play className="h-3.5 w-3.5 fill-current" />}
                    label="Oyna"
                    meta="Bot veya 2 Kişilik Oda"
                    onClick={() => {
                      audio.unlock();
                      audio.playClick();
                      setScreen('play');
                    }}
                  />
                  <VerticalMenuBtn
                    icon={<Store className="h-3.5 w-3.5 text-amber-400" />}
                    label="Mağaza"
                    meta={profile.inventory?.length ? `${profile.inventory.length} paket envanterde` : 'Sınırlı maç paketleri'}
                    onClick={() => {
                      audio.playClick();
                      setScreen('store');
                    }}
                  />
                  <VerticalMenuBtn
                    icon={<Users className="h-3.5 w-3.5 text-amber-400" />}
                    label="Komutanlar"
                    meta={`${profile.unlockedCommanders.length}/8 açık`}
                    onClick={() => {
                      audio.playClick();
                      setArmoryFeedback(null);
                      setScreen('commanders');
                    }}
                  />
                  <VerticalMenuBtn
                    icon={<Wrench className="h-3.5 w-3.5 text-amber-400" />}
                    label="Araçlar"
                    meta={`${profile.unlockedVehicles.length}/9 açık · Tank ve Jet`}
                    onClick={() => {
                      audio.playClick();
                      setArmoryFeedback(null);
                      setScreen('vehicles');
                    }}
                  />
                  <VerticalMenuBtn
                    icon={<Shield className="h-3.5 w-3.5 text-amber-400" />}
                    label="Sınıflar"
                    meta={`${profile.unlockedSoldiers.length}/6 açık · Piyade vb.`}
                    onClick={() => {
                      audio.playClick();
                      setArmoryFeedback(null);
                      setScreen('soldiers');
                    }}
                  />
                  <VerticalMenuBtn
                    icon={<Megaphone className="h-3.5 w-3.5 text-amber-400" />}
                    label="Duyurular"
                    meta={announcementCount > 0 ? `${announcementCount} duyuru` : 'Sistem bildirileri'}
                    onClick={() => {
                      audio.playClick();
                      setScreen('announcements');
                    }}
                  />
                  {profile.staffRole === 'admin' && (
                    <VerticalMenuBtn
                      icon={<ShieldAlert className="h-3.5 w-3.5 text-amber-300" />}
                      label="Admin Portalı"
                      meta="Yönetici · Mod, Ban, Mağaza"
                      onClick={openInGamePortal}
                    />
                  )}
                </nav>

                {/* Quick Corner Actions for Mobile */}
                <div className="mt-5 flex flex-wrap gap-2 sm:hidden">
                  <button
                    onClick={() => setShowSupportModal(true)}
                    className="flex items-center gap-1.5 border border-[#344036] bg-[#131914]/90 px-3 py-2 text-xs text-[#dce5d9]"
                  >
                    <LifeBuoy className="h-3.5 w-3.5 text-amber-400" />
                    Öneri / Destek
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {screen === 'play' && (
          <PlayFlow
            profile={profile}
            openRooms={openRooms}
            waitingRoomCode={waitingRoomCode}
            roomError={roomError}
            onUnlockCommander={(id) => handleUnlock('commander', id)}
            onStartBotMatch={handleStartBotMatch}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onStartWaitingWithBot={() => sendWs({ type: 'room:start_with_bot' })}
            onCancelRoom={() => {
              sendWs({ type: 'room:leave' });
              setWaitingRoomCode(null);
            }}
            onRefreshRooms={() => sendWs({ type: 'room:list' })}
            onBack={() => setScreen('menu')}
          />
        )}

        {screen === 'store' && (
          <StoreView
            token={token}
            profile={profile}
            onProfileUpdated={(updated) => {
              setProfile(updated);
              if (firebaseUser?.emailVerified) {
                void syncProfileToFirestore(firebaseUser, updated).catch(() => {});
              }
            }}
            onBack={() => setScreen('menu')}
          />
        )}

        {screen === 'announcements' && (
          <AnnouncementsView onBack={() => setScreen('menu')} />
        )}

        {screen === 'commanders' && (
          <CommandersView
            profile={profile}
            busyId={busyId}
            feedback={armoryFeedback}
            onUnlock={handleUnlock}
            onEquip={handleEquip}
            onBack={() => setScreen('menu')}
          />
        )}

        {screen === 'vehicles' && (
          <VehiclesView
            profile={profile}
            busyId={busyId}
            feedback={armoryFeedback}
            onUnlock={handleUnlock}
            onEquip={handleEquip}
            onBack={() => setScreen('menu')}
          />
        )}

        {screen === 'soldiers' && (
          <SoldiersView
            profile={profile}
            busyId={busyId}
            feedback={armoryFeedback}
            onUnlock={handleUnlock}
            onEquip={handleEquip}
            onBack={() => setScreen('menu')}
          />
        )}
      </main>

      {/* Bottom Corner Account Quick Controls on Menu */}
      {screen === 'menu' && (
        <div className="fixed bottom-3 right-3 z-20 hidden sm:flex items-center gap-2">
          <button
            onClick={handleLogoutAccount}
            className="flex items-center gap-1.5 border border-[#2f3b31] bg-[#121713]/88 px-3 py-1.5 text-xs text-[#b8c4b4] hover:border-amber-500/60 hover:text-white whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Hesaptan Çık</span>
          </button>
          <button
            onClick={handleExitGame}
            className="flex items-center gap-1.5 border border-[#3d2929] bg-[#1b1414]/88 px-3 py-1.5 text-xs text-red-300 hover:border-red-500/60 hover:text-red-200 whitespace-nowrap"
          >
            <Power className="h-3.5 w-3.5" />
            <span>Oyundan Çık</span>
          </button>
        </div>
      )}

      {showRankModal && <RankModal profile={profile} onClose={() => setShowRankModal(false)} />}
      {showSupportModal && <SupportModal token={token} onClose={() => setShowSupportModal(false)} />}
      {showSettingsModal && (
        <SettingsModal
          token={token}
          profile={profile}
          settings={settings}
          isFullscreen={effectiveFullscreen}
          onToggleFullscreen={toggleAppFullscreen}
          onChangeSettings={setSettings}
          onProfileUpdated={(newTok, updated) => {
            if (newTok) setToken(newTok);
            setProfile(updated);
          }}
          onClose={() => setShowSettingsModal(false)}
        />
      )}
      {staffSession && (
        <StaffPortal
          initialSession={staffSession}
          onProfileRefresh={() => void refreshActiveProfile()}
          onStartAdonisTestMatch={profile.staffRole === 'admin' ? handleStartAdonisTestMatch : undefined}
          onClose={() => {
            setStaffSession(null);
            void refreshActiveProfile();
          }}
        />
      )}
      {staffError && (
        <div className="pointer-events-none fixed bottom-14 left-1/2 z-[60] -translate-x-1/2 border border-red-500/60 bg-red-950/95 px-4 py-2 text-xs text-red-200 shadow-lg whitespace-nowrap">
          {staffError}
        </div>
      )}
      {fsNotice && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] -translate-x-1/2 border border-amber-500/50 bg-[#121813]/95 px-4 py-2 text-xs text-amber-200 shadow-lg whitespace-nowrap">
          {fsNotice}
        </div>
      )}
      <OfflineIndicator />
    </div>
    </div>
  );
}

function VerticalMenuBtn({
  icon,
  label,
  meta,
  primary = false,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  meta: string;
  primary?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex w-full items-center justify-between px-3 py-1.5 text-left transition-colors ${
        primary
          ? 'bg-amber-600 text-[#111510] hover:bg-amber-500'
          : 'border border-[#2f3b31] bg-[#121713]/88 text-[#f2f4ef] hover:border-amber-500/75 hover:bg-[#1a221b]'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="shrink-0">{icon}</span>
        <div className="min-w-0 leading-tight">
          <div className="font-display text-lg font-bold leading-none tracking-wide whitespace-nowrap">
            {label}
          </div>
          <div className={`truncate text-[10px] mt-0.5 ${primary ? 'text-[#21251b]' : 'text-[#95a491]'}`}>
            {meta}
          </div>
        </div>
      </div>
      <ChevronRight
        className={`h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${
          primary ? 'text-[#111510]' : 'text-[#7d8d7a] group-hover:text-amber-400'
        }`}
      />
    </button>
  );
}

function LandscapeGuard({ onImmersiveFallback }: { onImmersiveFallback?: () => void }) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem('sancak_portrait_ok') === '1';
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  const dismiss = () => {
    try {
      window.sessionStorage.setItem('sancak_portrait_ok', '1');
    } catch {
      // ignore
    }
    setDismissed(true);
  };

  const enterLandscape = async () => {
    const ok = await enterFullscreen(document.documentElement);
    tryLockLandscape();
    if (!ok) {
      onImmersiveFallback?.();
    }
    dismiss();
  };

  return (
    <div className="landscape-guard fixed inset-0 z-[100] flex-col items-center justify-center bg-[#0b0f0c]/98 p-6 text-center">
      <RotateCw className="h-12 w-12 text-amber-400" />
      <h2 className="font-display mt-4 text-3xl font-bold tracking-wide text-white">
        Yatay Ekran Gerekli
      </h2>
      <p className="mt-2 max-w-xs text-sm text-[#a6b4a1]">
        Ana menü, maç alanı ve yönetim portalı yatay ekran için tasarlandı. Lütfen cihazını yan çevir.
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={enterLandscape}
          className="bg-amber-600 px-5 py-2.5 text-sm font-bold text-[#111510] hover:bg-amber-500"
        >
          Tam Ekran Yatay Aç
        </button>
        <button
          type="button"
          onClick={dismiss}
          className="border border-[#344036] bg-[#161c17] px-4 py-2.5 text-xs text-[#cbd5c8] hover:text-white"
        >
          Yine de Devam Et
        </button>
      </div>
    </div>
  );
}


