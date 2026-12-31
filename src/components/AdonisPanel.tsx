import { useEffect, useRef, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  FlaskConical,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Swords,
  Trash2,
} from 'lucide-react';
import {
  ATTACKER_HQ_X,
  ATTACKER_HQ_Y,
  MAP_BY_ID,
  UNIT_MAP,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type AdonisIncident,
  type AdonisIncidentDetail,
  type AdonisReplayFrame,
} from '../game/data.ts';
import {
  apiAdminRunAdonisTest,
  apiStaffDeleteAdonis,
  apiStaffGetAdonisDetail,
  apiStaffReviewAdonis,
  assetUrl,
} from '../game/api.ts';

interface AdonisPanelProps {
  token: string;
  isAdmin: boolean;
  incidents: AdonisIncident[];
  onRefresh: () => Promise<void>;
  notify: (ok: boolean, text: string) => void;
  onStartCheatTestMatch?: () => void;
}

const replayImgCache = new Map<string, HTMLImageElement>();

function getMapImg(src: string): HTMLImageElement | null {
  if (typeof Image === 'undefined' || !src) return null;
  const resolved = assetUrl(src);
  let img = replayImgCache.get(resolved);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = resolved;
    replayImgCache.set(resolved, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function AdonisPanel({
  token,
  isAdmin,
  incidents,
  onRefresh,
  notify,
  onStartCheatTestMatch,
}: AdonisPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(incidents[0]?.id ?? null);
  const [detail, setDetail] = useState<AdonisIncidentDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [testTargetMode, setTestTargetMode] = useState<'test_player' | 'admin'>('test_player');
  const [runningTest, setRunningTest] = useState(false);
  const [autoPlayNextId, setAutoPlayNextId] = useState<string | null>(null);

  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!selectedId && incidents.length > 0) {
      setSelectedId(incidents[0].id);
    } else if (selectedId && !incidents.some((i) => i.id === selectedId)) {
      setSelectedId(incidents[0]?.id ?? null);
    }
  }, [incidents, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    setPlaying(false);
    setFrameIndex(0);
    apiStaffGetAdonisDetail(token, selectedId)
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
          setFrameIndex(0);
          if (autoPlayNextId && autoPlayNextId === res.id && res.replay.length > 1) {
            setPlaying(true);
            setAutoPlayNextId(null);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) notify(false, err instanceof Error ? err.message : 'Tekrar yüklenemedi.');
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, selectedId, autoPlayNextId]);

  useEffect(() => {
    if (!playing || !detail || detail.replay.length <= 1) return;
    const stepMs = Math.max(120, Math.round(700 / speed));
    const id = window.setInterval(() => {
      setFrameIndex((prev) => {
        if (prev + 1 >= detail.replay.length) {
          setPlaying(false);
          return detail.replay.length - 1;
        }
        return prev + 1;
      });
    }, stepMs);
    return () => window.clearInterval(id);
  }, [playing, speed, detail]);

  const activeFrame: AdonisReplayFrame | null =
    detail && detail.replay.length > 0
      ? detail.replay[Math.min(frameIndex, detail.replay.length - 1)]
      : null;

  // Draw battlefield replay snapshot
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !detail) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const sx = w / WORLD_WIDTH;
    const sy = h / WORLD_HEIGHT;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#141914';
    ctx.fillRect(0, 0, w, h);

    const mapDef = MAP_BY_ID[detail.mapId] ?? MAP_BY_ID.kuzey_irak;
    const img = getMapImg(mapDef.topdownImage);
    if (img) {
      ctx.drawImage(img, 0, 0, w * 0.5, h);
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, w * 0.5, h);
      ctx.restore();
      ctx.fillStyle = 'rgba(8, 12, 9, 0.28)';
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle grid
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= w; x += w / 11) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    // HQ marker
    const hqX = ATTACKER_HQ_X * sx;
    const hqY = ATTACKER_HQ_Y * sy;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hqX, hqY, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('HQ', hqX, hqY + 3);

    if (!activeFrame) return;

    // Sectors
    for (const sec of activeFrame.sectors) {
      const px = sec.x * sx;
      const py = sec.y * sy;
      ctx.beginPath();
      ctx.arc(px, py, 26, 0, Math.PI * 2);
      ctx.fillStyle =
        sec.status === 'attacker_locked'
          ? 'rgba(16, 185, 129, 0.26)'
          : sec.status === 'attacker_holding'
            ? 'rgba(245, 158, 11, 0.26)'
            : 'rgba(239, 68, 68, 0.22)';
      ctx.fill();
      ctx.strokeStyle =
        sec.status === 'attacker_locked'
          ? '#10b981'
          : sec.status === 'attacker_holding'
            ? '#f59e0b'
            : '#ef4444';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`S${sec.index + 1}`, px, py - 30);
    }

    // Units
    for (const u of activeFrame.units) {
      const px = u.x * sx;
      const py = u.y * sy;
      const def = UNIT_MAP[u.defId];
      const isAir = def?.category === 'air';
      const isVeh = def?.category === 'ground_vehicle';
      const r = isAir ? 6.5 : isVeh ? 6 : 4;
      const isSuspectSide = u.side === detail.side;

      ctx.beginPath();
      if (isAir) {
        ctx.moveTo(px + r + 2, py);
        ctx.lineTo(px - r, py - r);
        ctx.lineTo(px - r, py + r);
        ctx.closePath();
      } else if (isVeh) {
        ctx.rect(px - r, py - r * 0.75, r * 2, r * 1.5);
      } else {
        ctx.arc(px, py, r, 0, Math.PI * 2);
      }
      ctx.fillStyle = isSuspectSide ? '#38bdf8' : '#ef4444';
      ctx.fill();
      ctx.strokeStyle = '#090c09';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Tiny HP bar
      const hpPct = Math.max(0, Math.min(1, u.hp / Math.max(1, u.maxHp)));
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(px - 6, py - r - 5, 12, 2.5);
      ctx.fillStyle = hpPct > 0.5 ? '#22c55e' : hpPct > 0.25 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(px - 6, py - r - 5, 12 * hpPct, 2.5);
    }
  }, [detail, activeFrame]);

  const handleReview = async (decision: 'clean' | 'perm_banned') => {
    if (!detail || busyAction) return;
    setBusyAction(true);
    try {
      const updated = await apiStaffReviewAdonis(token, detail.id, decision);
      setDetail((prev) => (prev ? { ...prev, ...updated } : null));
      await onRefresh();
      notify(
        true,
        decision === 'clean'
          ? `${detail.username} temiz olarak işaretlendi (Adonis oto banı kaldırıldı).`
          : `${detail.username} kalıcı olarak yasaklandı.`
      );
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'İşlem başarısız.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!isAdmin || busyAction) return;
    setBusyAction(true);
    try {
      await apiStaffDeleteAdonis(token, id);
      await onRefresh();
      notify(true, 'Adonis kaydı silindi.');
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'Silinemedi.');
    } finally {
      setBusyAction(false);
    }
  };

  const formatDuration = (t: number) => {
    const mins = Math.floor(t / 60);
    const secs = String(Math.floor(t % 60)).padStart(2, '0');
    return `${mins}:${secs}`;
  };

  const handleRunAdonisTest = async (cheatType: 'mass_spawn' | 'mass_kill' | 'cooldown_bypass') => {
    if (!isAdmin || runningTest) return;
    setRunningTest(true);
    try {
      const res = await apiAdminRunAdonisTest(token, {
        cheatType,
        targetMode: testTargetMode,
      });
      await onRefresh();
      setAutoPlayNextId(res.incident.id);
      setSelectedId(res.incident.id);
      notify(true, res.message);
    } catch (err) {
      notify(false, err instanceof Error ? err.message : 'Adonis testi başarısız.');
    } finally {
      setRunningTest(false);
    }
  };

  return (
    <div className="space-y-4">
      {isAdmin && (
        <div className="border border-amber-500/50 bg-[#171b13] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2b3428] pb-2.5">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-amber-400" />
              <div>
                <h3 className="font-display text-lg font-bold tracking-wide text-amber-300 leading-none">
                  Adonis Güvenlik Sistemi Testi (Hileli Test Alanı)
                </h3>
                <p className="mt-1 text-[11px] text-[#a6b4a1]">
                  Sistemin hileyi yakaladığını, maç tekrarını kaydettiğini ve oto banı uyguladığını buradan test et.
                </p>
              </div>
            </div>

            {onStartCheatTestMatch && (
              <button
                type="button"
                onClick={onStartCheatTestMatch}
                className="flex items-center gap-1.5 bg-amber-600 px-3.5 py-2 text-xs font-bold text-[#111510] hover:bg-amber-500 whitespace-nowrap"
              >
                <Swords className="h-3.5 w-3.5" />
                <span>Hileli Test Maçına Gir</span>
              </button>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-[#9fb09a] text-[11px]">Test Hedefi:</span>
              <button
                type="button"
                onClick={() => setTestTargetMode('test_player')}
                className={`border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  testTargetMode === 'test_player'
                    ? 'border-amber-400 bg-amber-950/50 text-amber-200'
                    : 'border-[#2f3b31] bg-[#101511] text-[#9fb09a] hover:text-white'
                }`}
              >
                Test Oyuncusu (1 Hafta Oto Ban)
              </button>
              <button
                type="button"
                onClick={() => setTestTargetMode('admin')}
                className={`border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  testTargetMode === 'admin'
                    ? 'border-sky-400 bg-sky-950/50 text-sky-200'
                    : 'border-[#2f3b31] bg-[#101511] text-[#9fb09a] hover:text-white'
                }`}
              >
                Admin (Ban Koruması Testi)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={runningTest}
                onClick={() => handleRunAdonisTest('mass_spawn')}
                className="border border-red-500/60 bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-900/60 disabled:opacity-50 whitespace-nowrap"
              >
                {runningTest ? 'Test Ediliyor...' : 'Hile Testi: Toplu Karakter Bas'}
              </button>
              <button
                type="button"
                disabled={runningTest}
                onClick={() => handleRunAdonisTest('mass_kill')}
                className="border border-red-500/60 bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-900/60 disabled:opacity-50 whitespace-nowrap"
              >
                Hile Testi: Hepsini Öldür
              </button>
              <button
                type="button"
                disabled={runningTest}
                onClick={() => handleRunAdonisTest('cooldown_bypass')}
                className="border border-amber-500/60 bg-amber-950/40 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-900/60 disabled:opacity-50 whitespace-nowrap"
              >
                Hile Testi: Süre / Para Aşımı
              </button>
            </div>
          </div>
        </div>
      )}

    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      {/* Left: Incident Log List */}
      <div className="space-y-2 lg:col-span-2 max-h-[calc(95vh-9.5rem)] overflow-y-auto pr-1">
        <div className="flex items-center justify-between border border-[#2c362e] bg-[#161e17] px-3 py-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-red-400" />
            <span className="font-display text-lg font-bold text-red-300">
              Adonis Güvenlik Kayıtları
            </span>
          </div>
          <span className="font-mono text-[11px] text-[#9fb09a] tabular-nums">
            {incidents.length} kayıt
          </span>
        </div>

        {incidents.length === 0 ? (
          <div className="border border-[#2c362e] bg-[#141a15] p-5 text-center text-xs text-[#8d9d89]">
            Henüz Adonis tarafından algılanan bir hile kaydı yok. Toplu karakter basma veya toplu öldürme algılandığında otomatik olarak buraya ve maç tekrarıyla birlikte düşer.
          </div>
        ) : (
          incidents.map((inc) => {
            const active = selectedId === inc.id;
            const statusBadge =
              inc.status === 'clean'
                ? { text: 'TEMİZ', cls: 'text-emerald-300 border-emerald-500/50 bg-emerald-950/50' }
                : inc.status === 'perm_banned'
                  ? { text: 'KALICI BAN', cls: 'text-red-300 border-red-500/50 bg-red-950/50' }
                  : { text: 'İNCELEMEDE', cls: 'text-amber-300 border-amber-500/50 bg-amber-950/50' };

            return (
              <button
                type="button"
                key={inc.id}
                onClick={() => setSelectedId(inc.id)}
                className={`w-full text-left border p-3 transition-colors ${
                  active
                    ? 'border-amber-500 bg-[#1a2016]'
                    : 'border-[#2c362e] bg-[#141a15] hover:border-[#425245]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-lg font-bold text-[#f2f4ef]">
                    {inc.username}
                  </span>
                  <span className={`border px-1.5 py-0.5 font-mono text-[9px] font-bold ${statusBadge.cls}`}>
                    {statusBadge.text}
                  </span>
                </div>
                <div className="mt-1 text-xs font-medium text-red-300">{inc.reasonText}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#8fa08b]">
                  <span>{MAP_BY_ID[inc.mapId]?.name || inc.mapId}</span>
                  <span>·</span>
                  <span>{inc.frameCount} kare</span>
                  {inc.autoBanned ? (
                    <span className="text-amber-400">· Oto Ban: 1 Hafta</span>
                  ) : inc.username.toLowerCase() === 'mustafafrizcthe1' ? (
                    <span className="text-sky-400">· Admin Korundu</span>
                  ) : null}
                </div>
                <div className="mt-1 font-mono text-[10px] text-[#6d7c6b]">
                  {new Date(inc.createdAt).toLocaleString('tr-TR')}
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Right: Match Replay & Action Controls */}
      <div className="border border-[#2c362e] bg-[#141a15] p-4 lg:col-span-3 flex flex-col gap-3 h-fit">
        {!selectedId ? (
          <div className="py-16 text-center text-sm text-[#8d9d89]">
            Maç tekrarını izlemek ve karar vermek için soldan bir kayıt seç.
          </div>
        ) : loadingDetail || !detail ? (
          <div className="py-16 text-center text-sm text-[#9fb09a]">
            Maç tekrarı yükleniyor...
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#273129] pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-2xl font-bold text-white">
                    {detail.username}
                  </h3>
                  {detail.username.toLowerCase() === 'mustafafrizcthe1' && (
                    <span className="font-mono text-[10px] font-bold text-amber-400">
                      [ADMIN · BANLANAMAZ]
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-sky-300">
                    {detail.mode === 'mp' ? 'Çevrimiçi Maç' : 'Bot Maçı'} · {MAP_BY_ID[detail.mapId]?.name || detail.mapId}
                  </span>
                </div>
                <p className="mt-0.5 text-xs font-semibold text-red-300">{detail.reasonText}</p>
                {detail.details && <p className="mt-0.5 text-[11px] text-[#9fb09a]">{detail.details}</p>}
                {detail.autoBanUntil && detail.status === 'pending' && (
                  <p className="mt-1 font-mono text-[10px] text-amber-300">
                    Oto Ban Bitiş: {new Date(detail.autoBanUntil).toLocaleString('tr-TR')}
                  </p>
                )}
                {detail.reviewedBy && (
                  <p className="mt-1 font-mono text-[10px] text-emerald-400">
                    Karar Veren: {detail.reviewedBy} ({detail.status === 'clean' ? 'Temiz' : 'Kalıcı Ban'})
                    {detail.reviewedAt ? ` · ${new Date(detail.reviewedAt).toLocaleString('tr-TR')}` : ''}
                  </p>
                )}
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => handleDelete(detail.id)}
                  disabled={busyAction}
                  className="p-1.5 text-red-400 hover:bg-red-950/40"
                  title="Kaydı sil"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Replay Canvas */}
            <div className="relative overflow-hidden border border-[#313d33] bg-[#0b0f0c]">
              <canvas
                ref={canvasRef}
                width={880}
                height={256}
                className="block w-full h-auto"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0f1410]/95 border-t border-[#273129] px-3 py-1.5 font-mono text-[10px] text-[#b8c4b4]">
                <span>
                  Mavi: Şüpheli ({detail.side === 'saldiran' ? 'Saldıran' : 'Savunan'}) · Kırmızı: Rakip
                </span>
                {activeFrame && (
                  <span className="tabular-nums text-amber-300">
                    Süre: {formatDuration(activeFrame.t)} · Güç: {activeFrame.attackerPower} · HQ: {activeFrame.attackerHqHp} · Birim: {activeFrame.units.length}
                  </span>
                )}
              </div>
            </div>

            {/* Playback Controls */}
            {detail.replay.length > 0 ? (
              <div className="space-y-2 border border-[#273129] bg-[#0e130f] p-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (frameIndex >= detail.replay.length - 1) setFrameIndex(0);
                      setPlaying((p) => !p);
                    }}
                    className="flex h-8 w-8 items-center justify-center bg-amber-600 text-[#111510] hover:bg-amber-500"
                    title={playing ? 'Duraklat' : 'Oynat'}
                  >
                    {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setFrameIndex(0);
                    }}
                    className="flex h-8 w-8 items-center justify-center border border-[#344036] text-[#cbd5c8] hover:text-white"
                    title="Başa sar"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, detail.replay.length - 1)}
                    value={frameIndex}
                    onChange={(e) => {
                      setPlaying(false);
                      setFrameIndex(Number(e.target.value));
                    }}
                    className="flex-1 accent-amber-500"
                  />
                  <span className="font-mono text-[11px] tabular-nums text-[#9fb09a] w-14 text-right">
                    {frameIndex + 1}/{detail.replay.length}
                  </span>
                  <div className="flex items-center gap-1">
                    {([1, 2, 4] as const).map((sp) => (
                      <button
                        type="button"
                        key={sp}
                        onClick={() => setSpeed(sp)}
                        className={`px-1.5 py-0.5 font-mono text-[10px] border ${
                          speed === sp
                            ? 'border-amber-500 bg-amber-600 text-[#111510]'
                            : 'border-[#344036] text-[#9fb09a]'
                        }`}
                      >
                        {sp}x
                      </button>
                    ))}
                  </div>
                </div>
                {activeFrame?.events && activeFrame.events.length > 0 && (
                  <div className="text-[11px] font-mono text-amber-200">
                    Olay: {activeFrame.events.join(' · ')}
                  </div>
                )}
              </div>
            ) : (
              <div className="border border-[#273129] bg-[#0e130f] p-3 text-xs text-[#8d9d89]">
                Bu kayıt için replay karesi bulunamadı.
              </div>
            )}

            {/* Two Review Decision Buttons: Clean / Permanent Ban */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 pt-1">
              <button
                type="button"
                disabled={busyAction}
                onClick={() => handleReview('clean')}
                className="flex items-center justify-center gap-2 bg-emerald-700 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Temiz (Oto Banı Kaldır)</span>
              </button>
              <button
                type="button"
                disabled={busyAction || detail.username.toLowerCase() === 'mustafafrizcthe1'}
                onClick={() => handleReview('perm_banned')}
                className="flex items-center justify-center gap-2 bg-red-700 py-2.5 text-sm font-bold text-white hover:bg-red-600 disabled:opacity-40"
                title={
                  detail.username.toLowerCase() === 'mustafafrizcthe1'
                    ? 'Admin hesabı yasaklanamaz'
                    : 'Kalıcı ban uygula'
                }
              >
                <Ban className="h-4 w-4" />
                <span>Kalıcı Ban</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
    </div>
  );
}
