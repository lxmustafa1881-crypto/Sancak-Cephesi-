import type { UnitDef } from '../game/data.ts';

export function RankInsignia({ stars, size = 28 }: { stars: number; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path d="M18 3L31 8.5V19C31 26.2 25.1 31.3 18 33.5C10.9 31.3 5 26.2 5 19V8.5L18 3Z" fill="#1e261f" stroke="#c9a24b" strokeWidth="1.6" />
      <path d="M18 6L28 10.2V18.8C28 24.4 23.4 28.5 18 30.3C12.6 28.5 8 24.4 8 18.8V10.2L18 6Z" fill="#2a352b" />
      {stars === 0 && (
        <path d="M12 20L18 14L24 20" stroke="#c9a24b" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {stars === 1 && (
        <polygon points="18,11.5 19.7,16 24.5,16.2 20.7,19.1 22,23.8 18,21 14,23.8 15.3,19.1 11.5,16.2 16.3,16" fill="#d4af57" />
      )}
      {stars === 2 && (
        <>
          <polygon points="13.5,13 14.6,16 17.8,16.2 15.3,18 16.2,21.2 13.5,19.3 10.8,21.2 11.7,18 9.2,16.2 12.4,16" fill="#d4af57" />
          <polygon points="22.5,13 23.6,16 26.8,16.2 24.3,18 25.2,21.2 22.5,19.3 19.8,21.2 20.7,18 18.2,16.2 21.4,16" fill="#d4af57" />
        </>
      )}
      {stars >= 3 && (
        <>
          <polygon points="18,9.5 19.1,12.5 22.3,12.6 19.7,14.5 20.6,17.5 18,15.7 15.4,17.5 16.3,14.5 13.7,12.6 16.9,12.5" fill="#e2c26e" />
          <polygon points="13,18.5 14,21.1 16.8,21.2 14.5,22.8 15.3,25.5 13,23.9 10.7,25.5 11.5,22.8 9.2,21.2 12,21.1" fill="#d4af57" />
          <polygon points="23,18.5 24,21.1 26.8,21.2 24.5,22.8 25.3,25.5 23,23.9 20.7,25.5 21.5,22.8 19.2,21.2 22,21.1" fill="#d4af57" />
        </>
      )}
      {stars >= 5 && (
        <path d="M12 26.5H24" stroke="#f5d98a" strokeWidth="1.8" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function CommanderEpaulette({ stars, accent }: { stars: number; accent: string }) {
  const count = Math.min(stars, 5);
  const scale = count >= 5 ? 0.72 : 1;
  return (
    <svg width="46" height="58" viewBox="0 0 46 58" fill="none" aria-hidden="true">
      <path d="M7 54L10 14L23 4L36 14L39 54H7Z" fill="#232b24" stroke={accent} strokeWidth="2" />
      <path d="M11 49L13.5 16L23 8.5L32.5 16L35 49H11Z" fill="#181f19" />
      {Array.from({ length: count }).map((_, idx) => {
        const y =
          count === 1
            ? 30
            : count === 2
              ? 23 + idx * 14
              : count === 3
                ? 19 + idx * 11.5
                : count === 4
                  ? 16 + idx * 9.5
                  : 14 + idx * 6.8;
        return (
          <polygon
            key={idx}
            points={`${23},${y - 4.5 * scale} ${23 + 1.4 * scale},${y - 1 * scale} ${23 + 5 * scale},${y - 0.8 * scale} ${23 + 2.2 * scale},${y + 1.4 * scale} ${23 + 3.1 * scale},${y + 5 * scale} ${23},${y + 2.9 * scale} ${23 - 3.1 * scale},${y + 5 * scale} ${23 - 2.2 * scale},${y + 1.4 * scale} ${23 - 5 * scale},${y - 0.8 * scale} ${23 - 1.4 * scale},${y - 1 * scale}`}
            fill="#d9b75e"
          />
        );
      })}
      <rect x="11" y="46" width="24" height="3" fill={accent} />
    </svg>
  );
}

export function UnitSilhouette({ unit, enemy = false, size = 44 }: { unit: UnitDef; enemy?: boolean; size?: number }) {
  const hull = enemy ? '#dc2626' : '#657a55';
  const dark = enemy ? '#7f1d1d' : '#2a3624';
  const beret = enemy ? '#dc2626' : unit.beretColor || '#4d6b3f';

  if (unit.category === 'soldier') {
    return (
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <ellipse cx="24" cy="39" rx="11" ry="3.5" fill="rgba(0,0,0,0.35)" />
        {/* Shoulders */}
        <path d="M12 31C12 25.5 17.5 23 24 23C30.5 23 36 25.5 36 31V37H12V31Z" fill={hull} stroke={dark} strokeWidth="1.8" />
        {/* Weapon */}
        {unit.id === 'antitank' ? (
          <rect x="26" y="21" width="18" height="4.5" rx="1.5" fill="#1e293b" stroke="#60a5fa" strokeWidth="1" />
        ) : unit.id === 'antiucak' ? (
          <path d="M26 26L42 14L44 17L28 29Z" fill="#1e293b" stroke="#facc15" strokeWidth="1" />
        ) : (
          <rect x="27" y="25" width="15" height="3" rx="1" fill="#1e2420" />
        )}
        {/* Head */}
        <circle cx="24" cy="18" r="7.5" fill="#d9b99b" stroke={dark} strokeWidth="1.4" />
        {/* Beret */}
        <path d="M15.5 17C16 11 22 9.5 29 10.5C33.5 11.2 35 14 33 17C28 15.8 20.5 16 15.5 17Z" fill={beret} stroke="#0f1410" strokeWidth="1.3" />
      </svg>
    );
  }

  if (unit.category === 'air') {
    return (
      <svg width={size} height={size} viewBox="0 0 60 44" fill="none" aria-hidden="true">
        <path
          d="M56 22L38 18L22 5H16L24 18H12L7 12H3L7 22L3 32H7L12 26H24L16 39H22L38 26L56 22Z"
          fill={enemy ? '#dc2626' : '#586772'}
          stroke={enemy ? '#7f1d1d' : '#1e272e'}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <ellipse cx="38" cy="22" rx="6.5" ry="2.2" fill={enemy ? '#fca5a5' : '#93c5fd'} />
        <path d="M5 22H11" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (unit.vehicleKind === 'aa_apc') {
    return (
      <svg width={size} height={size} viewBox="0 0 60 44" fill="none" aria-hidden="true">
        <rect x="8" y="10" width="44" height="24" rx="5" fill={dark} />
        <rect x="12" y="13" width="36" height="18" rx="3" fill={hull} stroke={dark} strokeWidth="1.5" />
        <circle cx="29" cy="22" r="7" fill="#364236" stroke="#eab308" strokeWidth="1.4" />
        <path d="M29 14L44 10" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
        <path d="M29 30L44 34" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  // Tank / Light Tank / APC
  return (
    <svg width={size} height={size} viewBox="0 0 60 44" fill="none" aria-hidden="true">
      <rect x="6" y="7" width="44" height="6.5" rx="2" fill={dark} />
      <rect x="6" y="30.5" width="44" height="6.5" rx="2" fill={dark} />
      <rect x="10" y="12.5" width="36" height="19" rx="3" fill={hull} stroke={dark} strokeWidth="1.5" />
      <path d="M20 15.5H34L38 22L34 28.5H20L17 22L20 15.5Z" fill={dark} stroke={hull} strokeWidth="1" />
      <rect x="33" y="20.4" width={unit.vehicleKind === 'light_tank' ? '18' : '23'} height="3.2" rx="1" fill="#1b211c" />
    </svg>
  );
}
