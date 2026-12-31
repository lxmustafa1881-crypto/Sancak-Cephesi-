import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Maximize2,
  Minimize2,
  Package,
  Radio,
  RotateCw,
  Shield,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ALL_UNITS,
  ATTACKER_HQ_MAX_HP,
  ATTACKER_HQ_RADIUS,
  ATTACKER_HQ_X,
  ATTACKER_HQ_Y,
  MAP_BY_ID,
  MATCH_LOSS_MONEY,
  MATCH_LOSS_POINTS,
  MATCH_WIN_MONEY,
  MATCH_WIN_POINTS,
  MAX_ATTACKER_POWER,
  SCREEN_SCALES,
  SOLDIER_CLASSES,
  UNIT_MAP,
  VEHICLES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getPackEntries,
  getRankInfo,
  type AdonisIncidentReason,
  type AdonisReplayFrame,
  type BotDifficulty,
  type MapId,
  type MatchState,
  type PlayerSettings,
  type ScreenScale,
  type SectorStatus,
  type Side,
  type UserProfile,
} from '../game/data.ts';
import { createMatchState, deployStorePack, spawnUnit, stepMatchState } from '../game/engine.ts';
import { audio, type ActiveVoiceSubtitle } from '../game/audio.ts';
import { apiReportAdonisIncident, assetUrl } from '../game/api.ts';
import {
  enterFullscreen,
  exitFullscreen,
  isNativeFullscreen,
  subscribeFullscreenChange,
  tryLockLandscape,
} from '../game/fullscreen.ts';
import { RankInsignia, UnitSilhouette } from './Insignia.tsx';

const VIEW_W = 1080;

interface BattlefieldViewProps {
  token?: string | null;
  profile: UserProfile;
  mapId: MapId;
  mySide: Side;
  commanderId: string;
  botDifficulty: BotDifficulty;
  mode: 'bot' | 'mp';
  roomCode?: string | null;
  settings: PlayerSettings;
  initialServerState?: MatchState | null;
  serverStateRef?: React.MutableRefObject<MatchState | null>;
  serverEventsRef?: React.MutableRefObject<Array<{ kind: string; side?: Side; name?: string; locked?: boolean }>>;
  onSendSpawn?: (defId: string, x: number, y: number) => void;
  onUsePack?: (itemId: string) => void;
  onSoloFinish?: (matchId: string, won: boolean) => Promise<void>;
  onAdonisBanned?: (message: string) => void;
  onLeave: (fromMatchEnd?: boolean) => void;
  onPlayAgain: () => void;
  muted: boolean;
  onToggleMute: () => void;
  previousPoints: number;
  screenScale: ScreenScale;
  onChangeScreenScale: (next: ScreenScale) => void;
  cheatTestMode?: boolean;
}

const BATTLE_SCALE_CLASSES: Record<ScreenScale, string> = {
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

export function BattlefieldView({
  token,
  profile,
  mapId,
  mySide,
  commanderId,
  botDifficulty,
  mode,
  roomCode,
  settings,
  initialServerState,
  serverStateRef,
  serverEventsRef,
  onSendSpawn,
  onUsePack,
  onSoloFinish,
  onAdonisBanned,
  onLeave,
  onPlayAgain,
  muted,
  onToggleMute,
  previousPoints,
  screenScale,
  onChangeScreenScale,
  cheatTestMode = false,
}: BattlefieldViewProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const localMatchRef = useRef<MatchState | null>(null);
  const reportedFinishRef = useRef(false);
  const cameraXRef = useRef<number>(0);
  const cameraTargetXRef = useRef<number>(0);
  const manualCamTimerRef = useRef<number>(0);
  const lastActiveSectorRef = useRef<number>(-1);
  const dragRef = useRef<{ active: boolean; startClientX: number; startCamX: number; moved: boolean }>({
    active: false,
    startClientX: 0,
    startCamX: 0,
    moved: false,
  });

  const [selectedUnitId, setSelectedUnitId] = useState<string>('piyade');
  const [toast, setToast] = useState<string | null>(null);
  const [voiceSub, setVoiceSub] = useState<ActiveVoiceSubtitle | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(() => isNativeFullscreen());
  const [immersiveMode, setImmersiveMode] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [dismissPortraitGuard, setDismissPortraitGuard] = useState(() => {
    try {
      return window.sessionStorage.getItem('sancak_portrait_ok') === '1';
    } catch {
      return false;
    }
  });
  const moraleTimerRef = useRef<number>(18);
  const moraleToggleRef = useRef<boolean>(false);

  // Adonis Security System rolling replay buffer & burst trackers
  const adonisFramesRef = useRef<AdonisReplayFrame[]>([]);
  const adonisFrameTimerRef = useRef<number>(0);
  const adonisSpawnsRef = useRef<Array<{ t: number; defId: string }>>([]);
  const adonisKillsRef = useRef<Array<{ t: number; count: number }>>([]);
  const adonisLastEnemyCountRef = useRef<number>(0);
  const adonisLastFriendlyIdsRef = useRef<Set<string>>(new Set());
  const adonisLastTotalKillsRef = useRef<number>(0);
  const adonisFlaggedRef = useRef<boolean>(false);
  const adonisPackWindowUntilRef = useRef<number>(0);
  const adonisLastReportMsRef = useRef<number>(0);
  const [cheatTestLog, setCheatTestLog] = useState<string | null>(
    cheatTestMode ? 'Hazır: Aşağıdaki hile butonlarından birine basıp Adonis tepkisini test et.' : null
  );
  const tokenRef = useRef<string | null>(token ?? null);
  tokenRef.current = token ?? null;
  const onAdonisBannedRef = useRef(onAdonisBanned);
  onAdonisBannedRef.current = onAdonisBanned;

  const captureReplaySnapshot = (state: MatchState, events?: string[]): AdonisReplayFrame => ({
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
  });

  const triggerAdonisDetection = (
    state: MatchState,
    reasonCode: AdonisIncidentReason,
    reasonText: string,
    details: string
  ) => {
    const nowMs = Date.now();
    if (!cheatTestMode && adonisFlaggedRef.current) return;
    if (cheatTestMode && nowMs - adonisLastReportMsRef.current < 1200) return;
    adonisFlaggedRef.current = true;
    adonisLastReportMsRef.current = nowMs;
    const replay = [...adonisFramesRef.current, captureReplaySnapshot(state, [`Adonis: ${reasonText}`])].slice(-90);
    const activeToken = tokenRef.current;
    if (!activeToken) return;
    void apiReportAdonisIncident(activeToken, {
      matchId: state.id,
      mapId: state.mapId,
      mode,
      side: mySide,
      reasonCode,
      reasonText,
      details,
      replay,
    })
      .then((res) => {
        if (cheatTestMode) {
          setCheatTestLog(res.message);
        }
        if (res.autoBanned) {
          onAdonisBannedRef.current?.(res.message);
        } else {
          showToast(res.message);
        }
      })
      .catch(() => {});
  };

  const handleCheatMassSpawn = () => {
    const st = localMatchRef.current;
    if (!st || st.status !== 'active') return;
    const sec = st.sectors[Math.min(st.activeSectorIndex, st.sectors.length - 1)];
    const spawnX = mySide === 'saldiran' ? Math.max(ATTACKER_HQ_X + 120, sec.x - 160) : Math.min(WORLD_WIDTH - 120, sec.x + 140);
    const squad = ['piyade', 'komando', 'zirhli_piyade', 'akinci', 'antitank', 'antiucak', 'altay', 'fvs'];
    let spawned = 0;
    squad.forEach((defId, idx) => {
      const y = 160 + (idx % 4) * 95;
      const res = spawnUnit(st, mySide, defId, spawnX + (idx % 2) * 28, y, true);
      if (res.ok) spawned++;
    });
    audio.playClick();
    adonisFramesRef.current.push(captureReplaySnapshot(st, [`Hile Testi: ${spawned} birim aynı anda basıldı`]));
    triggerAdonisDetection(
      st,
      'mass_spawn',
      'Hile Testi: Aynı anda tüm karakterleri basma',
      `Admin test maçında tek tıkla ${spawned} birim sahaya sürüldü.`
    );
  };

  const handleCheatKillAll = () => {
    const st = localMatchRef.current;
    if (!st || st.status !== 'active') return;
    let killed = 0;
    for (const u of st.units) {
      if (u.side !== mySide && u.hp > 0) {
        u.hp = 0;
        killed++;
      }
    }
    if (killed === 0) {
      // Spawn temporary enemy wave so kill-all test still works even on empty field
      for (let i = 0; i < 6; i++) {
        const enemySide: Side = mySide === 'saldiran' ? 'savunan' : 'saldiran';
        spawnUnit(st, enemySide, i === 5 ? 'altay' : 'piyade', st.sectors[st.activeSectorIndex].x, 180 + i * 50, true);
      }
      for (const u of st.units) {
        if (u.side !== mySide && u.hp > 0) {
          u.hp = 0;
          killed++;
        }
      }
    }
    st[mySide].kills += killed;
    audio.playExplosion(1.3);
    adonisFramesRef.current.push(captureReplaySnapshot(st, [`Hile Testi: ${killed} düşman anında öldürüldü`]));
    triggerAdonisDetection(
      st,
      'mass_kill',
      'Hile Testi: Tüm düşmanları anında öldürme',
      `Admin test maçında tek anda ${killed} düşman birim imha edildi.`
    );
  };

  const handleCheatBypassCooldownMoney = () => {
    const st = localMatchRef.current;
    if (!st || st.status !== 'active') return;
    st[mySide].money += 5000;
    st[mySide].deployCooldowns = {};
    audio.playCapture(true);
    adonisFramesRef.current.push(captureReplaySnapshot(st, ['Hile Testi: +5000 Para ve bekleme süresi sıfırlama']));
    triggerAdonisDetection(
      st,
      'cooldown_bypass',
      'Hile Testi: Para ve bekleme süresi hilesi',
      'Admin test maçında +5000 para eklendi ve tüm bekleme süreleri sıfırlandı.'
    );
  };

  const [hud, setHud] = useState<{
    attackerPower: number;
    attackerHqHp: number;
    hqProtected: boolean;
    hqOccupied: boolean;
    hqOccupationTimer: number;
    activeSectorIndex: number;
    battlePhase: 'combat' | 'regroup';
    regroupTimer: number;
    myMoney: number;
    timeRemaining: number;
    sectors: Array<{
      id: string;
      index: number;
      name: string;
      owner: Side;
      status: SectorStatus;
      progress: number;
      holdTimer: number;
    }>;
    kills: number;
    vehiclesDestroyed: number;
    enemyName: string;
    finished: boolean;
    winner: Side | null;
    finishReason: string | null;
    unitCountEnemy: number;
    usedPacks: Record<string, number>;
    deployCooldowns: Record<string, number>;
    cameraRatio: number;
  }>({
    attackerPower: MAX_ATTACKER_POWER,
    attackerHqHp: ATTACKER_HQ_MAX_HP,
    hqProtected: false,
    hqOccupied: false,
    hqOccupationTimer: 30,
    activeSectorIndex: 0,
    battlePhase: 'combat',
    regroupTimer: 0,
    myMoney: 500,
    timeRemaining: 600,
    sectors: [],
    kills: 0,
    vehiclesDestroyed: 0,
    enemyName: mode === 'bot' ? 'Bot' : 'Rakip',
    finished: false,
    winner: null,
    finishReason: null,
    unitCountEnemy: 0,
    usedPacks: {},
    deployCooldowns: {},
    cameraRatio: 0,
  });

  const toDisplayX = (wx: number) => (mySide === 'savunan' ? WORLD_WIDTH - wx : wx);
  const toDisplayY = (wy: number) => (mySide === 'savunan' ? WORLD_HEIGHT - wy : wy);
  const toWorldX = (dx: number) => (mySide === 'savunan' ? WORLD_WIDTH - dx : dx);
  const toWorldY = (dy: number) => (mySide === 'savunan' ? WORLD_HEIGHT - dy : dy);
  const toDisplayAngle = (angle: number) => (mySide === 'savunan' ? angle + Math.PI : angle);
  const clampCam = (x: number) => Math.max(0, Math.min(WORLD_WIDTH - VIEW_W, x));

  const focusWorldX = (wx: number, holdManualSeconds = 0) => {
    const dx = toDisplayX(wx);
    cameraTargetXRef.current = clampCam(dx - VIEW_W * 0.5);
    if (holdManualSeconds > 0) {
      manualCamTimerRef.current = holdManualSeconds;
    }
  };

  useEffect(() => {
    setIsFullscreen(isNativeFullscreen());
    return subscribeFullscreenChange((active) => {
      setIsFullscreen(active);
      if (active) setImmersiveMode(false);
    });
  }, []);

  useEffect(() => {
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, []);

  // Battle scene audio + Turkish commander text radio subscription
  useEffect(() => {
    audio.setScene('battle');
    const unsub = audio.subscribeVoiceSubtitle(setVoiceSub);

    let introTimer: number | null = null;
    if (mySide === 'savunan') {
      introTimer = window.setTimeout(() => {
        audio.queueVoice('sav_hq_defense', undefined, { priority: 'high', cooldownMs: 25000 });
      }, 1800);
    }

    return () => {
      if (introTimer !== null) window.clearTimeout(introTimer);
      unsub();
      audio.clearVoiceQueue();
    };
  }, [mapId, mySide]);

  const effectiveFullscreen = isFullscreen || immersiveMode;

  const dismissPortrait = () => {
    try {
      window.sessionStorage.setItem('sancak_portrait_ok', '1');
    } catch {
      // ignore
    }
    setDismissPortraitGuard(true);
  };

  const toggleFullscreen = async () => {
    if (isNativeFullscreen() || immersiveMode) {
      await exitFullscreen();
      setImmersiveMode(false);
      return;
    }
    const entered = await enterFullscreen(document.documentElement);
    if (!entered) {
      tryLockLandscape();
      setImmersiveMode(true);
      showToast('Geniş tam alan görünümü açıldı.');
    } else {
      setImmersiveMode(false);
    }
  };

  const toastTimerRef = useRef<number | null>(null);
  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  };

  const initProfileRef = useRef(profile);
  initProfileRef.current = profile;
  const initServerStateRef = useRef(initialServerState);
  initServerStateRef.current = initialServerState;
  const matchInitializedRef = useRef(false);

  useEffect(() => {
    if (matchInitializedRef.current) return;
    matchInitializedRef.current = true;
    reportedFinishRef.current = false;
    lastActiveSectorRef.current = -1;

    const p = initProfileRef.current;
    const srvInit = initServerStateRef.current;

    if (mode === 'bot') {
      const unlockedRoster = [...p.unlockedSoldiers, ...p.unlockedVehicles];
      const matchId = `solo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const diffLabel =
        botDifficulty === 'kolay' ? 'Kolay' : botDifficulty === 'orta' ? 'Orta' : 'Zor';
      const created = createMatchState({
        id: matchId,
        mapId,
        botDifficulty,
        saldiranName: mySide === 'saldiran' ? p.username : `Saldırı Botu (${diffLabel})`,
        savunanName: mySide === 'savunan' ? p.username : `Savunma Botu (${diffLabel})`,
        saldiranCommanderId: mySide === 'saldiran' ? commanderId : botDifficulty === 'zor' ? 'metin' : 'mehmet',
        savunanCommanderId: mySide === 'savunan' ? commanderId : botDifficulty === 'zor' ? 'metin' : 'mehmet',
        saldiranIsBot: mySide !== 'saldiran',
        savunanIsBot: mySide !== 'savunan',
        unlockedSaldiran: mySide === 'saldiran' ? unlockedRoster : ALL_UNITS.map((u) => u.id),
        unlockedSavunan: mySide === 'savunan' ? unlockedRoster : ALL_UNITS.map((u) => u.id),
      });
      localMatchRef.current = created;
      const firstSec = created.sectors[0];
      const initCam = clampCam(toDisplayX(firstSec.x) - VIEW_W * 0.5);
      cameraXRef.current = initCam;
      cameraTargetXRef.current = initCam;
    } else if (srvInit && serverStateRef) {
      serverStateRef.current = srvInit;
      const firstSec = srvInit.sectors[srvInit.activeSectorIndex] ?? srvInit.sectors[0];
      const initCam = clampCam(toDisplayX(firstSec.x) - VIEW_W * 0.5);
      cameraXRef.current = initCam;
      cameraTargetXRef.current = initCam;
    }
  }, [mode, mapId, mySide, commanderId, botDifficulty, serverStateRef]);

  const dockSoldiers = SOLDIER_CLASSES.filter((u) => profile.unlockedSoldiers.includes(u.id));
  const dockVehicles = VEHICLES.filter((u) => profile.unlockedVehicles.includes(u.id));
  const dockUnits = [...dockSoldiers, ...dockVehicles];
  const inventory = profile.inventory || [];

  const handleDeployAt = (defId: string, displayX?: number, displayY?: number) => {
    const def = UNIT_MAP[defId];
    if (!def) return;
    const state = mode === 'mp' ? serverStateRef?.current : localMatchRef.current;
    if (!state || state.status !== 'active') return;
    const cdLeft = state[mySide].deployCooldowns?.[defId] ?? 0;
    if (cdLeft > 0.01) {
      showToast(`${def.shortName} tekrar hazır değil (${cdLeft >= 10 ? Math.ceil(cdLeft) : cdLeft.toFixed(1)} sn).`);
      return;
    }
    if (state[mySide].money < def.deployCost) {
      showToast(`Yetersiz para! Gerekli: ${def.deployCost}`);
      return;
    }

    const wx = typeof displayX === 'number' ? toWorldX(displayX) : undefined;
    const wy = typeof displayY === 'number' ? toWorldY(displayY) : undefined;

    if (mode === 'mp') {
      onSendSpawn?.(defId, wx ?? (mySide === 'saldiran' ? 210 : WORLD_WIDTH - 210), wy ?? WORLD_HEIGHT / 2);
      audio.playClick();
    } else if (localMatchRef.current) {
      const nowMs = Date.now();
      const res = spawnUnit(localMatchRef.current, mySide, defId, wx, wy, false);
      if (res.ok) {
        audio.playClick();
        adonisSpawnsRef.current.push({ t: nowMs, defId });
        while (adonisSpawnsRef.current.length > 0 && nowMs - adonisSpawnsRef.current[0].t > 1200) {
          adonisSpawnsRef.current.shift();
        }
        const sameCount = adonisSpawnsRef.current.filter((s) => s.defId === defId && nowMs - s.t <= 700).length;
        if (adonisSpawnsRef.current.length >= 6 || sameCount >= 3) {
          triggerAdonisDetection(
            localMatchRef.current,
            adonisSpawnsRef.current.length >= 6 ? 'mass_spawn' : 'cooldown_bypass',
            adonisSpawnsRef.current.length >= 6 ? 'Aynı anda tüm karakterleri basma' : 'Bekleme süresi aşımı',
            `Kısa sürede ${adonisSpawnsRef.current.length} birlik / ${sameCount}x ${defId} konuşlandırıldı.`
          );
        }
      } else if (res.reason) showToast(res.reason);
    }
  };

  const dockUnitsRef = useRef(dockUnits);
  dockUnitsRef.current = dockUnits;
  const selectedUnitIdRef = useRef(selectedUnitId);
  selectedUnitIdRef.current = selectedUnitId;
  const handleDeployRef = useRef(handleDeployAt);
  handleDeployRef.current = handleDeployAt;
  const toggleFullscreenRef = useRef(toggleFullscreen);
  toggleFullscreenRef.current = toggleFullscreen;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const units = dockUnitsRef.current;
      const idx = Number(e.key) - 1;
      if (/^[1-9]$/.test(e.key) && idx >= 0 && idx < units.length) {
        e.preventDefault();
        const chosen = units[idx];
        if (selectedUnitIdRef.current === chosen.id) {
          handleDeployRef.current(chosen.id);
        } else {
          setSelectedUnitId(chosen.id);
          audio.playClick();
        }
        return;
      }
      if (e.key === ' ' || e.key === 'Enter') {
        if (tag !== 'BUTTON') {
          e.preventDefault();
          handleDeployRef.current(selectedUnitIdRef.current);
        }
        return;
      }
      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFullscreenRef.current();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        cameraTargetXRef.current = clampCam(cameraTargetXRef.current - 200);
        manualCamTimerRef.current = 6;
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        cameraTargetXRef.current = clampCam(cameraTargetXRef.current + 200);
        manualCamTimerRef.current = 6;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleUsePackClick = (itemId: string) => {
    const invItem = inventory.find((i) => i.itemId === itemId);
    if (!invItem) return;
    const state = mode === 'mp' ? serverStateRef?.current : localMatchRef.current;
    if (!state || state.status !== 'active') return;
    if (state[mySide].usedPacks?.[itemId]) {
      showToast('Bu paket bu maçta zaten kullanıldı.');
      return;
    }

    if (mode === 'mp') {
      adonisPackWindowUntilRef.current = Date.now() + 2500;
      onUsePack?.(itemId);
      audio.playCapture(true);
      showToast(`${invItem.name} cepheye sevk ediliyor!`);
    } else if (localMatchRef.current) {
      const entries = getPackEntries(invItem);
      adonisPackWindowUntilRef.current = Date.now() + 2500;
      const res = deployStorePack(localMatchRef.current, mySide, invItem.itemId, entries);
      if (res.ok) {
        audio.playCapture(true);
        const total = entries.reduce((sum, e) => sum + e.quantity, 0);
        showToast(`${invItem.name} (${total} birlik) cepheye indirildi!`);
      } else if (res.reason) {
        showToast(res.reason);
      }
    }
  };

  useEffect(() => {
    let rafId = 0;
    let lastSimTime = performance.now();
    let lastRenderTime = performance.now();
    let hudTimer = 0;

    const frame = (now: number) => {
      const minFrameMs = 1000 / (settings.targetFps || 60);
      if (now - lastRenderTime < minFrameMs - 1.5) {
        rafId = window.requestAnimationFrame(frame);
        return;
      }
      const renderDt = Math.min(0.05, (now - lastRenderTime) / 1000);
      lastRenderTime = now;

      const simDt = Math.min(0.05, (now - lastSimTime) / 1000);
      lastSimTime = now;

      let state: MatchState | null = null;
      if (mode === 'bot') {
        state = localMatchRef.current;
        if (state && state.status === 'active') {
          stepMatchState(state, simDt, {
            onShot: (kind) => {
              if (Math.random() < (kind === 'bullet' || kind === 'infantry' ? 0.55 : 1)) audio.playShot(kind);
            },
            onExplosion: (size) => audio.playExplosion(size),
            onCapture: (sectorName, owner, locked) => {
              audio.playCapture(owner === mySide);
              if (locked) {
                showToast(`${sectorName} kalıcı olarak Saldıran'a geçti!`);
                if (owner === 'saldiran') {
                  audio.queueVoice(
                    mySide === 'saldiran' ? 'sal_sector_captured' : 'sav_sector_lost',
                    sectorName,
                    { priority: 'high', cooldownMs: 8000 }
                  );
                }
              } else {
                showToast(
                  owner === 'saldiran'
                    ? `${sectorName} alındı — 15 sn koru!`
                    : `${sectorName} savunma tarafından geri alındı!`
                );
              }
            },
            onHqAlert: (msg) => {
              audio.playCapture(false);
              showToast(msg);
            },
            onHqUnderAttack: () => {
              audio.queueVoice(
                mySide === 'saldiran' ? 'sal_hq_attack' : 'sav_hq_defense',
                undefined,
                { priority: 'high', cooldownMs: 24000 }
              );
            },
            onSectorEntered: (sectorName, isFinal) => {
              if (mySide === 'saldiran') {
                audio.queueVoice('sal_entering_sector', sectorName, { priority: 'high', cooldownMs: 14000 });
              } else {
                audio.queueVoice('sav_enemy_entered', sectorName, { priority: 'high', cooldownMs: 14000 });
                if (isFinal) {
                  audio.queueVoice('sav_hq_defense', undefined, { priority: 'high', cooldownMs: 30000 });
                }
              }
            },
            onPhaseChange: (phase, sectorName) => {
              if (phase === 'regroup') {
                showToast(`Sektör düştü! Yeniden konuşlanma: ${sectorName} hazırlanıyor.`);
              } else {
                showToast(`${sectorName} için taarruz başladı!`);
              }
            },
          });
        }
      } else {
        state = serverStateRef?.current ?? null;
        if (serverEventsRef && serverEventsRef.current.length > 0) {
          const batch = serverEventsRef.current.splice(0, serverEventsRef.current.length);
          for (const ev of batch) {
            if (ev.kind === 'capture') {
              audio.playCapture(ev.side === mySide);
              if (ev.locked && ev.side === 'saldiran') {
                audio.queueVoice(
                  mySide === 'saldiran' ? 'sal_sector_captured' : 'sav_sector_lost',
                  ev.name || 'Sektör',
                  { priority: 'high', cooldownMs: 8000 }
                );
              }
              showToast(
                ev.locked
                  ? `${ev.name || 'Sektör'} kalıcı olarak kilitlendi!`
                  : ev.side === 'saldiran'
                    ? `${ev.name || 'Sektör'} alındı — 15 sn koru!`
                    : `${ev.name || 'Sektör'} geri alındı!`
              );
            } else if (ev.kind === 'hq_alert' && ev.name) {
              audio.playCapture(false);
              showToast(ev.name);
            } else if (ev.kind === 'hq_under_attack') {
              audio.queueVoice(
                mySide === 'saldiran' ? 'sal_hq_attack' : 'sav_hq_defense',
                undefined,
                { priority: 'high', cooldownMs: 24000 }
              );
            } else if (ev.kind === 'sector_entered') {
              const secName = ev.name || 'Sektör';
              if (mySide === 'saldiran') {
                audio.queueVoice('sal_entering_sector', secName, { priority: 'high', cooldownMs: 14000 });
              } else {
                audio.queueVoice('sav_enemy_entered', secName, { priority: 'high', cooldownMs: 14000 });
                if (ev.locked) {
                  audio.queueVoice('sav_hq_defense', undefined, { priority: 'high', cooldownMs: 30000 });
                }
              }
            } else if (ev.kind === 'phase:regroup') {
              showToast(`Sektör düştü! Yeniden konuşlanma: ${ev.name || 'Yeni sektör'}`);
            } else if (ev.kind === 'phase:combat') {
              showToast(`${ev.name || 'Yeni sektör'} için taarruz başladı!`);
            } else if (ev.kind === 'explosion') {
              audio.playExplosion(0.85);
            } else if (ev.kind.startsWith('shot:')) {
              const sk = ev.kind.slice(5);
              if (sk !== 'infantry' && sk !== 'bullet' || Math.random() < 0.55) {
                audio.playShot(sk);
              }
            }
          }
        }
      }

      if (state) {
        // Periodic morale commander voice callouts for BOTH sides during active combat
        if (state.status === 'active' && state.battlePhase === 'combat') {
          moraleTimerRef.current -= simDt;
          if (moraleTimerRef.current <= 0) {
            moraleTimerRef.current = 28 + Math.random() * 14;
            const hasFriendlyTank = state.units.some(
              (u) => u.side === mySide && UNIT_MAP[u.defId]?.category === 'ground_vehicle'
            );
            const useTankLine = hasFriendlyTank && (moraleToggleRef.current || Math.random() < 0.55);
            moraleToggleRef.current = !moraleToggleRef.current;
            audio.queueVoice(useTankLine ? 'morale_tanks' : 'morale_push', undefined, {
              priority: 'normal',
              cooldownMs: 26000,
            });
          }
        }

        if (mode === 'bot' && state.status === 'active') {
          const nowMs = Date.now();
          // Rolling replay snapshot every 1.2s
          adonisFrameTimerRef.current += simDt;
          if (adonisFrameTimerRef.current >= 1.2) {
            adonisFrameTimerRef.current = 0;
            adonisFramesRef.current.push(captureReplaySnapshot(state));
            if (adonisFramesRef.current.length > 90) {
              adonisFramesRef.current = adonisFramesRef.current.slice(-90);
            }
          }

          // Detect tampered mass-spawn (friendly units added suddenly outside store pack window)
          const friendlyIds = new Set<string>();
          let enemyCount = 0;
          for (const u of state.units) {
            if (u.side === mySide) friendlyIds.add(u.id);
            else enemyCount++;
          }
          if (adonisLastFriendlyIdsRef.current.size > 0 && nowMs > adonisPackWindowUntilRef.current) {
            let added = 0;
            for (const fid of friendlyIds) {
              if (!adonisLastFriendlyIdsRef.current.has(fid)) added++;
            }
            if (added >= 6) {
              triggerAdonisDetection(
                state,
                'mass_spawn',
                'Aynı anda toplu karakter basma',
                `Tek karede ${added} yeni dost birim tespit edildi.`
              );
            }
          }
          adonisLastFriendlyIdsRef.current = friendlyIds;

          // Detect mass-kill cheat (impossible burst of enemy deaths / kills)
          const totalKills = state[mySide].kills + state[mySide].vehiclesDestroyed;
          const killDelta = totalKills - adonisLastTotalKillsRef.current;
          const enemyDrop = adonisLastEnemyCountRef.current - enemyCount;
          if (killDelta > 0 || (adonisLastEnemyCountRef.current >= 5 && enemyDrop >= 5)) {
            const burst = Math.max(killDelta, enemyDrop >= 5 ? enemyDrop : 0);
            if (burst > 0) {
              adonisKillsRef.current.push({ t: nowMs, count: burst });
            }
          }
          adonisLastTotalKillsRef.current = totalKills;
          adonisLastEnemyCountRef.current = enemyCount;
          while (adonisKillsRef.current.length > 0 && nowMs - adonisKillsRef.current[0].t > 1200) {
            adonisKillsRef.current.shift();
          }
          const killsInHalfSec = adonisKillsRef.current
            .filter((k) => nowMs - k.t <= 450)
            .reduce((sum, k) => sum + k.count, 0);
          const killsInWindow = adonisKillsRef.current.reduce((sum, k) => sum + k.count, 0);
          if (killsInHalfSec >= 6 || killsInWindow >= 10) {
            triggerAdonisDetection(
              state,
              'mass_kill',
              'Aynı anda tüm düşmanları öldürme hilesi',
              `Kısa sürede ${Math.max(killsInHalfSec, killsInWindow)} düşman birim imha edildi.`
            );
          }
        }

        if (mode === 'bot' && state.status === 'finished' && !reportedFinishRef.current) {
          reportedFinishRef.current = true;
          onSoloFinish?.(state.id, state.winner === mySide).catch(() => {});
        }

        // Smooth camera tracking around active frontline sector (or fallen/next midpoint during regroup)
        manualCamTimerRef.current = Math.max(0, manualCamTimerRef.current - renderDt);
        const activeSec = state.sectors[Math.min(state.activeSectorIndex, state.sectors.length - 1)];
        if (lastActiveSectorRef.current !== state.activeSectorIndex) {
          lastActiveSectorRef.current = state.activeSectorIndex;
          if (state.battlePhase === 'regroup' && state.lastCapturedSectorIndex >= 0) {
            const fallen = state.sectors[state.lastCapturedSectorIndex];
            focusWorldX((fallen.x + activeSec.x) * 0.5);
          } else {
            focusWorldX(activeSec.x);
          }
        } else if (manualCamTimerRef.current <= 0 && !dragRef.current.active) {
          const desiredWorldX =
            state.battlePhase === 'regroup' && state.lastCapturedSectorIndex >= 0
              ? (state.sectors[state.lastCapturedSectorIndex].x + activeSec.x) * 0.5
              : activeSec.x;
          cameraTargetXRef.current = clampCam(toDisplayX(desiredWorldX) - VIEW_W * 0.5);
        }

        cameraXRef.current += (cameraTargetXRef.current - cameraXRef.current) * Math.min(1, renderDt * 5.2);

        const canvas = canvasRef.current;
        if (canvas) {
          const rect = canvas.getBoundingClientRect();
          const maxDpr =
            settings.graphicsQuality === 'dusuk' ? 1 : settings.graphicsQuality === 'orta' ? 1.5 : 2;
          const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
          const cw = Math.max(320, Math.round(rect.width * dpr));
          const ch = Math.max(180, Math.round(rect.height * dpr));
          if (canvas.width !== cw || canvas.height !== ch) {
            canvas.width = cw;
            canvas.height = ch;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            renderBattlefield(
              ctx,
              state,
              mySide,
              mapId,
              cw,
              ch,
              cameraXRef.current,
              settings.graphicsQuality,
              toDisplayX,
              toDisplayY,
              toDisplayAngle
            );
          }
        }

        hudTimer += renderDt;
        if (hudTimer >= 0.1 || state.status === 'finished') {
          hudTimer = 0;
          const enemySide: Side = mySide === 'saldiran' ? 'savunan' : 'saldiran';
          setHud({
            attackerPower: Math.round(state.attackerPower),
            attackerHqHp: Math.round(state.attackerHqHp),
            hqProtected: state.hqProtected,
            hqOccupied: state.hqOccupied,
            hqOccupationTimer: Math.ceil(state.hqOccupationTimer),
            activeSectorIndex: state.activeSectorIndex,
            battlePhase: state.battlePhase,
            regroupTimer: Math.ceil(state.regroupTimer),
            myMoney: Math.floor(state[mySide].money),
            timeRemaining: Math.ceil(state.timeRemaining),
            sectors: state.sectors.map((s) => ({
              id: s.id,
              index: s.index,
              name: s.name,
              owner: s.owner,
              status: s.status,
              progress: s.captureProgress,
              holdTimer: Math.ceil(s.holdTimer),
            })),
            kills: state[mySide].kills,
            vehiclesDestroyed: state[mySide].vehiclesDestroyed,
            enemyName: state[enemySide].playerName,
            finished: state.status === 'finished',
            winner: state.winner,
            finishReason: state.finishReason,
            unitCountEnemy: state.units.filter((u) => u.side !== mySide).length,
            usedPacks: { ...(state[mySide].usedPacks || {}) },
            deployCooldowns: { ...(state[mySide].deployCooldowns || {}) },
            cameraRatio: cameraXRef.current / Math.max(1, WORLD_WIDTH - VIEW_W),
          });
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [mode, mapId, mySide, settings.targetFps, settings.graphicsQuality, serverStateRef, serverEventsRef, onSoloFinish]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragRef.current = {
      active: true,
      startClientX: e.clientX,
      startCamX: cameraTargetXRef.current,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || !e.isPrimary) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const dxPx = e.clientX - dragRef.current.startClientX;
    if (Math.abs(dxPx) > 14) {
      dragRef.current.moved = true;
      const worldDelta = (dxPx / rect.width) * VIEW_W;
      cameraTargetXRef.current = clampCam(dragRef.current.startCamX - worldDelta);
      manualCamTimerRef.current = 6;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.isPrimary) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (wasMoved || hud.finished) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = cameraXRef.current + ((e.clientX - rect.left) / rect.width) * VIEW_W;
    const dy = ((e.clientY - rect.top) / rect.height) * WORLD_HEIGHT;
    handleDeployAt(selectedUnitId, dx, dy);
  };

  const mins = Math.floor(hud.timeRemaining / 60);
  const secs = String(hud.timeRemaining % 60).padStart(2, '0');
  const mapDef = MAP_BY_ID[mapId];
  const won = hud.winner === mySide;
  const earnedPoints = won ? MATCH_WIN_POINTS : MATCH_LOSS_POINTS;
  const earnedMoney = won ? MATCH_WIN_MONEY : MATCH_LOSS_MONEY;
  const totalPointsAfter = Math.max(profile.achievementPoints, previousPoints + earnedPoints);
  const oldRank = getRankInfo(previousPoints).current;
  const newRank = getRankInfo(totalPointsAfter).current;
  const rankedUp = hud.finished && newRank.minPoints > oldRank.minPoints;
  const selectedUnitDef = UNIT_MAP[selectedUnitId] ?? dockUnits[0];

  const stepScale = (dir: -1 | 1) => {
    audio.playClick();
    const idx = SCREEN_SCALES.indexOf(screenScale);
    const nextIdx = Math.max(0, Math.min(SCREEN_SCALES.length - 1, idx + dir));
    onChangeScreenScale(SCREEN_SCALES[nextIdx]);
  };

  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-hidden bg-[#070a08] select-none">
    <div
      ref={rootRef}
      className={`relative flex h-full w-full flex-col overflow-hidden bg-[#0c100d] text-[#eef1ec] origin-center transition-transform duration-150 ${BATTLE_SCALE_CLASSES[screenScale]}`}
    >
      {/* Portrait Orientation Prompt for Mobile Devices */}
      {!dismissPortraitGuard && (
        <div className="landscape-guard fixed inset-0 z-50 flex-col items-center justify-center bg-[#0c100d]/96 p-6 text-center">
          <RotateCw className="h-12 w-12 text-amber-400" />
          <h2 className="font-display mt-4 text-3xl font-bold text-white">Yatay Ekran Gerekli</h2>
          <p className="mt-2 max-w-xs text-sm text-[#a6b4a1]">
            Geniş savaş alanını tam ekran ve rahat yönetmek için lütfen cihazını yatay çevir.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={async () => {
                await toggleFullscreen();
                dismissPortrait();
              }}
              className="bg-amber-600 px-5 py-2.5 text-sm font-semibold text-[#111510] hover:bg-amber-500"
            >
              Tam Ekran Aç
            </button>
            <button
              type="button"
              onClick={dismissPortrait}
              className="border border-[#344036] bg-[#161c17] px-4 py-2.5 text-xs text-[#cbd5c8] hover:text-white"
            >
              Yine de Devam Et
            </button>
          </div>
        </div>
      )}

      {/* Compact Full-Width Top Tactical Bar (collapses cleanly in immersive mode) */}
      {!immersiveMode && (
      <header className="relative z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-[#283229] bg-[#101511] px-2.5 sm:px-4">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setShowExitConfirm(true)}
            className="flex h-8 shrink-0 items-center gap-1 border border-[#2f3b31] px-2 text-xs font-medium text-[#cbd5c8] hover:border-amber-500/60 hover:text-white whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Çık</span>
          </button>
          <div className="hidden lg:flex items-center gap-1.5 min-w-0">
            {mySide === 'saldiran' ? (
              <Crosshair className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            ) : (
              <Shield className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            )}
            <span className="font-display text-base font-bold tracking-wide whitespace-nowrap">
              {mapDef.name}
            </span>
            {roomCode && <span className="font-mono text-[10px] text-amber-300">· {roomCode}</span>}
          </div>
        </div>

        {/* Center Metrics: Power + HQ HP + Interactive 5-Sector Camera Strip + Clock */}
        <div className="flex items-center gap-2 sm:gap-3.5">
          <div className="flex flex-col items-center">
            <div className="font-mono text-[10px] tabular-nums text-amber-400 whitespace-nowrap">
              Güç {hud.attackerPower}/{MAX_ATTACKER_POWER}
            </div>
            <div className="mt-0.5 h-1.5 w-14 overflow-hidden bg-[#242e25] sm:w-20">
              <div
                className="h-full bg-amber-500 transition-all duration-150"
                style={{ width: `${(hud.attackerPower / MAX_ATTACKER_POWER) * 100}%` }}
              />
            </div>
          </div>

          <div className="flex flex-col items-center">
            <div className="font-mono text-[10px] tabular-nums whitespace-nowrap text-[#d6dfd3]">
              {hud.hqProtected ? (
                <span className="text-emerald-400">HQ Korunaklı</span>
              ) : (
                <span className={hud.hqOccupied ? 'text-red-400 font-semibold' : ''}>
                  HQ {hud.attackerHqHp}/{ATTACKER_HQ_MAX_HP}
                </span>
              )}
            </div>
            <div className="mt-0.5 h-1.5 w-14 overflow-hidden bg-[#242e25] sm:w-20">
              <div
                className={`h-full transition-all duration-150 ${
                  hud.hqProtected ? 'bg-emerald-500' : hud.hqOccupied ? 'bg-red-500' : 'bg-sky-400'
                }`}
                style={{ width: `${(hud.attackerHqHp / ATTACKER_HQ_MAX_HP) * 100}%` }}
              />
            </div>
          </div>

          {/* Interactive Sector Camera Buttons */}
          <div className="hidden md:flex items-center gap-1">
            <button
              type="button"
              onClick={() => focusWorldX(ATTACKER_HQ_X, 6)}
              className="flex h-6 items-center border border-[#2d382f] bg-[#161c17] px-1.5 font-mono text-[10px] text-sky-300 hover:border-amber-400 whitespace-nowrap"
              title="Saldıran Karargahına odaklan"
            >
              HQ
            </button>
            {hud.sectors.map((s) => {
              const isActive = s.index === hud.activeSectorIndex && s.status !== 'attacker_locked';
              const cls =
                s.status === 'attacker_locked'
                  ? 'border-emerald-500/70 bg-emerald-950/70 text-emerald-300'
                  : s.status === 'attacker_holding'
                    ? 'border-amber-400 bg-amber-950/70 text-amber-200'
                    : isActive
                      ? 'border-red-400 bg-red-950/70 text-red-200'
                      : 'border-[#2d382f] bg-[#161c17] text-[#7c8c79]';
              return (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => focusWorldX(mapDef.sectors[s.index].x, 6)}
                  title={`${s.index + 1}. ${s.name} (kamerayı odakla)`}
                  className={`flex h-6 items-center gap-1 border px-1.5 font-mono text-[10px] hover:border-amber-400 whitespace-nowrap ${cls}`}
                >
                  <span>S{s.index + 1}</span>
                  {s.status === 'attacker_holding' && <span>{s.holdTimer}s</span>}
                </button>
              );
            })}
          </div>

          <div className="font-mono text-xs font-semibold tabular-nums text-[#eef1ec] whitespace-nowrap">
            {mins}:{secs}
          </div>
        </div>

        {/* Right: Money + FPS Indicator + Screen Zoom + Fullscreen + Audio */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="text-right mr-0.5">
            <div className="font-mono text-xs font-semibold tabular-nums text-amber-300 whitespace-nowrap">
              {hud.myMoney} Para
            </div>
            <div className="hidden sm:block font-mono text-[9px] text-red-400 whitespace-nowrap">
              Düşman: {hud.unitCountEnemy} · {settings.targetFps} FPS
            </div>
          </div>
          <div className="flex h-8 items-center border border-[#2f3b31] bg-[#141a15]">
            <button
              type="button"
              onClick={() => stepScale(-1)}
              disabled={screenScale <= SCREEN_SCALES[0]}
              className="flex h-full w-7 items-center justify-center text-[#cbd5c8] hover:bg-[#1e261f] hover:text-white disabled:opacity-35"
              title="Ekranı Küçült"
              aria-label="Ekranı Küçült"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                audio.playClick();
                onChangeScreenScale(100);
              }}
              className="px-1.5 font-mono text-[10px] font-semibold tabular-nums text-amber-300 hover:text-white"
              title="Ekran Ölçeği (Maks %100)"
            >
              %{screenScale}
            </button>
            <button
              type="button"
              onClick={() => stepScale(1)}
              disabled={screenScale >= 100}
              className="flex h-full w-7 items-center justify-center text-[#cbd5c8] hover:bg-[#1e261f] hover:text-white disabled:opacity-35"
              title="Ekranı Büyüt (Maks %100)"
              aria-label="Ekranı Büyüt"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex h-8 w-8 items-center justify-center border border-[#2f3b31] text-[#cbd5c8] hover:border-amber-500/60 hover:text-white"
            title="Tam Ekran (F)"
            aria-label="Tam Ekran"
          >
            {effectiveFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="flex h-8 w-8 items-center justify-center border border-[#2f3b31] text-[#cbd5c8] hover:border-amber-500/60 hover:text-white"
            aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>
      )}

      {/* Main Full-Screen Landscape Canvas */}
      <div className="relative flex-1 overflow-hidden bg-[#1a201b]">
        {immersiveMode && (
          <div className="absolute top-2 right-2 z-20 flex items-center gap-1.5">
            <div className="border border-[#2f3b31] bg-[#101511]/90 px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-amber-300">
              {hud.myMoney} Para · {mins}:{secs}
            </div>
            <div className="flex h-8 items-center border border-[#2f3b31] bg-[#101511]/90">
              <button
                type="button"
                onClick={() => stepScale(-1)}
                disabled={screenScale <= SCREEN_SCALES[0]}
                className="flex h-full w-7 items-center justify-center text-[#cbd5c8] hover:text-white disabled:opacity-35"
                title="Ekranı Küçült"
                aria-label="Ekranı Küçült"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  audio.playClick();
                  onChangeScreenScale(100);
                }}
                className="px-1.5 font-mono text-[10px] font-semibold tabular-nums text-amber-300 hover:text-white"
                title="Ekran Ölçeği (Maks %100)"
              >
                %{screenScale}
              </button>
              <button
                type="button"
                onClick={() => stepScale(1)}
                disabled={screenScale >= 100}
                className="flex h-full w-7 items-center justify-center text-[#cbd5c8] hover:text-white disabled:opacity-35"
                title="Ekranı Büyüt (Maks %100)"
                aria-label="Ekranı Büyüt"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="flex h-8 items-center gap-1 border border-[#2f3b31] bg-[#101511]/90 px-2 text-xs text-[#cbd5c8] hover:border-amber-500/60 hover:text-white"
              title="Normal Görünüme Dön"
            >
              <Minimize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="flex h-8 w-8 items-center justify-center border border-[#2f3b31] bg-[#101511]/90 text-[#cbd5c8] hover:border-amber-500/60 hover:text-white"
              aria-label={muted ? 'Sesi aç' : 'Sesi kapat'}
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setShowExitConfirm(true)}
              className="flex h-8 items-center gap-1 border border-[#2f3b31] bg-[#101511]/90 px-2 text-xs text-[#cbd5c8] hover:border-amber-500/60 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Çık</span>
            </button>
          </div>
        )}
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={() => {
            dragRef.current.active = false;
          }}
          onPointerLeave={() => {
            dragRef.current.active = false;
          }}
          className="block h-full w-full cursor-crosshair touch-none"
        />

        {/* Quick Camera Pan Buttons for Touch/Mouse */}
        <button
          type="button"
          onClick={() => {
            cameraTargetXRef.current = clampCam(cameraTargetXRef.current - 320);
            manualCamTimerRef.current = 6;
          }}
          aria-label="Kamerayı sola kaydır"
          className="absolute top-1/2 left-2 z-10 -translate-y-1/2 flex h-11 w-9 items-center justify-center border border-[#3a483c]/85 bg-[#0e130f]/80 text-[#dce5d9] hover:border-amber-400 hover:text-white active:scale-95"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => {
            cameraTargetXRef.current = clampCam(cameraTargetXRef.current + 320);
            manualCamTimerRef.current = 6;
          }}
          aria-label="Kamerayı sağa kaydır"
          className="absolute top-1/2 right-2 z-10 -translate-y-1/2 flex h-11 w-9 items-center justify-center border border-[#3a483c]/85 bg-[#0e130f]/80 text-[#dce5d9] hover:border-amber-400 hover:text-white active:scale-95"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        {/* Regroup / Tactical Wait Banner */}
        {hud.battlePhase === 'regroup' && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 border border-amber-400 bg-[#171a11]/95 px-5 py-2 text-center shadow-lg">
            <div className="font-mono text-xs font-bold text-amber-300 whitespace-nowrap">
              YENİDEN KONUŞLANMA · {hud.regroupTimer} sn
            </div>
            <div className="text-[11px] text-[#dce5d9] whitespace-nowrap">
              Saldıran düşen sektörde bekliyor · Savunma sonraki sektöre yerleşiyor
            </div>
          </div>
        )}

        {/* HQ Occupation 30s Alert Banner */}
        {hud.battlePhase !== 'regroup' && hud.hqOccupied && !hud.hqProtected && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 border border-red-500 bg-red-950/92 px-4 py-1.5 font-mono text-xs font-semibold text-red-200 whitespace-nowrap">
            KARARGAH İŞGAL ALTINDA · {hud.hqOccupationTimer} sn içinde temizle!
          </div>
        )}

        {/* Toast Notification */}
        {toast && hud.battlePhase !== 'regroup' && !(hud.hqOccupied && !hud.hqProtected) && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 border border-amber-500/60 bg-[#121712]/92 px-4 py-1 font-mono text-xs font-medium text-amber-200 whitespace-nowrap">
            {toast}
          </div>
        )}

        {/* Admin Live Adonis Cheat Test Panel (Only visible in Cheat Test Match) */}
        {cheatTestMode && !hud.finished && (
          <div className="absolute top-2 left-2 z-20 max-w-xs sm:max-w-sm border border-amber-500/75 bg-[#101511]/92 p-2.5 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[#2a342c] pb-1.5">
              <span className="font-mono text-[10px] font-bold tracking-wider text-amber-400 uppercase">
                Adonis Hile Test Maçı
              </span>
              <button
                type="button"
                onClick={() => onLeave(false)}
                className="border border-[#364438] bg-[#1a221b] px-2 py-0.5 font-mono text-[10px] text-[#dce5d9] hover:border-amber-400 hover:text-white"
              >
                Testi Bitir
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={handleCheatMassSpawn}
                className="border border-red-500/70 bg-red-950/60 px-2 py-1 font-mono text-[10px] font-semibold text-red-200 hover:bg-red-900/75"
              >
                8 Birim Bas
              </button>
              <button
                type="button"
                onClick={handleCheatKillAll}
                className="border border-red-500/70 bg-red-950/60 px-2 py-1 font-mono text-[10px] font-semibold text-red-200 hover:bg-red-900/75"
              >
                Hepsini Öldür
              </button>
              <button
                type="button"
                onClick={handleCheatBypassCooldownMoney}
                className="border border-amber-500/70 bg-amber-950/55 px-2 py-1 font-mono text-[10px] font-semibold text-amber-200 hover:bg-amber-900/70"
              >
                +5000 Para & Süre Yok
              </button>
            </div>
            {cheatTestLog && (
              <p className="mt-1.5 font-mono text-[10px] leading-snug text-emerald-300">
                {cheatTestLog}
              </p>
            )}
          </div>
        )}

        {/* Tactical Commander Radio Subtitle Banner */}
        {voiceSub && (
          <div className="pointer-events-none absolute bottom-10 left-1/2 z-20 flex max-w-[92%] -translate-x-1/2 items-center gap-2 border border-amber-500/70 bg-[#0d120e]/92 px-3 py-1.5 shadow-lg">
            <Radio className="h-3.5 w-3.5 shrink-0 animate-pulse text-amber-400" />
            <span className="shrink-0 font-mono text-[9px] font-bold uppercase tracking-wider text-amber-400">
              Komutan:
            </span>
            <span className="text-[11px] font-medium leading-snug text-[#f2f4ee]">
              {voiceSub.text}
            </span>
          </div>
        )}

        {/* Mini Radar Track Showing Wide 2200px Theater */}
        <div className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2 flex items-center gap-1 border border-[#324034] bg-[#0e130f]/88 px-2 py-1">
          <span className="font-mono text-[9px] text-[#8fa08b] whitespace-nowrap">Harita:</span>
          <div className="relative h-3 w-36 sm:w-52 bg-[#1c251d]">
            <div
              className="pointer-events-none absolute top-0 bottom-0 bg-amber-500/35 border border-amber-400/80"
              style={{
                width: `${(VIEW_W / WORLD_WIDTH) * 100}%`,
                left: `${hud.cameraRatio * (1 - VIEW_W / WORLD_WIDTH) * 100}%`,
              }}
            />
            {hud.sectors.map((s) => {
              const px = (toDisplayX(mapDef.sectors[s.index].x) / WORLD_WIDTH) * 100;
              const col =
                s.status === 'attacker_locked'
                  ? 'bg-emerald-400'
                  : s.index === hud.activeSectorIndex
                    ? 'bg-red-400'
                    : 'bg-[#7d8d79]';
              return (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => focusWorldX(mapDef.sectors[s.index].x, 6)}
                  aria-label={`Sektör ${s.index + 1}`}
                  title={`${s.index + 1}. ${s.name}`}
                  className="absolute top-1/2 z-10 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
                  style={{ left: `${px}%` }}
                >
                  <span className={`block h-2.5 w-2.5 rounded-full ${col}`} />
                </button>
              );
            })}
          </div>
          <span className="hidden sm:inline font-mono text-[9px] text-[#7e8e7a] whitespace-nowrap">
            {hud.enemyName}
          </span>
        </div>
      </div>

      {/* Compact Bottom Unit Deployment Bar + Pinned Deploy Button */}
      <footer className="relative z-20 shrink-0 border-t border-[#283229] bg-[#101511] px-2 py-1.5 sm:px-3">
        <div className="flex items-center gap-2">
          <div className="flex flex-1 min-w-0 items-center gap-1.5 overflow-x-auto pb-0.5">
            {dockUnits.map((u, idx) => {
              const active = selectedUnitId === u.id;
              const affordable = hud.myMoney >= u.deployCost;
              const cdLeft = hud.deployCooldowns[u.id] ?? 0;
              const onCooldown = cdLeft > 0.01;
              const cdPct = onCooldown && u.deployCooldown > 0 ? Math.min(100, (cdLeft / u.deployCooldown) * 100) : 0;
              const cdLabel = cdLeft >= 10 ? `${Math.ceil(cdLeft)}s` : `${cdLeft.toFixed(1)}s`;
              return (
                <button
                  type="button"
                  key={u.id}
                  onClick={() => {
                    if (active) {
                      handleDeployAt(u.id);
                    } else {
                      setSelectedUnitId(u.id);
                      audio.playClick();
                    }
                  }}
                  className={`relative overflow-hidden flex shrink-0 items-center gap-1.5 border px-2 py-1 text-left transition-colors min-w-[96px] active:scale-[0.98] ${
                    active
                      ? 'border-amber-400 bg-[#232c22] shadow-[inset_0_0_0_1px_rgba(251,191,36,0.35)]'
                      : 'border-[#2b352c] bg-[#161d17] hover:border-[#4b5b4d]'
                  } ${!affordable || onCooldown ? 'opacity-65' : ''}`}
                  title={`${u.name} · ${u.weapon} · Can: ${u.baseHpLabel} · Hasar: ${u.damage} · Ücret: ${u.deployCost} · Bekleme: ${u.deployCooldown} sn`}
                >
                  <UnitSilhouette unit={u} size={25} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-[11px] font-semibold text-[#eef1ec]">{u.shortName}</span>
                      <span className="font-mono text-[9px] text-[#7c8c79]">{idx + 1}</span>
                    </div>
                    <div className="flex items-center gap-1 font-mono text-[10px] tabular-nums">
                      <span className={affordable ? 'text-amber-400' : 'text-red-400'}>{u.deployCost}</span>
                      {onCooldown ? (
                        <span className="text-[9px] font-bold text-sky-300">{cdLabel}</span>
                      ) : active ? (
                        <span className="text-[9px] text-amber-300/90">Seçili</span>
                      ) : null}
                      {u.beretColor && !onCooldown && (
                        <span
                          className="inline-block h-2 w-2 rounded-full border border-black/40"
                          style={{ backgroundColor: u.beretColor }}
                        />
                      )}
                    </div>
                  </div>
                  {onCooldown && (
                    <span
                      className="pointer-events-none absolute right-0 bottom-0 left-0 h-0.5 bg-sky-400/90 transition-[width] duration-100"
                      style={{ width: `${cdPct}%` }}
                    />
                  )}
                </button>
              );
            })}

            {inventory.length > 0 && (
              <>
                <div className="mx-1 h-7 w-px shrink-0 bg-[#324034]" />
                {inventory.map((item) => {
                  const used = Boolean(hud.usedPacks[item.itemId]);
                  const entries = getPackEntries(item);
                  const summary = entries
                    .map((e) => `${e.quantity}x ${UNIT_MAP[e.unitId]?.shortName || e.unitId}`)
                    .join(', ');
                  const totalUnits = entries.reduce((sum, e) => sum + e.quantity, 0);
                  return (
                    <button
                      type="button"
                      key={item.itemId}
                      disabled={used}
                      onClick={() => handleUsePackClick(item.itemId)}
                      title={`${item.name} (${summary}) — Bu maçta 1 kez ücretsiz (${item.remainingMatches} maç kaldı)`}
                      className={`flex shrink-0 items-center gap-1.5 border px-2.5 py-1 text-left transition-colors ${
                        used
                          ? 'border-[#273028] bg-[#121713] opacity-40 cursor-not-allowed'
                          : 'border-emerald-500/70 bg-emerald-950/40 hover:bg-emerald-900/50 active:scale-[0.98]'
                      }`}
                    >
                      <Package className="h-4 w-4 shrink-0 text-emerald-400" />
                      <div className="leading-tight">
                        <div className="text-[10px] font-semibold text-emerald-200 whitespace-nowrap">
                          {item.name} ({totalUnits})
                        </div>
                        <div className="font-mono text-[9px] text-emerald-400/90 whitespace-nowrap">
                          {used ? 'Kullanıldı' : `${entries.length} çeşit · ${item.remainingMatches}m`}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </>
            )}
          </div>

          {(() => {
            const selCd = selectedUnitDef ? (hud.deployCooldowns[selectedUnitDef.id] ?? 0) : 0;
            const selOnCd = selCd > 0.01;
            const selAffordable = selectedUnitDef ? hud.myMoney >= selectedUnitDef.deployCost : false;
            const selCdLabel = selCd >= 10 ? `${Math.ceil(selCd)} sn` : `${selCd.toFixed(1)} sn`;
            return (
              <button
                type="button"
                onClick={() => handleDeployAt(selectedUnitId)}
                className={`shrink-0 px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors active:scale-95 ${
                  selOnCd
                    ? 'border border-sky-500/50 bg-[#142029] text-sky-200 hover:bg-[#1a2934]'
                    : selAffordable
                      ? 'bg-amber-600 text-[#111510] hover:bg-amber-500'
                      : 'border border-red-500/50 bg-[#241616] text-red-200 hover:bg-[#2f1b1b]'
                }`}
                title="Seçili birliği cepheye gönder (Boşluk / Enter)"
              >
                <span>{selOnCd ? 'Bekle' : 'Gönder'}</span>
                {selectedUnitDef && (
                  <span className="ml-1.5 font-mono text-[10px] opacity-85 tabular-nums">
                    {selOnCd
                      ? `(${selectedUnitDef.shortName} · ${selCdLabel})`
                      : `(${selectedUnitDef.shortName} · ${selectedUnitDef.deployCost})`}
                  </span>
                )}
              </button>
            );
          })()}
        </div>
      </footer>

      {/* Victory / Defeat Post-Match Statistics Modal */}
      {hud.finished && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
          <div className="w-full max-w-xl max-h-[92dvh] overflow-y-auto border border-[#3a473c] bg-[#141a15] px-5 py-4 text-center shadow-2xl">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#283229] pb-2.5 text-left">
              <div>
                <p className="font-mono text-[10px] tracking-[0.2em] text-amber-400 uppercase">
                  Maç Sonucu · İstatistikler
                </p>
                <p className="mt-0.5 text-xs text-[#bcc7b8]">{hud.finishReason}</p>
              </div>
              <h2
                className={`font-display text-3xl font-bold leading-none tracking-wide ${
                  won ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {won ? 'Zafer' : 'Yenilgi'}
              </h2>
            </div>

            {/* Horizontal 3-Column Requested Post-Match Stats */}
            <div className="mt-3 grid grid-cols-3 gap-2 text-left">
              <div className="border border-[#273129] bg-[#101511] px-3 py-2">
                <div className="text-[10px] font-medium text-[#9fb09a]">Başarı Puanı</div>
                <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
                  <span className="text-base font-bold text-white">{totalPointsAfter}</span>
                  <span className="text-[11px] font-semibold text-amber-400">+{earnedPoints}</span>
                </div>
              </div>

              <div className="border border-[#273129] bg-[#101511] px-3 py-2">
                <div className="text-[10px] font-medium text-[#9fb09a]">Rütbe:</div>
                <div className="mt-1 flex items-center gap-1.5 min-w-0">
                  <RankInsignia stars={newRank.stars} size={18} />
                  <span className="truncate font-display text-base font-bold tracking-wide text-[#f2f4ef]">
                    {newRank.name}
                  </span>
                </div>
              </div>

              <div className="border border-[#273129] bg-[#101511] px-3 py-2">
                <div className="text-[10px] font-medium text-[#9fb09a]">Kazanılan Para:</div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-400">
                  +{earnedMoney} Para
                </div>
              </div>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
              <div className="flex items-center justify-between border border-[#232c24] bg-[#0f1410] px-3 py-1.5">
                <span className="text-[10px] text-[#8f9f8b]">İmha Edilen Asker</span>
                <span className="text-sm font-semibold text-white">{hud.kills}</span>
              </div>
              <div className="flex items-center justify-between border border-[#232c24] bg-[#0f1410] px-3 py-1.5">
                <span className="text-[10px] text-[#8f9f8b]">Yok Edilen Araç</span>
                <span className="text-sm font-semibold text-white">{hud.vehiclesDestroyed}</span>
              </div>
            </div>

            {rankedUp && (
              <div className="mt-2.5 flex items-center justify-center gap-2 border border-amber-500/40 bg-amber-950/30 px-3 py-1.5 text-xs text-amber-200">
                <RankInsignia stars={newRank.stars} size={18} />
                <span>Terfi: {newRank.name} rütbesine yükseldin!</span>
              </div>
            )}

            <div className="mt-3.5 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onLeave(true)}
                className="flex-1 bg-amber-600 px-4 py-2 text-xs font-bold text-[#111510] hover:bg-amber-500 whitespace-nowrap sm:text-sm"
              >
                Ana Menüye Dönüş
              </button>
              {mode === 'bot' && (
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className="border border-[#334036] bg-[#1a221b] px-4 py-2 text-xs font-semibold text-[#dce5d9] hover:border-amber-500/60 hover:text-white whitespace-nowrap sm:text-sm"
                >
                  Tekrar Oyna
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Match Exit Confirmation Modal */}
      {showExitConfirm && !hud.finished && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm border border-[#3a473c] bg-[#141a15] p-6 text-center shadow-2xl">
            <p className="font-mono text-[11px] tracking-[0.22em] text-amber-400 uppercase">
              Onay
            </p>
            <h2 className="font-display mt-2 text-3xl font-bold tracking-wide text-[#f4f5f0]">
              Çıkmak istediğine emin misin?
            </h2>
            <p className="mt-2 text-xs text-[#a6b4a1]">
              Evet dersen mevcut maçtan çıkılır ve ana menüye yönlendirilirsin.
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  audio.playClick();
                  setShowExitConfirm(false);
                }}
                className="flex-1 border border-[#3a473c] bg-[#1a221b] py-2.5 text-sm font-semibold text-[#dce5d9] hover:border-amber-500/60 hover:text-white"
              >
                Hayır
              </button>
              <button
                type="button"
                onClick={() => {
                  audio.playClick();
                  setShowExitConfirm(false);
                  onLeave(false);
                }}
                className="flex-1 bg-red-700 py-2.5 text-sm font-bold text-white hover:bg-red-600"
              >
                Evet
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </div>
  );
}

// ===================================================
// Realistic Top-Down Wide-Theater Tactical Canvas Engine
// ===================================================
const terrainPatternCache = new Map<string, CanvasPattern | null>();
const mapImageCache = new Map<string, HTMLImageElement>();

function getTopdownMapImage(src: string): HTMLImageElement | null {
  if (typeof Image === 'undefined' || !src) return null;
  const resolved = assetUrl(src);
  let img = mapImageCache.get(resolved);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = resolved;
    mapImageCache.set(resolved, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

function getTerrainPattern(ctx: CanvasRenderingContext2D, mapId: MapId, base: string): CanvasPattern | null {
  if (terrainPatternCache.has(mapId)) return terrainPatternCache.get(mapId) ?? null;

  const tile = document.createElement('canvas');
  tile.width = 256;
  tile.height = 256;
  const tctx = tile.getContext('2d');
  if (!tctx) return null;

  tctx.fillStyle = base;
  tctx.fillRect(0, 0, 256, 256);

  // Deterministic pseudo-random grit & soil mottling
  let seed =
    mapId === 'kuzey_irak'
      ? 1337
      : mapId === 'suriye_siniri'
        ? 4242
        : mapId === 'yuksekova'
          ? 6464
          : 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Large soil/dust patches
  for (let i = 0; i < 42; i++) {
    const px = rand() * 256;
    const py = rand() * 256;
    const r = 10 + rand() * 28;
    const light = rand() > 0.5;
    tctx.fillStyle =
      mapId === 'halep'
        ? light
          ? 'rgba(130, 134, 128, 0.08)'
          : 'rgba(18, 22, 20, 0.12)'
        : mapId === 'yuksekova'
          ? light
            ? 'rgba(206, 218, 214, 0.08)'
            : 'rgba(38, 48, 36, 0.12)'
          : light
            ? 'rgba(205, 184, 140, 0.07)'
            : 'rgba(36, 30, 18, 0.11)';
    tctx.beginPath();
    tctx.ellipse(px, py, r, r * (0.55 + rand() * 0.45), rand() * Math.PI, 0, Math.PI * 2);
    tctx.fill();
  }

  // Fine mineral grain, pebbles, cracks
  for (let i = 0; i < 1600; i++) {
    const px = rand() * 256;
    const py = rand() * 256;
    const s = rand() > 0.86 ? 2 : 1;
    tctx.fillStyle =
      rand() > 0.5
        ? 'rgba(255, 248, 225, 0.055)'
        : 'rgba(12, 10, 8, 0.095)';
    tctx.fillRect(px, py, s, s);
  }

  if (mapId === 'kuzey_irak') {
    // Dry highland scrub flecks & shale chips
    for (let i = 0; i < 28; i++) {
      const px = rand() * 256;
      const py = rand() * 256;
      tctx.fillStyle = rand() > 0.45 ? 'rgba(72, 82, 46, 0.28)' : 'rgba(138, 128, 102, 0.22)';
      tctx.beginPath();
      tctx.arc(px, py, 2 + rand() * 4.5, 0, Math.PI * 2);
      tctx.fill();
    }
  } else if (mapId === 'suriye_siniri') {
    // Wind-rippled arid sand striations
    tctx.strokeStyle = 'rgba(232, 206, 152, 0.06)';
    tctx.lineWidth = 1;
    for (let y = 8; y < 256; y += 16) {
      tctx.beginPath();
      tctx.moveTo(0, y);
      tctx.bezierCurveTo(85, y + 4, 170, y - 4, 256, y);
      tctx.stroke();
    }
  } else if (mapId === 'yuksekova') {
    // Alpine meadow grass flecks & scattered frost/snow patches
    for (let i = 0; i < 32; i++) {
      const px = rand() * 256;
      const py = rand() * 256;
      const frost = i % 5 === 0;
      tctx.fillStyle = frost
        ? 'rgba(226, 236, 240, 0.14)'
        : rand() > 0.5
          ? 'rgba(84, 98, 62, 0.24)'
          : 'rgba(132, 126, 98, 0.18)';
      tctx.beginPath();
      tctx.arc(px, py, 2 + rand() * (frost ? 6 : 4), 0, Math.PI * 2);
      tctx.fill();
    }
  } else {
    // Cracked urban stone slabs & ash dust
    tctx.strokeStyle = 'rgba(18, 20, 19, 0.16)';
    tctx.lineWidth = 1;
    for (let i = 0; i < 24; i++) {
      const px = rand() * 256;
      const py = rand() * 256;
      tctx.beginPath();
      tctx.moveTo(px, py);
      tctx.lineTo(px + (rand() - 0.5) * 28, py + (rand() - 0.5) * 28);
      tctx.stroke();
    }
  }

  const pattern = ctx.createPattern(tile, 'repeat');
  terrainPatternCache.set(mapId, pattern);
  return pattern;
}

function drawSceneryDecor(
  ctx: CanvasRenderingContext2D,
  mapId: MapId,
  mySide: Side,
  cameraX: number,
  isLow: boolean,
  toDisplayX: (x: number) => number,
  toDisplayY: (y: number) => number
) {
  if (isLow) return;
  let seed =
    mapId === 'kuzey_irak'
      ? 771
      : mapId === 'suriye_siniri'
        ? 553
        : mapId === 'yuksekova'
          ? 842
          : 912;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const count = mapId === 'halep' ? 58 : mapId === 'yuksekova' ? 82 : 74;
  for (let i = 0; i < count; i++) {
    const wx = 80 + rand() * (WORLD_WIDTH - 160);
    const wy = 34 + rand() * (WORLD_HEIGHT - 68);
    const dx = toDisplayX(wx);
    const dy = toDisplayY(wy);
    if (dx < cameraX - 50 || dx > cameraX + VIEW_W + 50) continue;

    if (mapId === 'kuzey_irak') {
      const r = 6 + rand() * 11;
      if (i % 3 === 0) {
        // Olive/pine highland bush cluster
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.beginPath();
        ctx.ellipse(dx + 3, dy + 4, r, r * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3b4a2b';
        ctx.beginPath();
        ctx.arc(dx, dy, r * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#52653b';
        ctx.beginPath();
        ctx.arc(dx - r * 0.25, dy - r * 0.22, r * 0.55, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Layered limestone scree rock
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.beginPath();
        ctx.ellipse(dx + 2, dy + 2, r, r * 0.55, rand(), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#73684f';
        ctx.beginPath();
        ctx.ellipse(dx, dy, r * 0.9, r * 0.5, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (mapId === 'yuksekova') {
      const r = 6 + rand() * 11;
      if (i % 4 === 0) {
        // Snow/frost drift patch along the high valley
        ctx.fillStyle = 'rgba(220, 232, 238, 0.16)';
        ctx.beginPath();
        ctx.ellipse(dx, dy, r * 1.45, r * 0.8, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      } else if (i % 3 === 0) {
        // Alpine slate boulder with crisp snow dusting
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.beginPath();
        ctx.ellipse(dx + 2, dy + 3, r, r * 0.6, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5c6468';
        ctx.beginPath();
        ctx.ellipse(dx, dy, r * 0.9, r * 0.56, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(232, 240, 244, 0.52)';
        ctx.beginPath();
        ctx.ellipse(dx - r * 0.2, dy - r * 0.15, r * 0.48, r * 0.26, 0.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Highland pine/scrub bush
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.beginPath();
        ctx.ellipse(dx + 2, dy + 3, r * 0.85, r * 0.68, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#334530';
        ctx.beginPath();
        ctx.arc(dx, dy, r * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4d6140';
        ctx.beginPath();
        ctx.arc(dx - r * 0.2, dy - r * 0.18, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (mapId === 'suriye_siniri') {
      // Sparse arid scrub & dirt drifts
      const r = 5 + rand() * 8;
      ctx.fillStyle = 'rgba(65, 56, 36, 0.28)';
      ctx.beginPath();
      ctx.arc(dx + 2, dy + 2, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#6b673c';
      ctx.beginPath();
      ctx.arc(dx, dy, r * 0.7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Urban rubble chunks & shell-cracked pavement craters
      const r = 6 + rand() * 14;
      if (i % 4 === 0) {
        // Old artillery crater
        ctx.fillStyle = 'rgba(20, 22, 20, 0.36)';
        ctx.beginPath();
        ctx.arc(dx, dy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(130, 134, 128, 0.22)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(92, 95, 92, 0.35)';
        ctx.save();
        ctx.translate(dx, dy);
        ctx.rotate(rand() * Math.PI);
        ctx.fillRect(-r * 0.6, -r * 0.4, r * 1.2, r * 0.8);
        ctx.restore();
      }
    }
  }
  void mySide;
}

function renderBattlefield(
  ctx: CanvasRenderingContext2D,
  state: MatchState,
  mySide: Side,
  mapId: MapId,
  cw: number,
  ch: number,
  cameraX: number,
  quality: PlayerSettings['graphicsQuality'],
  toDisplayX: (x: number) => number,
  toDisplayY: (y: number) => number,
  toDisplayAngle: (a: number) => number
) {
  const mapDef = MAP_BY_ID[mapId];
  const sx = cw / VIEW_W;
  const sy = ch / WORLD_HEIGHT;
  const isLow = quality === 'dusuk';
  const isHigh = quality === 'yuksek';

  ctx.save();
  ctx.scale(sx, sy);
  ctx.translate(-cameraX, 0);

  // 1. Photorealistic Top-Down Satellite Aerial Map (dual seamlessly mirrored tiles covering 2200x640)
  const satImg = getTopdownMapImage(mapDef.topdownImage);
  if (satImg) {
    ctx.save();
    if (mySide === 'savunan') {
      ctx.translate(WORLD_WIDTH, WORLD_HEIGHT);
      ctx.scale(-1, -1);
    }
    const halfW = WORLD_WIDTH / 2;
    // Left tile (0 -> 1100)
    ctx.drawImage(satImg, 0, 0, halfW, WORLD_HEIGHT);
    // Right tile mirrored horizontally (1100 -> 2200) so roads & ridges join seamlessly
    ctx.save();
    ctx.translate(WORLD_WIDTH, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(satImg, 0, 0, halfW, WORLD_HEIGHT);
    ctx.restore();
    ctx.restore();

    // Subtle atmospheric contrast scrim so friendly camo, full-red enemies & HUD rings stay razor-sharp
    ctx.fillStyle = mapId === 'halep' ? 'rgba(12, 15, 13, 0.24)' : 'rgba(10, 14, 10, 0.16)';
    ctx.fillRect(cameraX, 0, VIEW_W, WORLD_HEIGHT);
  } else {
    const pattern = !isLow ? getTerrainPattern(ctx, mapId, mapDef.groundBase) : null;
    ctx.fillStyle = pattern || mapDef.groundBase;
    ctx.fillRect(cameraX, 0, VIEW_W, WORLD_HEIGHT);
    drawSceneryDecor(ctx, mapId, mySide, cameraX, isLow, toDisplayX, toDisplayY);
  }

  // Subtle elevation contour lines & tactical grid overlay on top of satellite map
  if (!isLow) {
    ctx.strokeStyle = satImg
      ? isHigh
        ? 'rgba(255, 255, 255, 0.045)'
        : 'rgba(255, 255, 255, 0.025)'
      : isHigh
        ? 'rgba(255, 255, 255, 0.035)'
        : 'rgba(255, 255, 255, 0.02)';
    ctx.lineWidth = 1;
    const startX = Math.floor(cameraX / 80) * 80;
    const endX = cameraX + VIEW_W + 80;
    for (let x = startX; x <= endX; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= WORLD_HEIGHT; y += 80) {
      ctx.beginPath();
      ctx.moveTo(cameraX, y);
      ctx.lineTo(cameraX + VIEW_W, y);
      ctx.stroke();
    }
  }

  // Draw procedural road only when satellite map image hasn't loaded yet
  if (!satImg) {
    const drawRoadPath = () => {
      ctx.beginPath();
      ctx.moveTo(toDisplayX(ATTACKER_HQ_X), toDisplayY(ATTACKER_HQ_Y));
      for (const sec of state.sectors) {
        ctx.lineTo(toDisplayX(sec.x), toDisplayY(sec.y));
      }
      ctx.lineTo(toDisplayX(WORLD_WIDTH - 40), toDisplayY(320));
    };
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = mapDef.roadColor;
    ctx.lineWidth = 40;
    drawRoadPath();
    ctx.stroke();
  }

  // Detailed Cover Obstacles (Layered Rocks, Bombed Urban Ruins, Sandbag Bunkers)
  for (const ob of mapDef.obstacles) {
    const ox = mySide === 'savunan' ? WORLD_WIDTH - ob.x - ob.w : ob.x;
    const oy = mySide === 'savunan' ? WORLD_HEIGHT - ob.y - ob.h : ob.y;
    if (ox + ob.w < cameraX - 50 || ox > cameraX + VIEW_W + 50) continue;

    if (!isLow) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.roundRect(ox + 7, oy + 8, ob.w, ob.h, ob.kind === 'rock' ? 12 : 3);
      ctx.fill();
    }

    if (ob.kind === 'rock') {
      ctx.fillStyle = '#5c5340';
      ctx.strokeStyle = '#25211a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(ox, oy, ob.w, ob.h, 14);
      ctx.fill();
      ctx.stroke();

      // Sunlit upper ridge facets
      ctx.fillStyle = '#7d7258';
      ctx.beginPath();
      ctx.roundRect(ox + 7, oy + 5, ob.w - 22, ob.h - 18, 9);
      ctx.fill();
      ctx.fillStyle = '#998c6d';
      ctx.beginPath();
      ctx.roundRect(ox + 14, oy + 9, ob.w * 0.45, ob.h * 0.35, 6);
      ctx.fill();
    } else if (ob.kind === 'ruin') {
      // Concrete foundation & interior rubble floor
      ctx.fillStyle = '#404442';
      ctx.fillRect(ox, oy, ob.w, ob.h);
      ctx.fillStyle = '#2c302e';
      ctx.fillRect(ox + 7, oy + 7, ob.w - 14, ob.h - 14);
      // Thick broken outer walls with rebar highlight
      ctx.strokeStyle = '#6c716e';
      ctx.lineWidth = 5;
      ctx.strokeRect(ox + 2.5, oy + 2.5, ob.w - 5, ob.h - 5);
      // Interior dividing wall & rubble piles
      ctx.fillStyle = '#5a5f5d';
      ctx.fillRect(ox + ob.w * 0.48, oy + 4, 5, ob.h * 0.62);
      ctx.fillStyle = '#787b78';
      ctx.fillRect(ox + 12, oy + ob.h - 22, 16, 12);
      ctx.fillRect(ox + ob.w - 30, oy + 12, 18, 11);
      // Exposed rebar shadows
      ctx.strokeStyle = '#181a19';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox, oy, ob.w, ob.h);
    } else {
      // Sandbag-lined Reinforced Concrete Bunker
      ctx.fillStyle = '#9e8e68';
      ctx.strokeStyle = '#3c3423';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(ox - 5, oy - 4, ob.w + 10, ob.h + 8, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#595a50';
      ctx.fillRect(ox + 3, oy + 3, ob.w - 6, ob.h - 6);
      // Firing slit & roof camo netting
      ctx.fillStyle = '#1d1f1b';
      ctx.fillRect(ox + 10, oy + ob.h / 2 - 2.5, ob.w - 20, 5);
      ctx.strokeStyle = 'rgba(72, 92, 54, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(ox + 6, oy + 6, ob.w - 12, ob.h - 12);
    }
  }

  // Dynamic Friendly Deployment Highlight near Current Active Rally
  const activeSec = state.sectors[Math.min(state.activeSectorIndex, state.sectors.length - 1)];
  const spawnWorldX =
    mySide === 'saldiran'
      ? state.lastCapturedSectorIndex >= 0
        ? state.sectors[state.lastCapturedSectorIndex].x
        : ATTACKER_HQ_X + 95
      : activeSec.x + 150;
  const spawnDispX = toDisplayX(spawnWorldX);
  ctx.fillStyle = 'rgba(34, 197, 94, 0.06)';
  ctx.fillRect(spawnDispX - 140, 0, 280, WORLD_HEIGHT);
  ctx.save();
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.34)';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([10, 8]);
  ctx.strokeRect(spawnDispX - 140, 8, 280, WORLD_HEIGHT - 16);
  ctx.restore();

  // 2. Saldıran Karargahı (HQ) — Fortified Command Compound
  const hqx = toDisplayX(ATTACKER_HQ_X);
  const hqy = toDisplayY(ATTACKER_HQ_Y);
  if (hqx > cameraX - 120 && hqx < cameraX + VIEW_W + 120) {
    const hqFriendly = mySide === 'saldiran';
    ctx.save();
    ctx.translate(hqx, hqy);

    ctx.fillStyle = state.hqOccupied
      ? 'rgba(220, 38, 38, 0.25)'
      : state.hqProtected
        ? 'rgba(34, 197, 94, 0.14)'
        : hqFriendly
          ? 'rgba(56, 189, 248, 0.11)'
          : 'rgba(220, 38, 38, 0.14)';
    ctx.beginPath();
    ctx.arc(0, 0, ATTACKER_HQ_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = state.hqProtected ? '#22c55e' : state.hqOccupied ? '#ef4444' : hqFriendly ? '#38bdf8' : '#dc2626';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Hesco bastion perimeter walls
    ctx.fillStyle = '#ab9a72';
    ctx.strokeStyle = '#3c3423';
    ctx.lineWidth = 1.6;
    ctx.fillRect(-33, -31, 66, 62);
    ctx.strokeRect(-33, -31, 66, 62);
    // Corner sandbag bastions
    ctx.fillStyle = '#8b7b58';
    ctx.fillRect(-35, -33, 12, 12);
    ctx.fillRect(23, -33, 12, 12);
    ctx.fillRect(-35, 21, 12, 12);
    ctx.fillRect(23, 21, 12, 12);

    // Armored Command Shelter Roof
    ctx.fillStyle = hqFriendly ? '#3c4e3e' : '#991b1b';
    ctx.strokeStyle = '#181e19';
    ctx.lineWidth = 2;
    ctx.fillRect(-23, -21, 46, 42);
    ctx.strokeRect(-23, -21, 46, 42);
    // Helipad / Tactical H marking
    ctx.strokeStyle = 'rgba(255,255,255,0.52)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-8, -9);
    ctx.lineTo(-8, 9);
    ctx.moveTo(8, -9);
    ctx.lineTo(8, 9);
    ctx.moveTo(-8, 0);
    ctx.lineTo(8, 0);
    ctx.stroke();
    // Comms mast
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(16, -13, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(-30, -42, 60, 6);
    ctx.fillStyle = state.hqProtected ? '#4ade80' : '#38bdf8';
    ctx.fillRect(-30, -42, 60 * Math.max(0, state.attackerHqHp / state.attackerHqMaxHp), 6);

    ctx.font = '700 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(
      state.hqProtected ? 'KARARGAH (KORUNAKLI)' : `KARARGAH ${Math.round(state.attackerHqHp)}`,
      0,
      ATTACKER_HQ_RADIUS + 15
    );
    if (state.hqOccupied && !state.hqProtected) {
      ctx.fillStyle = '#fca5a5';
      ctx.fillText(`İŞGAL: ${Math.ceil(state.hqOccupationTimer)}s`, 0, -48);
    }
    ctx.restore();
  }

  // 3. 5 Sequential Sectors with Tactical Sandbag Rings
  for (const s of state.sectors) {
    const sxp = toDisplayX(s.x);
    const syp = toDisplayY(s.y);
    if (sxp < cameraX - 150 || sxp > cameraX + VIEW_W + 150) continue;

    const isActive = s.index === state.activeSectorIndex && s.status !== 'attacker_locked';
    const isLocked = s.status === 'attacker_locked';
    const isHolding = s.status === 'attacker_holding';
    const friendlyOwns = s.owner === mySide;

    const ringColor = isLocked
      ? mySide === 'saldiran' ? '#22c55e' : '#dc2626'
      : isHolding
        ? '#f59e0b'
        : isActive
          ? friendlyOwns ? '#22c55e' : '#ef4444'
          : 'rgba(148,163,184,0.45)';

    ctx.fillStyle = isHolding
      ? 'rgba(245, 158, 11, 0.16)'
      : isActive
        ? friendlyOwns ? 'rgba(34, 197, 94, 0.13)' : 'rgba(220, 38, 38, 0.13)'
        : 'rgba(15, 23, 42, 0.2)';
    ctx.beginPath();
    ctx.arc(sxp, syp, s.radius, 0, Math.PI * 2);
    ctx.fill();

    // Small decorative sandbag arc segments around each capture point
    if (!isLow) {
      ctx.strokeStyle = 'rgba(168, 150, 112, 0.5)';
      ctx.lineWidth = 4;
      for (let a = 0; a < 4; a++) {
        const start = a * (Math.PI / 2) + 0.35;
        ctx.beginPath();
        ctx.arc(sxp, syp, s.radius - 7, start, start + 0.55);
        ctx.stroke();
      }
    }

    ctx.save();
    if (!isActive && !isLocked && !isHolding) ctx.setLineDash([5, 5]);
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = isActive || isHolding ? 2.6 : 1.6;
    ctx.beginPath();
    ctx.arc(sxp, syp, s.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (isHolding) {
      const pct = Math.max(0, s.holdTimer / 15);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(sxp, syp, s.radius + 5, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
    } else if (s.captureProgress > 0 && !isLocked) {
      const pct = s.captureProgress / 100;
      ctx.strokeStyle = mySide === 'saldiran' ? '#fbbf24' : '#ef4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sxp, syp, s.radius + 5, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
    }

    // Flagpole & Pennant with ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(sxp + 3, syp + 2, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#18181b';
    ctx.fillRect(sxp - 1.5, syp - 22, 3, 24);
    ctx.fillStyle = ringColor;
    ctx.beginPath();
    ctx.moveTo(sxp + 1.5, syp - 22);
    ctx.lineTo(sxp + 20, syp - 15.5);
    ctx.lineTo(sxp + 1.5, syp - 9);
    ctx.closePath();
    ctx.fill();

    ctx.font = '600 10.5px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = isActive || isHolding ? '#f8fafc' : '#cbd5e1';
    ctx.fillText(`S${s.index + 1} · ${s.name}`, sxp, syp + s.radius + 15);

    if (isLocked) {
      ctx.fillStyle = '#4ade80';
      ctx.fillText('KALICI', sxp, syp - 28);
    } else if (isHolding) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(`KORU ${Math.ceil(s.holdTimer)}s`, sxp, syp - 28);
    } else if (isActive && (s.salCount > 0 || s.savCount > 0)) {
      ctx.fillStyle = '#fde68a';
      ctx.fillText(`S:${s.salCount} | D:${s.savCount}`, sxp, syp - 28);
    } else if (!isActive && !isLocked) {
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('SIRADA', sxp, syp - 28);
    }
  }

  // 4. Ground Units
  const groundUnits = state.units.filter((u) => UNIT_MAP[u.defId]?.category !== 'air');
  const airUnits = state.units.filter((u) => UNIT_MAP[u.defId]?.category === 'air');

  for (const u of groundUnits) {
    const def = UNIT_MAP[u.defId];
    if (!def) continue;
    const ux = toDisplayX(u.x);
    const uy = toDisplayY(u.y);
    if (ux < cameraX - 60 || ux > cameraX + VIEW_W + 60) continue;

    const isEnemy = u.side !== mySide;
    const ang = toDisplayAngle(u.angle);
    const tAng = toDisplayAngle(u.turretAngle);

    ctx.save();
    ctx.translate(ux, uy);

    if (!isLow) {
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.ellipse(3, 4.5, def.radius * 1.12, def.radius * 0.78, ang, 0, Math.PI * 2);
      ctx.fill();
    }

    if (def.category === 'soldier') {
      drawRealisticSoldier(ctx, def.id, def.beretColor || '#16a34a', isEnemy, ang, u.stride, u.hitFlash > 0.2, u.recoil);
    } else {
      drawRealisticVehicle(ctx, def.id, def.vehicleKind || 'tank', def.radius, isEnemy, ang, tAng, u.radarAngle, u.recoil, u.hitFlash > 0.2);
    }
    ctx.restore();

    if (def.category !== 'soldier' || u.hp < u.maxHp) {
      const bw = def.category === 'soldier' ? 20 : 40;
      const by = uy - def.radius - 11;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(ux - bw / 2, by, bw, 4);
      ctx.fillStyle = isEnemy ? '#ef4444' : '#4ade80';
      ctx.fillRect(ux - bw / 2, by, bw * Math.max(0, u.hp / u.maxHp), 4);
    }
  }

  // 5. Projectiles & Realistic Tracers
  for (const p of state.projectiles) {
    const px = toDisplayX(p.x);
    const py = toDisplayY(p.y);
    if (px < cameraX - 50 || px > cameraX + VIEW_W + 50) continue;
    const ptx = toDisplayX(p.tx);
    const pty = toDisplayY(p.ty);
    const ang = Math.atan2(pty - py, ptx - px);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    if (p.kind === 'bullet') {
      ctx.fillStyle = p.side === mySide ? 'rgba(254, 240, 138, 0.35)' : 'rgba(252, 165, 165, 0.35)';
      ctx.fillRect(-13, -1, 10, 2);
      ctx.fillStyle = p.side === mySide ? '#fef08a' : '#fca5a5';
      ctx.fillRect(-3, -1.1, 7, 2.2);
    } else if (p.kind === 'shell') {
      ctx.fillStyle = 'rgba(255, 224, 178, 0.42)';
      ctx.fillRect(-26, -2.5, 20, 5);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(7, 0);
      ctx.lineTo(-5, -2.8);
      ctx.lineTo(-5, 2.8);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.fillRect(-30, -2.4, 24, 4.8);
      ctx.fillStyle = p.kind === 'stinger' ? '#facc15' : '#fb923c';
      ctx.fillRect(-6, -2.6, 13, 5.2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-9, -1.8, 3, 3.6);
    }
    ctx.restore();
  }

  // 6. Distinct Realistic Fighter Jets Layer
  for (const u of airUnits) {
    const def = UNIT_MAP[u.defId];
    if (!def) continue;
    const ux = toDisplayX(u.x);
    const uy = toDisplayY(u.y);
    if (ux < cameraX - 120 || ux > cameraX + VIEW_W + 120) continue;
    const isEnemy = u.side !== mySide;
    const ang = toDisplayAngle(u.angle);
    drawRealisticJet(ctx, def.id, ux, uy, ang, isEnemy, u.hitFlash > 0.2, u.hp / u.maxHp, !isLow);
  }

  // 7. Layered Explosions, Shockwaves, Smoke & Reward Popups
  for (const fx of state.fx) {
    const fxp = toDisplayX(fx.x);
    const fyp = toDisplayY(fx.y);
    if (fxp < cameraX - 90 || fxp > cameraX + VIEW_W + 90) continue;
    const t = fx.age / fx.maxAge;
    const alpha = Math.max(0, 1 - t);

    if (fx.kind === 'explosion') {
      // Dark soot outer ring
      ctx.globalAlpha = alpha * 0.6;
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 4 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(fxp, fyp, fx.size * (0.65 + t * 1.15), 0, Math.PI * 2);
      ctx.stroke();

      // Shockwave ring
      ctx.globalAlpha = alpha * 0.45;
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(fxp, fyp, fx.size * (0.5 + t * 1.45), 0, Math.PI * 2);
      ctx.stroke();

      // Layered fireball
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.arc(fxp, fyp, fx.size * (0.48 + t * 0.8), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.arc(fxp, fyp, fx.size * (0.36 + t * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(fxp, fyp, fx.size * 0.4 * (1 - t * 0.65), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (fx.kind === 'muzzle') {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(fxp, fyp, fx.size * (1 - t * 0.45), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (fx.kind === 'smoke' && !isLow) {
      ctx.globalAlpha = alpha * 0.48;
      ctx.fillStyle = '#6b7280';
      ctx.beginPath();
      ctx.arc(fxp, fyp, fx.size * (0.5 + t * 0.9), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (fx.kind === 'floating_text' && fx.text) {
      if (!fx.side || fx.side === mySide) {
        ctx.globalAlpha = alpha;
        ctx.font = `700 ${fx.size}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.fillStyle = fx.color || '#fbbf24';
        ctx.fillText(fx.text, fxp, fyp - t * 24);
        ctx.globalAlpha = 1;
      }
    }
  }

  ctx.restore();
}

function drawRealisticSoldier(
  ctx: CanvasRenderingContext2D,
  defId: string,
  beretColor: string,
  isEnemy: boolean,
  angle: number,
  stride: number,
  flash: boolean,
  recoil: number
) {
  ctx.rotate(angle);
  const legSwing = Math.sin(stride) * 3.5;

  // Enemies remain strictly FULL RED as required; friendly troops use multi-tone tactical camo
  const uniformBase = flash ? '#fef08a' : isEnemy ? '#dc2626' : '#556944';
  const uniformCamo = isEnemy ? '#b91c1c' : '#3d4c31';
  const vestColor = isEnemy ? '#991b1b' : '#2d3527';
  const rigColor = isEnemy ? '#7f1d1d' : '#574e38';
  const beretCol = isEnemy ? '#ef4444' : beretColor;
  const rx = recoil * 2.4;

  // Combat Boots
  ctx.fillStyle = isEnemy ? '#450a0a' : '#18181b';
  ctx.fillRect(-3.8 + legSwing, -7.2, 7.2, 3.4);
  ctx.fillRect(-3.8 - legSwing, 3.8, 7.2, 3.4);

  // Field Pack + Canteen / Radio Whip
  ctx.fillStyle = rigColor;
  ctx.strokeStyle = '#0e130f';
  ctx.lineWidth = 1;
  ctx.fillRect(-10, -5, 6, 10);
  ctx.strokeRect(-10, -5, 6, 10);
  if (defId === 'akinci' || defId === 'antiucak') {
    ctx.strokeStyle = isEnemy ? '#fca5a5' : '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-8, -3.5);
    ctx.lineTo(-14, -7.5);
    ctx.stroke();
  }

  // Shoulders & Multi-Tone Camo Torso
  ctx.fillStyle = uniformBase;
  ctx.strokeStyle = isEnemy ? '#7f1d1d' : '#222c1b';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(-1, 0, 6.2, 9.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Camo patches on shoulders
  ctx.fillStyle = uniformCamo;
  ctx.fillRect(-3.5, -8, 4, 3);
  ctx.fillRect(-2, 5, 4.5, 3);

  // Plate Carrier + Magazine Pouches
  ctx.fillStyle = vestColor;
  ctx.fillRect(-4.6, -6.2, 9, 12.4);
  ctx.fillStyle = isEnemy ? '#7f1d1d' : '#4a4332';
  ctx.fillRect(1.5, -4.8, 2.2, 2.6);
  ctx.fillRect(1.5, -1.2, 2.2, 2.6);
  ctx.fillRect(1.5, 2.2, 2.2, 2.6);

  // Arms gripping weapon stock & forend
  ctx.fillStyle = uniformBase;
  ctx.beginPath();
  ctx.moveTo(0, -7.4);
  ctx.lineTo(8.5 - rx, -2);
  ctx.lineTo(7.4 - rx, 1.5);
  ctx.lineTo(-1, -3.8);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 7.4);
  ctx.lineTo(9.5 - rx, 2.2);
  ctx.lineTo(8.2 - rx, 5.5);
  ctx.lineTo(-1, 4.6);
  ctx.closePath();
  ctx.fill();

  // Class-Authentic Detailed Weapons
  if (defId === 'antitank') {
    ctx.fillStyle = isEnemy ? '#450a0a' : '#2f3d2f';
    ctx.fillRect(-10 - rx, 3.6, 30, 4.6);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(10 - rx, 3.8, 3.5, 4.2);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(18 - rx, 3.3, 2.5, 5.2);
  } else if (defId === 'antiucak') {
    ctx.fillStyle = isEnemy ? '#450a0a' : '#1e293b';
    ctx.fillRect(-9 - rx, 3.4, 29, 4.5);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(15 - rx, 2.7, 5.5, 5.8);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(18 - rx, 4.3, 2.2, 2.5);
  } else if (defId === 'zirhli_piyade') {
    // M249 Heavy Machine Gun + Drum + Bipod
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0.5 - rx, 1.1, 20, 3);
    ctx.fillStyle = '#475569';
    ctx.fillRect(7 - rx, 0.9, 6, 3.4);
    ctx.fillStyle = isEnemy ? '#7f1d1d' : '#4a5d3f';
    ctx.fillRect(3.5 - rx, 3.9, 6, 3.8);
  } else {
    // M4A1 / AR-57 / MPT-47 Assault Rifle + Optic
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(1.5 - rx, 1.3, 17, 2.4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(5 - rx, 0.9, 5, 3.1);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(15 - rx, 1.6, 4.5, 1.8);
  }

  // Head + Sculpted Beret with Crest
  ctx.fillStyle = isEnemy ? '#dc2626' : '#d6b291';
  ctx.beginPath();
  ctx.arc(0.9, 0, 4.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = beretCol;
  ctx.strokeStyle = '#0f1410';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(-0.3, -0.4, 5.3, 4.9, -0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (!isEnemy) {
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.beginPath();
    ctx.arc(2.7, -1.7, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRealisticVehicle(
  ctx: CanvasRenderingContext2D,
  defId: string,
  kind: string,
  radius: number,
  isEnemy: boolean,
  angle: number,
  turretAngle: number,
  radarAngle: number,
  recoil: number,
  flash: boolean
) {
  ctx.save();
  ctx.rotate(angle);
  const hw = radius * (defId === 'leopard2' ? 1.28 : 1.2);
  const hh = radius * 0.74;

  // Heavy Segmented Rubber-Padded Treads & Road Wheels
  ctx.fillStyle = '#111412';
  ctx.fillRect(-hw, -hh - 4, hw * 2, 7.2);
  ctx.fillRect(-hw, hh - 3.2, hw * 2, 7.2);
  ctx.fillStyle = '#2c322d';
  for (let tx = -hw + 2; tx < hw - 2; tx += 5) {
    ctx.fillRect(tx, -hh - 3.5, 2.5, 6.2);
    ctx.fillRect(tx, hh - 2.7, 2.5, 6.2);
  }

  // Armored Hull + Reactive Side Skirts (ERA)
  const hullCol = flash ? '#fef08a' : isEnemy ? '#dc2626' : defId === 'leopard2' ? '#495a42' : '#586a48';
  const hullDark = isEnemy ? '#7f1d1d' : '#263120';
  ctx.fillStyle = hullCol;
  ctx.strokeStyle = isEnemy ? '#450a0a' : '#182115';
  ctx.lineWidth = 2;
  ctx.fillRect(-hw + 1.5, -hh + 1.2, (hw - 1.5) * 2, (hh - 1.2) * 2);
  ctx.strokeRect(-hw + 1.5, -hh + 1.2, (hw - 1.5) * 2, (hh - 1.2) * 2);

  // Subtle Camo Pattern Blocks (Friendly only; Enemy stays FULL RED)
  if (!isEnemy) {
    ctx.fillStyle = '#3b4a33';
    ctx.fillRect(-hw * 0.35, -hh + 3, hw * 0.55, hh * 0.9);
    ctx.fillRect(hw * 0.1, 2, hw * 0.48, hh - 5);
  }

  // Side ERA Armor Skirt Blocks
  ctx.fillStyle = hullDark;
  for (let sx = -hw + 6; sx < hw - 10; sx += 9) {
    ctx.fillRect(sx, -hh + 1, 6.5, 3);
    ctx.fillRect(sx, hh - 4, 6.5, 3);
  }

  // Rear Engine Exhaust Deck & Louvers
  ctx.fillStyle = isEnemy ? '#7f1d1d' : '#232b1e';
  ctx.fillRect(-hw + 4, -hh + 5.5, 9, (hh - 5.5) * 2);
  ctx.fillStyle = '#0f1410';
  for (let ly = -hh + 7; ly < hh - 6; ly += 3.2) {
    ctx.fillRect(-hw + 5.5, ly, 6, 1.4);
  }

  // Headlights & Sloped Front Glacis Plate
  ctx.fillStyle = isEnemy ? '#ef4444' : '#6b805a';
  ctx.fillRect(hw - 11, -hh + 4, 7, (hh - 4) * 2);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(hw - 2.5, -hh + 5, 2, 3);
  ctx.fillRect(hw - 2.5, hh - 8, 2, 3);
  ctx.restore();

  // Turret / AA Radar Assembly
  ctx.rotate(turretAngle);
  const rec = recoil * 5;

  if (kind === 'aa_apc') {
    ctx.fillStyle = isEnemy ? '#b91c1c' : '#3a4636';
    ctx.strokeStyle = isEnemy ? '#fecaca' : '#eab308';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Twin Surface-to-Air Missile Pods
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(2, -9.5, 17, 4);
    ctx.fillRect(2, 5.5, 17, 4);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(16, -9, 3, 3);
    ctx.fillRect(16, 6, 3, 3);

    // Spinning Search Radar Bar
    ctx.rotate(radarAngle);
    ctx.strokeStyle = isEnemy ? '#fca5a5' : '#fde047';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
  } else {
    // Faceted Composite MBT Turret with Wedge Front (Altay / Leopard 2)
    ctx.fillStyle = isEnemy ? '#991b1b' : '#404f37';
    ctx.strokeStyle = isEnemy ? '#450a0a' : '#161e14';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(13, -5);
    ctx.lineTo(15.5, 0);
    ctx.lineTo(13, 5);
    ctx.lineTo(-4, 10);
    ctx.lineTo(-13, 7);
    ctx.lineTo(-13, -7);
    ctx.lineTo(-4, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Smoke Grenade Dischargers (Left/Right cheeks)
    ctx.fillStyle = '#18181b';
    ctx.fillRect(6, -10.2, 4, 2.5);
    ctx.fillRect(6, 7.7, 4, 2.5);

    // Commander Hatch + Sight Optics + Coaxial MG
    ctx.fillStyle = isEnemy ? '#dc2626' : '#2a3524';
    ctx.beginPath();
    ctx.arc(-3.5, -3.5, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f1410';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(4.5, -5.2, 2.6, 2.2);

    // Main Cannon Barrel + Bore Evacuator + Thermal Sleeve + Muzzle Reference
    const barrelLen = kind === 'light_tank' ? 21 : defId === 'leopard2' ? 32 : 28;
    ctx.fillStyle = isEnemy ? '#450a0a' : '#1f281d';
    ctx.fillRect(9 - rec, -2.5, barrelLen, 5);
    ctx.fillStyle = '#334155';
    ctx.fillRect(17 - rec, -3.4, 7, 6.8);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(9 + barrelLen - 3 - rec, -2.9, 3, 5.8);
  }
}

function drawRealisticJet(
  ctx: CanvasRenderingContext2D,
  defId: string,
  ux: number,
  uy: number,
  ang: number,
  isEnemy: boolean,
  flash: boolean,
  hpRatio: number,
  showShadow: boolean
) {
  if (showShadow) {
    ctx.save();
    ctx.translate(ux + 32, uy + 36);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath();
    ctx.moveTo(31, 0);
    ctx.lineTo(-15, -23);
    ctx.lineTo(-9, 0);
    ctx.lineTo(-15, 23);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(ux, uy);
  ctx.rotate(ang);

  // Subtle wingtip vapor contrails
  if (showShadow) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-14, -22);
    ctx.lineTo(-42, -22);
    ctx.moveTo(-14, 22);
    ctx.lineTo(-42, 22);
    ctx.stroke();
  }

  // Twin/Single Afterburner Plumes
  const flicker = 9 + Math.random() * 9;
  const isSingleEngine = defId === 'f16' || defId === 'f35';
  ctx.fillStyle = '#f97316';
  if (isSingleEngine) {
    ctx.beginPath();
    ctx.moveTo(-21, -3.5);
    ctx.lineTo(-21 - flicker * 1.6, 0);
    ctx.lineTo(-21, 3.5);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-26, -1.6, 6, 3.2);
  } else {
    ctx.beginPath();
    ctx.moveTo(-20, -5);
    ctx.lineTo(-20 - flicker * 1.5, -2.8);
    ctx.lineTo(-20, -0.6);
    ctx.moveTo(-20, 0.6);
    ctx.lineTo(-20 - flicker * 1.5, 2.8);
    ctx.lineTo(-20, 5);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-26, -3.6, 6, 2);
    ctx.fillRect(-26, 1.6, 6, 2);
  }

  // Airframe color (Friendly slate/stealth tones; Enemy strictly FULL RED!)
  const bodyColor = flash
    ? '#fef08a'
    : isEnemy
      ? '#dc2626'
      : defId === 'kaan'
        ? '#475569'
        : defId === 'f35'
          ? '#3b424c'
          : defId === 'f4'
            ? '#6b7280'
            : '#64748b';
  const strokeColor = isEnemy ? '#7f1d1d' : '#0f172a';

  ctx.fillStyle = bodyColor;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  if (defId === 'kaan' || defId === 'f35') {
    // 5th-Gen Stealth Diamond/Trapezoidal Planform
    ctx.moveTo(31, 0);
    ctx.lineTo(12, -6.5);
    ctx.lineTo(-4, -23.5);
    ctx.lineTo(-13, -21);
    ctx.lineTo(-9, -8);
    ctx.lineTo(-20, -12.5);
    ctx.lineTo(-23, -4);
    ctx.lineTo(-21, 0);
    ctx.lineTo(-23, 4);
    ctx.lineTo(-20, 12.5);
    ctx.lineTo(-9, 8);
    ctx.lineTo(-13, 21);
    ctx.lineTo(-4, 23.5);
    ctx.lineTo(12, 6.5);
  } else if (defId === 'f4') {
    // Swept-Wing Heavy Twin-Engine Phantom
    ctx.moveTo(28, 0);
    ctx.lineTo(11, -5.8);
    ctx.lineTo(-7, -21);
    ctx.lineTo(-15, -18);
    ctx.lineTo(-10, -7);
    ctx.lineTo(-21, -13);
    ctx.lineTo(-22, -4);
    ctx.lineTo(-20, 0);
    ctx.lineTo(-22, 4);
    ctx.lineTo(-21, 13);
    ctx.lineTo(-10, 7);
    ctx.lineTo(-15, 18);
    ctx.lineTo(-7, 21);
    ctx.lineTo(11, 5.8);
  } else {
    // Classic Agile F-16 Fighting Falcon
    ctx.moveTo(29, 0);
    ctx.lineTo(9, -4.8);
    ctx.lineTo(-5, -22);
    ctx.lineTo(-11, -21);
    ctx.lineTo(-7, -5.5);
    ctx.lineTo(-18, -11.5);
    ctx.lineTo(-21, -3);
    ctx.lineTo(-21, 3);
    ctx.lineTo(-18, 11.5);
    ctx.lineTo(-7, 5.5);
    ctx.lineTo(-11, 21);
    ctx.lineTo(-5, 22);
    ctx.lineTo(9, 4.8);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Panel / Spine shading line
  ctx.strokeStyle = isEnemy ? '#991b1b' : 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-18, 0);
  ctx.lineTo(22, 0);
  ctx.stroke();

  // Wingtip Air-to-Air Missiles
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(-13, -23.2, 13, 1.9);
  ctx.fillRect(-13, 21.3, 13, 1.9);

  // Bubble Canopy with Specular Glint
  ctx.fillStyle = isEnemy ? '#fca5a5' : defId === 'f35' ? '#d9a441' : '#7dd3fc';
  ctx.beginPath();
  ctx.ellipse(11, 0, 6.8, 2.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.ellipse(12.5, -0.7, 2.8, 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const bw = 44;
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(ux - bw / 2, uy - 31, bw, 4);
  ctx.fillStyle = isEnemy ? '#ef4444' : '#38bdf8';
  ctx.fillRect(ux - bw / 2, uy - 31, bw * Math.max(0, hpRatio), 4);
}

