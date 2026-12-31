import { useEffect, useRef, useState } from 'react';
import { COMMANDER_MAP, MAP_BY_ID, MAX_ATTACKER_POWER, type MapId, type Side } from '../game/data.ts';

const BOOT_LOADING_MS = 12000;
const MATCH_LOADING_MS = 12000;

export function BootLoadingScreen({ onDone }: { onDone: () => void }) {
  const [progress, setProgress] = useState(0);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const start = Date.now();
    let doneTimer: number | null = null;
    const id = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / BOOT_LOADING_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(id);
        doneTimer = window.setTimeout(() => onDoneRef.current(), 180);
      }
    }, 60);
    return () => {
      window.clearInterval(id);
      if (doneTimer !== null) window.clearTimeout(doneTimer);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#0c100d] text-[#eef1ec]">
      {/* Subtle tactical grid lines */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(201,162,75,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(201,162,75,0.12) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        <p className="font-mono text-xs tracking-[0.28em] text-amber-400/90 uppercase">
          2D Taktik Komuta
        </p>
        <h1 className="font-display mt-3 text-5xl font-bold tracking-wide text-[#f4f5f0] sm:text-7xl">
          Sancak Cephesi
        </h1>
        <p className="mt-4 text-base font-medium text-[#b7c0b3]">
          Oyun Yükleniyor...
        </p>

        {/* Progress Bar */}
        <div className="mt-6 h-1.5 w-72 overflow-hidden bg-[#1e261f] sm:w-96">
          <div
            className="h-full bg-amber-500 transition-[width] duration-75"
            style={{ width: `${progress}%` }}
          />
        </div>
        <span className="mt-2 font-mono text-xs tabular-nums text-[#8e9a8a]">
          %{Math.round(progress)}
        </span>
      </div>

      {/* Ground track strip + Animated Tank driving across bottom */}
      <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-32 border-t border-[#2d362e] bg-gradient-to-t from-[#161c17] to-[#111612]">
        <div className="animate-tank-drive absolute bottom-5 left-0 flex items-end">
          {/* Dust puffs behind tracks */}
          <div className="animate-dust-1 mr-[-14px] mb-1 h-5 w-5 rounded-full bg-[#8f856b]/45 blur-[2px]" />
          <div className="animate-dust-2 mr-[-10px] mb-2 h-6 w-6 rounded-full bg-[#9d9174]/40 blur-[3px]" />
          <div className="animate-dust-3 mr-[-16px] mb-0.5 h-4 w-4 rounded-full bg-[#7c735c]/45 blur-[2px]" />

          {/* Detailed Side-Profile Altay Tank */}
          <svg
            className="animate-tank-bob"
            width="220"
            height="84"
            viewBox="0 0 220 84"
            fill="none"
            aria-label="Geçen tank animasyonu"
          >
            {/* Long 120mm Barrel */}
            <rect x="128" y="25" width="84" height="5.5" rx="2" fill="#4f5f46" stroke="#1e261c" strokeWidth="1.5" />
            <rect x="166" y="23.5" width="14" height="8.5" rx="1.5" fill="#3a4633" />
            <rect x="206" y="24" width="8" height="7.5" rx="1" fill="#2c3527" />

            {/* Turret */}
            <path d="M58 39L70 21H124L142 30L138 39H58Z" fill="#5e7052" stroke="#1e261c" strokeWidth="2" strokeLinejoin="round" />
            <rect x="78" y="16" width="18" height="5" rx="1.5" fill="#3f4c38" />
            <line x1="69" y1="21" x2="64" y2="2" stroke="#1e261c" strokeWidth="1.6" />
            <circle cx="104" cy="29" r="3.5" fill="#c9a24b" />

            {/* Hull */}
            <path d="M18 52L34 39H148L174 52L166 59H24L18 52Z" fill="#4c5c42" stroke="#1b2219" strokeWidth="2" strokeLinejoin="round" />
            <rect x="44" y="42" width="102" height="6" rx="1" fill="#3d4b35" />

            {/* Track Skirt & Treads */}
            <rect x="22" y="55" width="146" height="22" rx="11" fill="#222723" stroke="#121613" strokeWidth="2.5" />
            {/* Rolling Road Wheels */}
            {[38, 60, 82, 104, 126, 148].map((cx) => (
              <g key={cx} className="animate-track-wheel">
                <circle cx={cx} cy="66" r="7.5" fill="#3e473f" stroke="#141815" strokeWidth="1.8" />
                <line x1={cx - 5} y1="66" x2={cx + 5} y2="66" stroke="#1c221d" strokeWidth="1.5" />
                <line x1={cx} y1="61" x2={cx} y2="71" stroke="#1c221d" strokeWidth="1.5" />
              </g>
            ))}
          </svg>
        </div>

        {/* Road dashed line */}
        <div className="absolute right-0 bottom-4 left-0 h-1 bg-[#2e3529]" />
      </div>
    </div>
  );
}

export function MatchLoadingScreen({
  mapId,
  commanderId,
  side,
  opponentLabel,
  onDone,
}: {
  mapId: MapId;
  commanderId: string;
  side: Side;
  opponentLabel: string;
  onDone: () => void;
}) {
  const mapDef = MAP_BY_ID[mapId];
  const commander = COMMANDER_MAP[commanderId];
  const [progress, setProgress] = useState(0);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const start = Date.now();
    let doneTimer: number | null = null;
    const id = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / MATCH_LOADING_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(id);
        doneTimer = window.setTimeout(() => onDoneRef.current(), 180);
      }
    }, 60);
    return () => {
      window.clearInterval(id);
      if (doneTimer !== null) window.clearTimeout(doneTimer);
    };
  }, []);

  const remainingSec = Math.max(0, Math.ceil(((100 - progress) / 100) * (MATCH_LOADING_MS / 1000)));

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#0b1116] text-[#eef1ec]">
      {/* Subtle altitude horizon gradient */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0b1116] via-[#13202c] to-[#1a1f1b]" />

      {/* Contrail streak across mid screen */}
      <div className="animate-contrail pointer-events-none absolute top-[43%] left-0 h-[3px] w-full bg-gradient-to-r from-transparent via-amber-200/70 to-transparent" />

      {/* Jet Flying Across Screen */}
      <div className="animate-jet-fly pointer-events-none absolute top-[38%] left-0 flex items-center">
        {/* Afterburner Flame */}
        <div className="animate-afterburner mr-[-12px] h-6 w-28 rounded-l-full bg-gradient-to-l from-amber-300 via-orange-500 to-transparent blur-[2px]" />
        <svg width="260" height="80" viewBox="0 0 260 80" fill="none" aria-label="Geçen savaş uçağı animasyonu">
          {/* Tail Fin */}
          <path d="M28 40L12 10H28L56 40H28Z" fill="#475569" stroke="#1e293b" strokeWidth="1.8" />
          {/* Main Fuselage */}
          <path d="M20 44L48 34H172L248 44L198 52H26L20 44Z" fill="#64748b" stroke="#0f172a" strokeWidth="2" strokeLinejoin="round" />
          {/* Swept Wing */}
          <path d="M98 44L62 66H92L152 46L98 44Z" fill="#475569" stroke="#0f172a" strokeWidth="1.8" />
          {/* Cockpit Canopy */}
          <path d="M150 36C166 26 196 29 212 39L166 40L150 36Z" fill="#7dd3fc" fillOpacity="0.72" stroke="#1e293b" strokeWidth="1.4" />
          {/* Wingtip Missile */}
          <rect x="64" y="64" width="38" height="3.2" rx="1" fill="#e2e8f0" />
          {/* Emblem */}
          <circle cx="118" cy="43" r="4" fill="#dc2626" />
          <circle cx="118" cy="43" r="2.2" fill="#f8fafc" />
          {/* Nozzle */}
          <rect x="14" y="39" width="12" height="10" rx="2" fill="#1e293b" />
        </svg>
      </div>

      <div className="relative z-10 mt-36 flex flex-col items-center px-6 text-center">
        <p className="font-mono text-xs tracking-[0.26em] text-amber-400 uppercase">
          Cepheye İntikal
        </p>
        <h2 className="font-display mt-2 text-4xl font-bold tracking-wide text-white sm:text-5xl">
          {mapDef.name}
        </h2>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 text-sm text-[#cbd5e1]">
          <span>{commander.fullName}</span>
          <span aria-hidden="true">·</span>
          <span>{side === 'saldiran' ? `Saldıran Taraf (${MAX_ATTACKER_POWER} Güç)` : 'Savunan Taraf'}</span>
          <span aria-hidden="true">·</span>
          <span>Rakip: {opponentLabel}</span>
        </div>
        <div className="mt-5 h-1.5 w-72 overflow-hidden bg-[#1b2733] sm:w-96">
          <div
            className="h-full bg-amber-500 transition-[width] duration-75"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mt-2.5 font-mono text-xs tabular-nums text-[#94a3b8]">
          Savaş uçağı destek hattı hazırlanıyor... %{Math.round(progress)} · {remainingSec} sn
        </p>
      </div>
    </div>
  );
}

const EXIT_LOADING_MS = 5500;

export function ExitLoadingScreen({
  reason,
  onDone,
}: {
  reason: 'match_end' | 'match_exit';
  onDone: () => void;
}) {
  const [progress, setProgress] = useState(0);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const start = Date.now();
    let doneTimer: number | null = null;
    const id = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - start) / EXIT_LOADING_MS) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(id);
        doneTimer = window.setTimeout(() => onDoneRef.current(), 160);
      }
    }, 50);
    return () => {
      window.clearInterval(id);
      if (doneTimer !== null) window.clearTimeout(doneTimer);
    };
  }, []);

  const title = reason === 'match_end' ? 'Maç Tamamlandı' : 'Cepheden Çıkılıyor';
  const subtitle =
    reason === 'match_end'
      ? 'Birlikler karargaha dönüyor...'
      : 'Ana menüye dönülüyor...';

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#0c100d] text-[#eef1ec]">
      {/* Subtle tactical grid lines */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(201,162,75,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(201,162,75,0.12) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      <div className="relative z-10 flex flex-col items-center px-6 text-center -mt-12">
        <p className="font-mono text-xs tracking-[0.28em] text-amber-400/90 uppercase">
          Karargah İntikali
        </p>
        <h2 className="font-display mt-3 text-4xl font-bold tracking-wide text-[#f4f5f0] sm:text-6xl">
          {title}
        </h2>
        <p className="mt-3 text-base font-medium text-[#b7c0b3]">
          {subtitle}
        </p>

        {/* Progress Bar */}
        <div className="mt-6 h-1.5 w-72 overflow-hidden bg-[#1e261f] sm:w-96">
          <div
            className="h-full bg-amber-500 transition-[width] duration-75"
            style={{ width: `${progress}%` }}
          />
        </div>
        <span className="mt-2 font-mono text-xs tabular-nums text-[#8e9a8a]">
          %{Math.round(progress)}
        </span>
      </div>

      {/* Ground track strip + Animated Marching Turkish Soldier crossing bottom */}
      <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-36 border-t border-[#2d362e] bg-gradient-to-t from-[#161c17] to-[#111612]">
        <div className="animate-soldier-march absolute bottom-5 left-0 flex items-end">
          {/* Dust puffs behind boots */}
          <div className="animate-dust-1 mr-[-10px] mb-1 h-3.5 w-3.5 rounded-full bg-[#92886f]/45 blur-[2px]" />
          <div className="animate-dust-2 mr-[-8px] mb-0.5 h-3 w-3 rounded-full bg-[#7c735c]/40 blur-[2px]" />

          {/* Side-Profile Marching Soldier SVG */}
          <svg
            className="animate-soldier-bob"
            width="108"
            height="112"
            viewBox="0 0 108 112"
            fill="none"
            aria-label="Geçen asker animasyonu"
          >
            {/* Ground shadow */}
            <ellipse cx="48" cy="107" rx="22" ry="4" fill="rgba(0,0,0,0.45)" />

            {/* Back Leg */}
            <g className="animate-leg-swing-b" style={{ transformOrigin: '48px 66px' }}>
              <path d="M44 66L36 92L31 103" stroke="#364231" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M27 103H39V107H26L27 103Z" fill="#1b1f1c" />
            </g>

            {/* Front Leg */}
            <g className="animate-leg-swing-a" style={{ transformOrigin: '48px 66px' }}>
              <path d="M50 66L58 91L62 103" stroke="#4f5f46" strokeWidth="9.5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M57 103H72V107H56L57 103Z" fill="#1b1f1c" />
            </g>

            {/* Backpack */}
            <rect x="27" y="34" width="14" height="24" rx="3" fill="#3a4533" stroke="#182016" strokeWidth="1.8" />
            <line x1="27" y1="42" x2="41" y2="42" stroke="#242c21" strokeWidth="1.5" />

            {/* Torso / Plate Carrier */}
            <path d="M39 34H58L61 68H37L39 34Z" fill="#4f5f46" stroke="#182016" strokeWidth="2" strokeLinejoin="round" />
            <rect x="42" y="37" width="16" height="19" rx="2" fill="#394632" stroke="#1c2419" strokeWidth="1.2" />
            {/* Small crescent-star patch */}
            <rect x="46" y="40" width="8" height="5" rx="0.8" fill="#b91c1c" />
            <circle cx="49" cy="42.5" r="1.4" fill="#f8fafc" />
            {/* Belt */}
            <rect x="37" y="61" width="24" height="5" fill="#232920" />

            {/* Rifle (MPT-76 style silhouette carried forward) */}
            <g transform="rotate(-10 56 48)">
              <rect x="42" y="45" width="46" height="5.5" rx="1" fill="#202522" stroke="#0f1210" strokeWidth="1.2" />
              <rect x="86" y="46.5" width="18" height="2.8" rx="0.8" fill="#1b201d" />
              <rect x="31" y="45.5" width="13" height="6" rx="1" fill="#2c322e" />
              <rect x="64" y="50" width="4" height="9" rx="0.8" transform="rotate(14 64 50)" fill="#181c19" />
              <rect x="57" y="42" width="10" height="3" rx="0.8" fill="#333934" />
            </g>

            {/* Forward Arm */}
            <path d="M51 39L61 49L72 48" stroke="#5b6e50" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />

            {/* Head & Tactical Helmet */}
            <circle cx="49" cy="23" r="8.5" fill="#d9b18f" stroke="#2c241d" strokeWidth="1.4" />
            <path d="M39 22C39 13 44 10 51 10C58 10 61 15 61 21L56 22H39Z" fill="#46553e" stroke="#182016" strokeWidth="1.8" strokeLinejoin="round" />
            <rect x="40" y="18" width="20" height="3.2" rx="1" fill="#2f3a2a" />
            {/* Visor/Goggles hint */}
            <rect x="52" y="19" width="7" height="3" rx="1" fill="#1f2937" />
          </svg>
        </div>

        {/* Road dashed line */}
        <div className="absolute right-0 bottom-4 left-0 h-1 bg-[#2e3529]" />
      </div>
    </div>
  );
}

