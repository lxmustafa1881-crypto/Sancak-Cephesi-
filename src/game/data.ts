export type Side = 'saldiran' | 'savunan';
export type MapId = 'kuzey_irak' | 'suriye_siniri' | 'halep' | 'yuksekova';
export type UnitCategory = 'soldier' | 'ground_vehicle' | 'air';
export type BotDifficulty = 'kolay' | 'orta' | 'zor';

export const BOT_DIFFICULTIES: Array<{ id: BotDifficulty; name: string; desc: string }> = [
  { id: 'kolay', name: 'Kolay', desc: 'Daha yavaş birlik üretimi, ağırlıklı piyade.' },
  { id: 'orta', name: 'Orta', desc: 'Dengeli piyade, tank ve hava savunma desteği.' },
  { id: 'zor', name: 'Zor', desc: 'Agresif karşı hamle, zırhlı baskı ve uçak desteği.' },
];

export interface RankDef {
  id: string;
  name: string;
  threshold: number; // Cumulative achievement points target listed by user
  minPoints: number;
  stars: number;
  description: string;
}

export const RANKS: RankDef[] = [
  {
    id: 'er',
    name: 'Er',
    minPoints: 0,
    threshold: 1000,
    stars: 0,
    description: 'Başlangıç rütbesi. İlk 1000 başarı puanına ulaşarak Onbaşı rütbesine terfi et.',
  },
  {
    id: 'onbasi',
    name: 'Onbaşı',
    minPoints: 1000,
    threshold: 2000,
    stars: 1,
    description: 'Manga liderliği kademesi. 2000 başarı puanında Teğmen rütbesi açılır.',
  },
  {
    id: 'tegmen',
    name: 'Teğmen',
    minPoints: 2000,
    threshold: 3000,
    stars: 2,
    description: 'Subay komuta kademesi. 3000 başarı puanında General rütbesine yükselirsin.',
  },
  {
    id: 'general',
    name: 'General',
    minPoints: 3000,
    threshold: 4000,
    stars: 3,
    description: 'Cephe orduları komutanlığı. 4000 puanı aşarak Mareşal yoluna çık.',
  },
  {
    id: 'maresal',
    name: 'Mareşal',
    minPoints: 4000,
    threshold: 6000,
    stars: 5,
    description: 'En üst askerî rütbe. 6000 başarı puanı ile harekât tarihine geç.',
  },
];

export function getRankInfo(points: number) {
  let current = RANKS[0];
  let next: RankDef | null = RANKS[1];

  for (let i = 0; i < RANKS.length; i++) {
    if (points >= RANKS[i].minPoints) {
      current = RANKS[i];
      next = RANKS[i + 1] ?? null;
    }
  }

  const rangeStart = current.minPoints;
  const rangeEnd = next ? next.minPoints : current.threshold;
  const clamped = Math.max(rangeStart, Math.min(points, rangeEnd));
  const progress = rangeEnd > rangeStart ? (clamped - rangeStart) / (rangeEnd - rangeStart) : 1;

  return {
    current,
    next,
    points,
    targetPoints: current.threshold,
    progress,
    remainingToNext: next ? Math.max(0, next.minPoints - points) : Math.max(0, current.threshold - points),
    isMastered: points >= 6000,
  };
}

export interface CommanderDef {
  id: string;
  rank: string;
  name: string;
  fullName: string;
  unlockCost: number;
  defaultUnlocked: boolean;
  bonusLabel: string;
  incomeMultiplier: number;
  damageMultiplier: number;
  hpMultiplier: number;
  accentColor: string;
  stars: number;
}

export const COMMANDERS: CommanderDef[] = [
  {
    id: 'mehmet',
    rank: 'Teğmen',
    name: 'Mehmet',
    fullName: 'Teğmen Mehmet',
    unlockCost: 0,
    defaultUnlocked: true,
    bonusLabel: 'Dengeli saha komutası',
    incomeMultiplier: 1.0,
    damageMultiplier: 1.0,
    hpMultiplier: 1.0,
    accentColor: '#6b7f5a',
    stars: 1,
  },
  {
    id: 'ali',
    rank: 'Üsteğmen',
    name: 'Ali',
    fullName: 'Üsteğmen Ali',
    unlockCost: 500,
    defaultUnlocked: false,
    bonusLabel: '+%6 gelir desteği',
    incomeMultiplier: 1.06,
    damageMultiplier: 1.02,
    hpMultiplier: 1.0,
    accentColor: '#5b8a72',
    stars: 1,
  },
  {
    id: 'kaan',
    rank: 'Yüzbaşı',
    name: 'Kaan',
    fullName: 'Yüzbaşı Kaan',
    unlockCost: 1000,
    defaultUnlocked: false,
    bonusLabel: '+%6 taarruz hasarı',
    incomeMultiplier: 1.04,
    damageMultiplier: 1.06,
    hpMultiplier: 1.02,
    accentColor: '#b08941',
    stars: 2,
  },
  {
    id: 'boru',
    rank: 'Binbaşı',
    name: 'Böru',
    fullName: 'Binbaşı Böru',
    unlockCost: 1500,
    defaultUnlocked: false,
    bonusLabel: '+%8 birlik dayanıklılığı',
    incomeMultiplier: 1.05,
    damageMultiplier: 1.06,
    hpMultiplier: 1.08,
    accentColor: '#7c5d41',
    stars: 2,
  },
  {
    id: 'hakan',
    rank: 'Yarbay',
    name: 'Hakan',
    fullName: 'Yarbay Hakan',
    unlockCost: 1800,
    defaultUnlocked: false,
    bonusLabel: '+%10 lojistik gelir · +%6 hasar',
    incomeMultiplier: 1.1,
    damageMultiplier: 1.06,
    hpMultiplier: 1.06,
    accentColor: '#4e6f8c',
    stars: 3,
  },
  {
    id: 'metehan',
    rank: 'Albay',
    name: 'Metehan',
    fullName: 'Albay Metehan',
    unlockCost: 2300,
    defaultUnlocked: false,
    bonusLabel: '+%10 hasar · +%10 can',
    incomeMultiplier: 1.08,
    damageMultiplier: 1.1,
    hpMultiplier: 1.1,
    accentColor: '#8d5b3e',
    stars: 3,
  },
  {
    id: 'metin',
    rank: 'Tuğgeneral',
    name: 'Metin',
    fullName: 'Tuğgeneral Metin',
    unlockCost: 3000,
    defaultUnlocked: false,
    bonusLabel: '+%14 gelir · +%12 hasar · +%12 can',
    incomeMultiplier: 1.14,
    damageMultiplier: 1.12,
    hpMultiplier: 1.12,
    accentColor: '#c9a24b',
    stars: 4,
  },
  {
    id: 'yigit',
    rank: 'Tümgeneral',
    name: 'Yiğit',
    fullName: 'Tümgeneral Yiğit',
    unlockCost: 3800,
    defaultUnlocked: false,
    bonusLabel: '+%18 gelir · +%15 hasar · +%15 can',
    incomeMultiplier: 1.18,
    damageMultiplier: 1.15,
    hpMultiplier: 1.15,
    accentColor: '#e2b74f',
    stars: 5,
  },
];

export type TargetMode =
  | 'infantry'
  | 'ground_vehicle_only'
  | 'ground_and_infantry'
  | 'air_only'
  | 'ground_vehicle_and_air'
  | 'all_units';

export interface UnitDef {
  id: string;
  name: string;
  shortName: string;
  roleLabel: string;
  category: UnitCategory;
  vehicleKind?: 'tank' | 'light_tank' | 'apc' | 'aa_apc' | 'jet';
  weapon: string;
  hp: number;
  baseHpLabel: string;
  damage: number;
  deployCost: number;
  unlockCost: number;
  defaultUnlocked: boolean;
  beretColor?: string;
  beretName?: string;
  targetMode: TargetMode;
  targetLabel: string;
  range: number;
  speed: number;
  fireCooldown: number;
  radius: number;
  captureWeight: number;
  powerLoss: number;
  hotkey: string;
  deployCooldown: number;
}

export const SOLDIER_CLASSES: UnitDef[] = [
  {
    id: 'piyade',
    name: 'Piyade',
    shortName: 'Piyade',
    roleLabel: 'Temel Piyade',
    category: 'soldier',
    weapon: 'M4A1',
    hp: 100,
    baseHpLabel: '100',
    damage: 10,
    deployCost: 50,
    unlockCost: 0,
    defaultUnlocked: true,
    beretColor: '#16a34a',
    beretName: 'Yeşil Bere',
    targetMode: 'infantry',
    targetLabel: 'Piyade birlikleri',
    range: 145,
    speed: 44,
    fireCooldown: 0.72,
    radius: 10,
    captureWeight: 1,
    powerLoss: 1,
    hotkey: '1',
    deployCooldown: 1,
  },
  {
    id: 'komando',
    name: 'Komando',
    shortName: 'Komando',
    roleLabel: 'Hızlı Taarruz',
    category: 'soldier',
    weapon: 'AR-57',
    hp: 100,
    baseHpLabel: '100',
    damage: 15,
    deployCost: 75,
    unlockCost: 600,
    defaultUnlocked: false,
    beretColor: '#9f1239',
    beretName: 'Bordo Bere',
    targetMode: 'infantry',
    targetLabel: 'Piyade birlikleri',
    range: 160,
    speed: 54,
    fireCooldown: 0.65,
    radius: 10,
    captureWeight: 1.2,
    powerLoss: 2,
    hotkey: '2',
    deployCooldown: 2,
  },
  {
    id: 'zirhli_piyade',
    name: 'Zırhlı Piyade',
    shortName: 'Zırhlı P.',
    roleLabel: 'Ağır Makineli',
    category: 'soldier',
    weapon: 'M249 Ağır Makineli',
    hp: 150,
    baseHpLabel: '100 + 50 Zırh',
    damage: 20,
    deployCost: 100,
    unlockCost: 900,
    defaultUnlocked: false,
    beretColor: '#1f2937',
    beretName: 'Siyah Bere',
    targetMode: 'infantry',
    targetLabel: 'Piyade birlikleri',
    range: 170,
    speed: 38,
    fireCooldown: 0.62,
    radius: 11,
    captureWeight: 1.5,
    powerLoss: 2,
    hotkey: '3',
    deployCooldown: 1.5,
  },
  {
    id: 'akinci',
    name: 'Akıncı',
    shortName: 'Akıncı',
    roleLabel: 'Usta Tam Teçhizat',
    category: 'soldier',
    weapon: 'MPT-47 Usta',
    hp: 175,
    baseHpLabel: '100 + 75 İlave',
    damage: 25,
    deployCost: 175,
    unlockCost: 1400,
    defaultUnlocked: false,
    beretColor: '#92400e',
    beretName: 'Kahverengi Bere',
    targetMode: 'infantry',
    targetLabel: 'Piyade birlikleri',
    range: 185,
    speed: 50,
    fireCooldown: 0.58,
    radius: 11.5,
    captureWeight: 2,
    powerLoss: 3,
    hotkey: '4',
    deployCooldown: 2.5,
  },
  {
    id: 'antitank',
    name: 'AntiTank',
    shortName: 'AntiTank',
    roleLabel: 'Tanksavar',
    category: 'soldier',
    weapon: 'Radarlı Tank Füzesi',
    hp: 200,
    baseHpLabel: '200',
    damage: 100,
    deployCost: 200,
    unlockCost: 0,
    defaultUnlocked: true,
    beretColor: '#2563eb',
    beretName: 'Mavi Bere',
    targetMode: 'ground_vehicle_only',
    targetLabel: 'Sadece Tank / Zırhlı Araç',
    range: 245,
    speed: 34,
    fireCooldown: 1.35,
    radius: 11,
    captureWeight: 1,
    powerLoss: 3,
    hotkey: '5',
    deployCooldown: 1.5,
  },
  {
    id: 'antiucak',
    name: 'AntiUçak',
    shortName: 'AntiUçak',
    roleLabel: 'Hava Savunma',
    category: 'soldier',
    weapon: 'Stinger Radarlı Füze',
    hp: 200,
    baseHpLabel: '200',
    damage: 50,
    deployCost: 200,
    unlockCost: 0,
    defaultUnlocked: true,
    beretColor: '#eab308',
    beretName: 'Sarı Bere',
    targetMode: 'air_only',
    targetLabel: 'Sadece Savaş Uçakları',
    range: 310,
    speed: 34,
    fireCooldown: 1.05,
    radius: 11,
    captureWeight: 1,
    powerLoss: 3,
    hotkey: '6',
    deployCooldown: 1.5,
  },
];

export const VEHICLES: UnitDef[] = [
  {
    id: 'altay',
    name: 'MT-2',
    shortName: 'MT-2',
    roleLabel: 'Muharebe Tankı',
    category: 'ground_vehicle',
    vehicleKind: 'tank',
    weapon: '120mm Tank Topu',
    hp: 2000,
    baseHpLabel: '2000',
    damage: 50,
    deployCost: 600,
    unlockCost: 0,
    defaultUnlocked: true,
    targetMode: 'ground_and_infantry',
    targetLabel: 'Tanklar · Piyadelere %50 Hasar',
    range: 270,
    speed: 28,
    fireCooldown: 0.92,
    radius: 20,
    captureWeight: 4,
    powerLoss: 8,
    hotkey: '7',
    deployCooldown: 9,
  },
  {
    id: 'leopard2',
    name: 'MT-4',
    shortName: 'MT-4',
    roleLabel: 'Ağır Muharebe Tankı',
    category: 'ground_vehicle',
    vehicleKind: 'tank',
    weapon: '120mm L/55 Top',
    hp: 2300,
    baseHpLabel: '2300',
    damage: 55,
    deployCost: 750,
    unlockCost: 1400,
    defaultUnlocked: false,
    targetMode: 'ground_and_infantry',
    targetLabel: 'Tanklar · Piyadelere %50 Hasar',
    range: 285,
    speed: 27,
    fireCooldown: 0.9,
    radius: 21,
    captureWeight: 4.5,
    powerLoss: 9,
    hotkey: '7',
    deployCooldown: 9,
  },
  {
    id: 'asd',
    name: 'ASD',
    shortName: 'ASD',
    roleLabel: 'Hafif Tank',
    category: 'ground_vehicle',
    vehicleKind: 'light_tank',
    weapon: '90mm Hızlı Top',
    hp: 1750,
    baseHpLabel: '1750',
    damage: 45,
    deployCost: 450,
    unlockCost: 800,
    defaultUnlocked: false,
    targetMode: 'ground_and_infantry',
    targetLabel: 'Tanklar · Piyadelere %50 Hasar',
    range: 250,
    speed: 38,
    fireCooldown: 0.85,
    radius: 17,
    captureWeight: 3.5,
    powerLoss: 6,
    hotkey: '7',
    deployCooldown: 9,
  },
  {
    id: 'fvs',
    name: 'FVS',
    shortName: 'FVS',
    roleLabel: 'Personel Tankı',
    category: 'ground_vehicle',
    vehicleKind: 'apc',
    weapon: '35mm Otomatik Top',
    hp: 2000,
    baseHpLabel: '2000',
    damage: 50,
    deployCost: 550,
    unlockCost: 0,
    defaultUnlocked: true,
    targetMode: 'ground_and_infantry',
    targetLabel: 'Tanklar · Piyadelere %50 Hasar',
    range: 255,
    speed: 35,
    fireCooldown: 0.95,
    radius: 18,
    captureWeight: 4,
    powerLoss: 7,
    hotkey: '8',
    deployCooldown: 11.5,
  },
  {
    id: 'fvs1',
    name: 'FVS-1',
    shortName: 'FVS-1',
    roleLabel: 'Personel Tankı Uçaksavar',
    category: 'ground_vehicle',
    vehicleKind: 'aa_apc',
    weapon: 'Radarlı Uçaksavar',
    hp: 2000,
    baseHpLabel: '2000',
    damage: 50,
    deployCost: 500,
    unlockCost: 0,
    defaultUnlocked: true,
    targetMode: 'air_only',
    targetLabel: 'Sadece BZK-1 · ANK-16 · ANK-35 · ANK-4',
    range: 340,
    speed: 32,
    fireCooldown: 0.8,
    radius: 18,
    captureWeight: 2,
    powerLoss: 7,
    hotkey: '8',
    deployCooldown: 11.5,
  },
  {
    id: 'kaan',
    name: 'BZK-1',
    shortName: 'BZK-1',
    roleLabel: 'Muharip Savaş Uçağı',
    category: 'air',
    vehicleKind: 'jet',
    weapon: 'Görüş Ötesi & Kara Füzesi',
    hp: 2000,
    baseHpLabel: '2000',
    damage: 50,
    deployCost: 1000,
    unlockCost: 0,
    defaultUnlocked: true,
    targetMode: 'all_units',
    targetLabel: 'Araçlar · Uçaklar · Piyadelere %50 Hasar',
    range: 300,
    speed: 88,
    fireCooldown: 0.72,
    radius: 22,
    captureWeight: 0,
    powerLoss: 12,
    hotkey: '9',
    deployCooldown: 14,
  },
  {
    id: 'f16',
    name: 'ANK-16',
    shortName: 'ANK-16',
    roleLabel: 'Savaş Jeti',
    category: 'air',
    vehicleKind: 'jet',
    weapon: 'AMRAAM & Güdümlü Bomba',
    hp: 2000,
    baseHpLabel: '2000',
    damage: 50,
    deployCost: 1000,
    unlockCost: 1500,
    defaultUnlocked: false,
    targetMode: 'all_units',
    targetLabel: 'Araçlar · Uçaklar · Piyadelere %50 Hasar',
    range: 295,
    speed: 92,
    fireCooldown: 0.72,
    radius: 21,
    captureWeight: 0,
    powerLoss: 12,
    hotkey: '9',
    deployCooldown: 14,
  },
  {
    id: 'f35',
    name: 'ANK-35',
    shortName: 'ANK-35',
    roleLabel: 'Savaş Jeti',
    category: 'air',
    vehicleKind: 'jet',
    weapon: 'Hayalet Taarruz Sistemi',
    hp: 2000,
    baseHpLabel: '2000',
    damage: 50,
    deployCost: 1000,
    unlockCost: 1500,
    defaultUnlocked: false,
    targetMode: 'all_units',
    targetLabel: 'Araçlar · Uçaklar · Piyadelere %50 Hasar',
    range: 305,
    speed: 90,
    fireCooldown: 0.7,
    radius: 21,
    captureWeight: 0,
    powerLoss: 12,
    hotkey: '9',
    deployCooldown: 14,
  },
  {
    id: 'f4',
    name: 'ANK-4',
    shortName: 'ANK-4',
    roleLabel: 'Ağır Silahlı Savaş Jeti',
    category: 'air',
    vehicleKind: 'jet',
    weapon: 'Ağır Bombardıman & Füze',
    hp: 2000,
    baseHpLabel: '2000',
    damage: 50,
    deployCost: 1000,
    unlockCost: 1500,
    defaultUnlocked: false,
    targetMode: 'all_units',
    targetLabel: 'Araçlar · Uçaklar · Piyadelere %50 Hasar',
    range: 290,
    speed: 84,
    fireCooldown: 0.72,
    radius: 22,
    captureWeight: 0,
    powerLoss: 12,
    hotkey: '9',
    deployCooldown: 14,
  },
];

export const ALL_UNITS: UnitDef[] = [...SOLDIER_CLASSES, ...VEHICLES];
export const UNIT_MAP: Record<string, UnitDef> = Object.fromEntries(ALL_UNITS.map((u) => [u.id, u]));
export const COMMANDER_MAP: Record<string, CommanderDef> = Object.fromEntries(COMMANDERS.map((c) => [c.id, c]));

export const DEFAULT_UNLOCKED_COMMANDERS = COMMANDERS.filter((c) => c.defaultUnlocked).map((c) => c.id);
export const DEFAULT_UNLOCKED_SOLDIERS = SOLDIER_CLASSES.filter((u) => u.defaultUnlocked).map((u) => u.id);
export const DEFAULT_UNLOCKED_VEHICLES = VEHICLES.filter((u) => u.defaultUnlocked).map((u) => u.id);

export interface MapDef {
  id: MapId;
  name: string;
  terrain: string;
  description: string;
  previewImage: string;
  topdownImage: string;
  groundBase: string;
  groundAccent: string;
  contourColor: string;
  roadColor: string;
  sectorNames: [string, string, string, string, string];
  sectors: Array<{ id: string; x: number; y: number; radius: number }>;
  obstacles: Array<{ x: number; y: number; w: number; h: number; kind: 'rock' | 'ruin' | 'bunker' }>;
}

export const MAPS: MapDef[] = [
  {
    id: 'kuzey_irak',
    name: 'Kuzey Irak',
    terrain: 'Dağlık Geçit',
    description: 'Geniş mesafeli sarp kaya sırtları ve dar konvoy yollarından geçen 5 sıralı kontrol noktası.',
    previewImage: '/src/assets/images/map_kuzey_irak_topdown_1798733111111.jpg',
    topdownImage: '/src/assets/images/map_kuzey_irak_topdown_1798733111111.jpg',
    groundBase: '#494534',
    groundAccent: '#5d553f',
    contourColor: 'rgba(222, 206, 162, 0.16)',
    roadColor: '#6f644b',
    sectorNames: ['Geçit 1', 'Batı Sırtı', 'Tepe Mevzi', 'Doğu Boğazı', 'Ana Üs'],
    sectors: [
      { id: 's1', x: 420, y: 300, radius: 66 },
      { id: 's2', x: 800, y: 390, radius: 66 },
      { id: 's3', x: 1180, y: 245, radius: 70 },
      { id: 's4', x: 1560, y: 380, radius: 66 },
      { id: 's5', x: 1940, y: 290, radius: 70 },
    ],
    obstacles: [
      { x: 300, y: 120, w: 120, h: 64, kind: 'rock' },
      { x: 600, y: 130, w: 110, h: 58, kind: 'rock' },
      { x: 960, y: 450, w: 130, h: 62, kind: 'rock' },
      { x: 1340, y: 110, w: 115, h: 60, kind: 'rock' },
      { x: 1730, y: 465, w: 120, h: 62, kind: 'rock' },
      { x: 760, y: 190, w: 56, h: 28, kind: 'bunker' },
      { x: 1510, y: 195, w: 56, h: 28, kind: 'bunker' },
    ],
  },
  {
    id: 'suriye_siniri',
    name: 'Suriye Sınırı',
    terrain: 'Açık Sınır Hattı',
    description: 'Uzun düz devriye yolu, tel örgü sınırı ve geniş aralıklı 5 sıralı gözetleme karakolu.',
    previewImage: '/src/assets/images/map_suriye_siniri_topdown_1798733112470.jpg',
    topdownImage: '/src/assets/images/map_suriye_siniri_topdown_1798733112470.jpg',
    groundBase: '#5d5039',
    groundAccent: '#6f5f44',
    contourColor: 'rgba(235, 214, 174, 0.14)',
    roadColor: '#4c5256',
    sectorNames: ['Gözetleme 1', 'Ön Karakol', 'Sınır Kapısı', 'İç Hat', 'Komuta Noktası'],
    sectors: [
      { id: 's1', x: 420, y: 320, radius: 66 },
      { id: 's2', x: 800, y: 310, radius: 66 },
      { id: 's3', x: 1180, y: 320, radius: 70 },
      { id: 's4', x: 1560, y: 325, radius: 66 },
      { id: 's5', x: 1940, y: 320, radius: 70 },
    ],
    obstacles: [
      { x: 380, y: 130, w: 68, h: 28, kind: 'bunker' },
      { x: 760, y: 470, w: 68, h: 28, kind: 'bunker' },
      { x: 1140, y: 120, w: 74, h: 30, kind: 'bunker' },
      { x: 1140, y: 490, w: 74, h: 30, kind: 'bunker' },
      { x: 1520, y: 140, w: 68, h: 28, kind: 'bunker' },
      { x: 1900, y: 475, w: 68, h: 28, kind: 'bunker' },
    ],
  },
  {
    id: 'halep',
    name: 'Halep',
    terrain: 'Kentsel Muharebe',
    description: 'Geniş caddeler, taş yapı blokları ve uzak aralıklı 5 kentsel kontrol bölgesi.',
    previewImage: '/src/assets/images/map_halep_topdown_1798733112394.jpg',
    topdownImage: '/src/assets/images/map_halep_topdown_1798733112394.jpg',
    groundBase: '#3c403e',
    groundAccent: '#4b504d',
    contourColor: 'rgba(220, 224, 218, 0.12)',
    roadColor: '#2f3436',
    sectorNames: ['Dış Sokak', 'Batı Meydanı', 'Merkez Kavşak', 'Çarşı Hattı', 'Doğu Avlusu'],
    sectors: [
      { id: 's1', x: 420, y: 355, radius: 66 },
      { id: 's2', x: 800, y: 265, radius: 66 },
      { id: 's3', x: 1180, y: 325, radius: 70 },
      { id: 's4', x: 1560, y: 260, radius: 66 },
      { id: 's5', x: 1940, y: 335, radius: 70 },
    ],
    obstacles: [
      { x: 310, y: 115, w: 110, h: 72, kind: 'ruin' },
      { x: 640, y: 430, w: 118, h: 78, kind: 'ruin' },
      { x: 980, y: 105, w: 112, h: 70, kind: 'ruin' },
      { x: 1360, y: 445, w: 114, h: 74, kind: 'ruin' },
      { x: 1710, y: 108, w: 108, h: 68, kind: 'ruin' },
    ],
  },
  {
    id: 'yuksekova',
    name: 'Yüksekova',
    terrain: 'Yüksek Yayla Vadisi',
    description: 'Cilo eteklerinde karlı sırtlar, açık yayla düzlüğü ve kıvrılan dağ yolunda 5 sıralı kontrol noktası.',
    previewImage: '/src/assets/images/map_yuksekova_topdown_1798733112940.jpg',
    topdownImage: '/src/assets/images/map_yuksekova_topdown_1798733112940.jpg',
    groundBase: '#495044',
    groundAccent: '#5d6658',
    contourColor: 'rgba(226, 236, 240, 0.16)',
    roadColor: '#3f474c',
    sectorNames: ['Vadi Girişi', 'Buzul Sırtı', 'Yayla Kavşağı', 'Kaya Geçidi', 'Yüksekova Üssü'],
    sectors: [
      { id: 's1', x: 420, y: 270, radius: 66 },
      { id: 's2', x: 800, y: 405, radius: 66 },
      { id: 's3', x: 1180, y: 280, radius: 70 },
      { id: 's4', x: 1560, y: 395, radius: 66 },
      { id: 's5', x: 1940, y: 265, radius: 70 },
    ],
    obstacles: [
      { x: 300, y: 440, w: 116, h: 60, kind: 'rock' },
      { x: 640, y: 120, w: 124, h: 62, kind: 'rock' },
      { x: 960, y: 470, w: 118, h: 58, kind: 'rock' },
      { x: 1360, y: 115, w: 120, h: 62, kind: 'rock' },
      { x: 1730, y: 465, w: 118, h: 60, kind: 'rock' },
      { x: 580, y: 215, w: 58, h: 28, kind: 'bunker' },
      { x: 1140, y: 475, w: 62, h: 28, kind: 'bunker' },
      { x: 1520, y: 185, w: 58, h: 28, kind: 'bunker' },
    ],
  },
];

export const MAP_BY_ID: Record<MapId, MapDef> = Object.fromEntries(MAPS.map((m) => [m.id, m])) as Record<MapId, MapDef>;

export const WORLD_WIDTH = 2200;
export const WORLD_HEIGHT = 640;
export const STARTING_MONEY = 500;
export const MAX_ATTACKER_POWER = 100;
export const ATTACKER_HQ_MAX_HP = 5000;
export const ATTACKER_HQ_X = 115;
export const ATTACKER_HQ_Y = 320;
export const ATTACKER_HQ_RADIUS = 56;
export const HQ_OCCUPATION_DURATION = 30;
export const SECTOR_EMPTY_CAPTURE_TIME = 15;
export const SECTOR_CONTESTED_CAPTURE_TIME = 20;
export const SECTOR_HOLD_DURATION = 15;
export const REGROUP_DURATION = 9; // Sektör düşünce bekleme / yeniden konuşlanma süresi
export const SECTOR_CAPTURE_POWER_REWARD = 10;
export const SOLDIER_KILL_REWARD = 75;
export const TANK_KILL_REWARD = 100;
export const JET_KILL_REWARD = 200;
export const MATCH_WIN_POINTS = 100;
export const MATCH_WIN_MONEY = 400;
export const MATCH_LOSS_POINTS = 25;
export const MATCH_LOSS_MONEY = 80;
export const MATCH_DURATION_SECONDS = 600; // 10 dakika (geniş 5 sıralı sektör için)

export interface PackEntry {
  unitId: string;
  quantity: number;
}

export interface InventoryItem {
  itemId: string;
  name: string;
  unitId: string;
  quantity: number;
  items?: PackEntry[];
  remainingMatches: number;
}

export interface StoreItem {
  id: string;
  name: string;
  description: string;
  unitId: string;
  quantity: number;
  items?: PackEntry[];
  price: number;
  usesLimit: number; // Kaç maçta sınırlı kullanılacağı
  createdAt: string;
}

export function getPackEntries(pack: { unitId: string; quantity: number; items?: PackEntry[] }): PackEntry[] {
  if (Array.isArray(pack.items) && pack.items.length > 0) {
    return pack.items.filter((e) => e && typeof e.unitId === 'string' && e.quantity > 0);
  }
  return pack.unitId ? [{ unitId: pack.unitId, quantity: Math.max(1, pack.quantity || 1) }] : [];
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  priority: 'normal' | 'onemli';
  author: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SupportTicket {
  id: string;
  username: string;
  category: string;
  message: string;
  reply?: string;
  repliedBy?: string;
  repliedAt?: string;
  createdAt: string;
}

export interface ModeratorPermissions {
  canReplyTickets: boolean;
  canBan: boolean;
  canAnnounce: boolean;
  canManageStore: boolean;
  canViewAdonis: boolean;
}

export type AdonisIncidentReason = 'mass_spawn' | 'mass_kill' | 'cooldown_bypass' | 'state_tamper';
export type AdonisReviewStatus = 'pending' | 'clean' | 'perm_banned';

export interface AdonisReplayUnit {
  id: string;
  defId: string;
  side: Side;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
}

export interface AdonisReplaySector {
  index: number;
  name: string;
  x: number;
  y: number;
  owner: Side;
  status: SectorStatus;
}

export interface AdonisReplayFrame {
  t: number;
  units: AdonisReplayUnit[];
  sectors: AdonisReplaySector[];
  attackerPower: number;
  attackerHqHp: number;
  events?: string[];
}

export interface AdonisIncident {
  id: string;
  username: string;
  matchId: string;
  mapId: MapId;
  mode: 'bot' | 'mp';
  side: Side;
  reasonCode: AdonisIncidentReason;
  reasonText: string;
  details: string;
  autoBanned: boolean;
  autoBanUntil: number | null;
  status: AdonisReviewStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  frameCount: number;
}

export interface AdonisIncidentDetail extends AdonisIncident {
  replay: AdonisReplayFrame[];
}

export type ModeratorRank = 'Stajyer Mod' | 'Moderatör' | 'Baş Moderatör';

export interface ModeratorSummary {
  username: string;
  rank: ModeratorRank;
  permissions: ModeratorPermissions;
  createdAt: string;
}

export interface AdminPlayerSummary {
  username: string;
  achievementPoints: number;
  money: number;
  wins: number;
  losses: number;
  bannedPermanent: boolean;
  bannedUntil: number | null;
  banReason: string | null;
  isModerator: boolean;
  createdAt: string;
}

export const SCREEN_SCALES = [50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100] as const;
export type ScreenScale = (typeof SCREEN_SCALES)[number];

export function clampScreenScale(val: unknown): ScreenScale {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : 100;
  let closest: ScreenScale = 100;
  let bestDiff = Infinity;
  for (const s of SCREEN_SCALES) {
    const diff = Math.abs(s - n);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = s;
    }
  }
  return closest;
}

export interface PlayerSettings {
  musicVolume: number; // 0..100
  sfxVolume: number; // 0..100
  muted: boolean;
  targetFps: 60 | 90 | 120;
  graphicsQuality: 'dusuk' | 'orta' | 'yuksek';
  screenScale: ScreenScale; // 50..100 (100 = tam ekran kaplar)
}

export const DEFAULT_SETTINGS: PlayerSettings = {
  musicVolume: 50,
  sfxVolume: 75,
  muted: false,
  targetFps: 60,
  graphicsQuality: 'yuksek',
  screenScale: 100,
};

export interface UserProfile {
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
  inventory: InventoryItem[];
  staffRole?: 'admin' | 'mod' | null;
  modRank?: ModeratorRank;
  modPermissions?: ModeratorPermissions;
}

export interface GameUnit {
  id: string;
  defId: string;
  side: Side;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  angle: number;
  turretAngle: number;
  fireTimer: number;
  targetId: string | null;
  orbitAngle: number;
  radarAngle: number;
  hitFlash: number;
  recoil: number;
  stride: number;
}

export type SectorStatus = 'defender_held' | 'attacker_holding' | 'attacker_locked';

export interface SectorState {
  id: string;
  index: number;
  name: string;
  x: number;
  y: number;
  radius: number;
  owner: Side;
  status: SectorStatus;
  captureProgress: number; // 0 = savunan tam kontrol, 100 = saldırı ele geçirme sınırına ulaştı
  holdTimer: number; // 15 sn koruma geri sayımı (0'a inince kalıcı kilitlenir)
  contested: boolean;
  salCount: number;
  savCount: number;
}

export interface ProjectileState {
  id: string;
  side: Side;
  kind: 'bullet' | 'shell' | 'at4' | 'stinger' | 'jet_missile';
  x: number;
  y: number;
  tx: number;
  ty: number;
  targetId: string | null;
  targetHq?: boolean;
  damage: number;
  speed: number;
  progress: number;
}

export interface FxEvent {
  id: string;
  kind: 'explosion' | 'muzzle' | 'smoke' | 'floating_text';
  x: number;
  y: number;
  text?: string;
  color?: string;
  side?: Side;
  age: number;
  maxAge: number;
  size: number;
}

export interface SideStats {
  money: number;
  commanderId: string;
  playerName: string;
  isBot: boolean;
  kills: number;
  vehiclesDestroyed: number;
  unitsSpawned: number;
  usedPacks: Record<string, number>;
  deployCooldowns?: Record<string, number>;
}

export interface MatchState {
  id: string;
  mapId: MapId;
  botDifficulty: BotDifficulty;
  timeElapsed: number;
  timeRemaining: number;
  attackerPower: number;
  attackerHqHp: number;
  attackerHqMaxHp: number;
  hqProtected: boolean;
  hqOccupied: boolean;
  hqOccupationTimer: number;
  activeSectorIndex: number;
  battlePhase: 'combat' | 'regroup'; // Regroup: saldırı düşen sektörde bekler, savunma sonrakine yerleşir
  regroupTimer: number;
  lastCapturedSectorIndex: number;
  status: 'active' | 'finished';
  winner: Side | null;
  finishReason: string | null;
  saldiran: SideStats;
  savunan: SideStats;
  sectors: SectorState[];
  units: GameUnit[];
  projectiles: ProjectileState[];
  fx: FxEvent[];
  botTimerSaldiran: number;
  botTimerSavunan: number;
  nextEntityId: number;
  unlockedSaldiran: string[];
  unlockedSavunan: string[];
}

export interface RoomSummary {
  code: string;
  mapId: MapId;
  hostName: string;
  hostSide: Side;
  openSide: Side;
  playerCount: number;
  status: 'waiting' | 'playing';
}

export function canUnitTarget(attackerDef: UnitDef, targetDef: UnitDef): boolean {
  switch (attackerDef.targetMode) {
    case 'infantry':
      return targetDef.category === 'soldier';
    case 'ground_vehicle_only':
      return targetDef.category === 'ground_vehicle';
    case 'ground_and_infantry':
      return targetDef.category === 'ground_vehicle' || targetDef.category === 'soldier';
    case 'air_only':
      return targetDef.category === 'air';
    case 'ground_vehicle_and_air':
      return targetDef.category === 'ground_vehicle' || targetDef.category === 'air';
    case 'all_units':
      return true;
    default:
      return false;
  }
}
