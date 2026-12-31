import {
  ATTACKER_HQ_MAX_HP,
  ATTACKER_HQ_RADIUS,
  ATTACKER_HQ_X,
  ATTACKER_HQ_Y,
  COMMANDER_MAP,
  DEFAULT_UNLOCKED_SOLDIERS,
  DEFAULT_UNLOCKED_VEHICLES,
  HQ_OCCUPATION_DURATION,
  JET_KILL_REWARD,
  MAP_BY_ID,
  MATCH_DURATION_SECONDS,
  MAX_ATTACKER_POWER,
  REGROUP_DURATION,
  SECTOR_CAPTURE_POWER_REWARD,
  SECTOR_CONTESTED_CAPTURE_TIME,
  SECTOR_EMPTY_CAPTURE_TIME,
  SECTOR_HOLD_DURATION,
  SOLDIER_KILL_REWARD,
  STARTING_MONEY,
  TANK_KILL_REWARD,
  UNIT_MAP,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  canUnitTarget,
  type BotDifficulty,
  type FxEvent,
  type GameUnit,
  type MapId,
  type MatchState,
  type PackEntry,
  type Side,
} from './data.ts';

export interface CreateMatchOptions {
  id: string;
  mapId: MapId;
  botDifficulty?: BotDifficulty;
  saldiranName: string;
  savunanName: string;
  saldiranCommanderId: string;
  savunanCommanderId: string;
  saldiranIsBot: boolean;
  savunanIsBot: boolean;
  unlockedSaldiran?: string[];
  unlockedSavunan?: string[];
}

export function createMatchState(opts: CreateMatchOptions): MatchState {
  const mapDef = MAP_BY_ID[opts.mapId] ?? MAP_BY_ID.kuzey_irak;
  const defaultRoster = [...DEFAULT_UNLOCKED_SOLDIERS, ...DEFAULT_UNLOCKED_VEHICLES];

  const state: MatchState = {
    id: opts.id,
    mapId: mapDef.id,
    botDifficulty: opts.botDifficulty ?? 'orta',
    timeElapsed: 0,
    timeRemaining: MATCH_DURATION_SECONDS,
    attackerPower: MAX_ATTACKER_POWER,
    attackerHqHp: ATTACKER_HQ_MAX_HP,
    attackerHqMaxHp: ATTACKER_HQ_MAX_HP,
    hqProtected: false,
    hqOccupied: false,
    hqOccupationTimer: HQ_OCCUPATION_DURATION,
    activeSectorIndex: 0,
    battlePhase: 'combat',
    regroupTimer: 0,
    lastCapturedSectorIndex: -1,
    status: 'active',
    winner: null,
    finishReason: null,
    saldiran: {
      money: STARTING_MONEY,
      commanderId: opts.saldiranCommanderId || 'mehmet',
      playerName: opts.saldiranName || 'Saldıran Komutan',
      isBot: opts.saldiranIsBot,
      kills: 0,
      vehiclesDestroyed: 0,
      unitsSpawned: 0,
      usedPacks: {},
      deployCooldowns: {},
    },
    savunan: {
      money: STARTING_MONEY,
      commanderId: opts.savunanCommanderId || 'mehmet',
      playerName: opts.savunanName || 'Savunan Komutan',
      isBot: opts.savunanIsBot,
      kills: 0,
      vehiclesDestroyed: 0,
      unitsSpawned: 0,
      usedPacks: {},
      deployCooldowns: {},
    },
    sectors: mapDef.sectors.map((s, idx) => ({
      id: s.id,
      index: idx,
      name: mapDef.sectorNames[idx],
      x: s.x,
      y: s.y,
      radius: s.radius,
      owner: 'savunan',
      status: 'defender_held',
      captureProgress: 0,
      holdTimer: SECTOR_HOLD_DURATION,
      contested: false,
      salCount: 0,
      savCount: 0,
    })),
    units: [],
    projectiles: [],
    fx: [],
    botTimerSaldiran: 1.0,
    botTimerSavunan: 1.0,
    nextEntityId: 1,
    unlockedSaldiran: opts.unlockedSaldiran ?? defaultRoster,
    unlockedSavunan: opts.unlockedSavunan ?? defaultRoster,
  };

  // Seed starting frontline forces close to Sector 1 so battle begins cleanly around S1
  const firstSec = state.sectors[0];
  spawnUnitInternal(state, 'savunan', 'piyade', firstSec.x + 30, firstSec.y - 26, true);
  spawnUnitInternal(state, 'savunan', 'piyade', firstSec.x + 36, firstSec.y + 24, true);
  spawnUnitInternal(state, 'saldiran', 'piyade', firstSec.x - 175, firstSec.y - 24, true);
  spawnUnitInternal(state, 'saldiran', 'piyade', firstSec.x - 175, firstSec.y + 24, true);

  return state;
}

export interface SpawnResult {
  ok: boolean;
  reason?: string;
  unit?: GameUnit;
}

function getActiveSpawnCenter(state: MatchState, side: Side): { x: number; y: number } {
  const activeSec = state.sectors[Math.min(state.activeSectorIndex, state.sectors.length - 1)];
  if (side === 'saldiran') {
    if (state.lastCapturedSectorIndex >= 0) {
      const fallen = state.sectors[state.lastCapturedSectorIndex];
      return { x: fallen.x, y: fallen.y };
    }
    return { x: ATTACKER_HQ_X + 95, y: ATTACKER_HQ_Y };
  }
  return { x: activeSec.x + 150, y: activeSec.y };
}

export function spawnUnit(
  state: MatchState,
  side: Side,
  defId: string,
  requestedX?: number,
  requestedY?: number,
  free = false
): SpawnResult {
  if (state.status !== 'active') {
    return { ok: false, reason: 'Maç sona erdi.' };
  }
  const def = UNIT_MAP[defId];
  if (!def) {
    return { ok: false, reason: 'Geçersiz birlik türü.' };
  }

  const sideStats = state[side];
  const allowedList = side === 'saldiran' ? state.unlockedSaldiran : state.unlockedSavunan;
  if (!free && !sideStats.isBot && !allowedList.includes(defId)) {
    return { ok: false, reason: 'Bu birlik henüz kilitli.' };
  }

  const cdLeft = sideStats.deployCooldowns?.[defId] ?? 0;
  if (!free && cdLeft > 0.01) {
    return {
      ok: false,
      reason: `${def.shortName} tekrar hazır değil (${cdLeft >= 10 ? Math.ceil(cdLeft) : cdLeft.toFixed(1)} sn).`,
    };
  }

  if (!free && sideStats.money < def.deployCost) {
    return { ok: false, reason: 'Yetersiz maç parası.' };
  }

  const base = getActiveSpawnCenter(state, side);
  let spawnX = base.x + (Math.random() - 0.5) * 90;
  let spawnY = Math.max(85, Math.min(WORLD_HEIGHT - 85, base.y + (Math.random() - 0.5) * 140));

  if (typeof requestedX === 'number' && Number.isFinite(requestedX)) {
    // Allow spawning near player's current forward rally/sector zone
    spawnX = Math.max(base.x - 140, Math.min(base.x + 140, requestedX));
  }
  if (typeof requestedY === 'number' && Number.isFinite(requestedY)) {
    spawnY = Math.max(70, Math.min(WORLD_HEIGHT - 70, requestedY));
  }

  spawnX = Math.max(52, Math.min(WORLD_WIDTH - 52, spawnX));

  if (def.category === 'air') {
    const activeSec = state.sectors[Math.min(state.activeSectorIndex, state.sectors.length - 1)];
    spawnX = side === 'saldiran' ? Math.max(50, activeSec.x - 360) : Math.min(WORLD_WIDTH - 50, activeSec.x + 360);
  }

  if (!free) {
    sideStats.money -= def.deployCost;
    sideStats.unitsSpawned += 1;
    if (!sideStats.deployCooldowns) sideStats.deployCooldowns = {};
    if (def.deployCooldown > 0) {
      sideStats.deployCooldowns[defId] = def.deployCooldown;
    }
  }

  const unit = spawnUnitInternal(state, side, defId, spawnX, spawnY, false);
  return { ok: true, unit };
}

function spawnUnitInternal(
  state: MatchState,
  side: Side,
  defId: string,
  x: number,
  y: number,
  silent: boolean
): GameUnit {
  const def = UNIT_MAP[defId];
  const commander = COMMANDER_MAP[state[side].commanderId] ?? COMMANDER_MAP.mehmet;
  const maxHp = Math.round(def.hp * commander.hpMultiplier);
  const angle = side === 'saldiran' ? 0 : Math.PI;
  const unit: GameUnit = {
    id: `u${state.nextEntityId++}`,
    defId,
    side,
    x,
    y,
    vx: 0,
    vy: 0,
    hp: maxHp,
    maxHp,
    angle,
    turretAngle: angle,
    fireTimer: Math.random() * 0.35,
    targetId: null,
    orbitAngle: Math.random() * Math.PI * 2,
    radarAngle: Math.random() * Math.PI * 2,
    hitFlash: 0,
    recoil: 0,
    stride: Math.random() * Math.PI * 2,
  };
  state.units.push(unit);

  if (!silent && def.category !== 'air') {
    pushFx(state, {
      kind: 'smoke',
      x,
      y,
      size: def.radius * 1.4,
      maxAge: 0.45,
    });
  }
  return unit;
}

export function deployStorePack(
  state: MatchState,
  side: Side,
  packId: string,
  unitIdOrEntries: string | PackEntry[],
  quantity = 1
): SpawnResult {
  if (state.status !== 'active') return { ok: false, reason: 'Maç sona erdi.' };
  const sideStats = state[side];
  if (sideStats.usedPacks[packId]) {
    return { ok: false, reason: 'Bu paket bu maçta zaten kullanıldı.' };
  }
  const entries: PackEntry[] = Array.isArray(unitIdOrEntries)
    ? unitIdOrEntries
    : [{ unitId: unitIdOrEntries, quantity }];

  const validEntries = entries
    .map((e) => ({ unitId: e.unitId, quantity: Math.max(1, Math.min(10, Math.round(e.quantity || 1))) }))
    .filter((e) => Boolean(UNIT_MAP[e.unitId]));

  if (validEntries.length === 0) return { ok: false, reason: 'Geçersiz paket birimi.' };

  sideStats.usedPacks[packId] = 1;
  let lastUnit: GameUnit | undefined;
  let totalSpawned = 0;
  for (const entry of validEntries) {
    for (let i = 0; i < entry.quantity; i++) {
      if (totalSpawned >= 20) break;
      const res = spawnUnit(state, side, entry.unitId, undefined, undefined, true);
      if (res.unit) {
        lastUnit = res.unit;
        totalSpawned += 1;
      }
    }
  }
  return { ok: true, unit: lastUnit };
}

function pushFx(state: MatchState, fx: Omit<FxEvent, 'id' | 'age'>) {
  if (state.fx.length > 120) {
    state.fx.shift();
  }
  state.fx.push({
    ...fx,
    id: `fx${state.nextEntityId++}`,
    age: 0,
  });
}

export interface StepCallbacks {
  onShot?: (kind: string, side: Side) => void;
  onExplosion?: (size: number, side: Side) => void;
  onCapture?: (sectorName: string, newOwner: Side, locked?: boolean) => void;
  onHqAlert?: (msg: string) => void;
  onHqUnderAttack?: () => void;
  onSectorEntered?: (sectorName: string, isFinal: boolean) => void;
  onPhaseChange?: (phase: 'combat' | 'regroup', sectorName: string) => void;
}

interface MatchVoiceTracker {
  lastHqAlertTime: number;
  lastSectorEnterTime: number;
  sectorWasOccupiedByAttacker: boolean;
  lastTrackedSectorIndex: number;
}

const voiceTrackers = new WeakMap<MatchState, MatchVoiceTracker>();

function getVoiceTracker(state: MatchState): MatchVoiceTracker {
  let tr = voiceTrackers.get(state);
  if (!tr) {
    tr = {
      lastHqAlertTime: -999,
      lastSectorEnterTime: -999,
      sectorWasOccupiedByAttacker: false,
      lastTrackedSectorIndex: state.activeSectorIndex,
    };
    voiceTrackers.set(state, tr);
  }
  return tr;
}

function getBotSpawnDelay(diff: BotDifficulty): number {
  if (diff === 'kolay') return 2.9 + Math.random() * 1.4;
  if (diff === 'orta') return 1.9 + Math.random() * 1.1;
  return 1.3 + Math.random() * 0.8;
}

export function stepMatchState(state: MatchState, rawDt: number, cb?: StepCallbacks): void {
  if (state.status !== 'active') return;
  const dt = Math.min(0.08, Math.max(0.001, rawDt));

  state.timeElapsed += dt;
  state.timeRemaining = Math.max(0, state.timeRemaining - dt);

  for (const sKey of ['saldiran', 'savunan'] as const) {
    const cds = state[sKey].deployCooldowns;
    if (!cds) continue;
    for (const [uid, rem] of Object.entries(cds)) {
      const next = rem - dt;
      if (next <= 0) delete cds[uid];
      else cds[uid] = next;
    }
  }

  const activeSector = state.sectors[Math.min(state.activeSectorIndex, state.sectors.length - 1)];

  // Handle tactical REGROUP phase after a sector falls permanently:
  // Saldıran waits at fallen sector; Savunan withdraws & sets up defense at NEXT sector!
  if (state.battlePhase === 'regroup') {
    state.regroupTimer = Math.max(0, state.regroupTimer - dt);
    const fallenSector =
      state.lastCapturedSectorIndex >= 0 ? state.sectors[state.lastCapturedSectorIndex] : null;

    for (const unit of state.units) {
      const def = UNIT_MAP[unit.defId];
      if (!def) continue;
      if (def.category === 'air') {
        unit.orbitAngle += dt * 0.65;
        const center = fallenSector ?? activeSector;
        const gx = center.x + Math.cos(unit.orbitAngle) * 200;
        const gy = center.y + Math.sin(unit.orbitAngle * 1.3) * 140;
        unit.angle = lerpAngle(unit.angle, Math.atan2(gy - unit.y, gx - unit.x), dt * 3);
        unit.x += Math.cos(unit.angle) * def.speed * 0.75 * dt;
        unit.y += Math.sin(unit.angle) * def.speed * 0.75 * dt;
        continue;
      }

      const laneOffset = ((unit.id.charCodeAt(1) % 5) - 2) * 22;
      const goal =
        unit.side === 'saldiran' && fallenSector
          ? { x: fallenSector.x + ((unit.id.charCodeAt(1) % 3) - 1) * 18, y: fallenSector.y + laneOffset }
          : { x: activeSector.x + 18, y: activeSector.y + laneOffset };

      const dx = goal.x - unit.x;
      const dy = goal.y - unit.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 14) {
        const moveAngle = Math.atan2(dy, dx);
        unit.angle = lerpAngle(unit.angle, moveAngle, dt * 6);
        unit.turretAngle = unit.angle;
        const moveSpeed = def.speed * 1.55; // Rapid tactical reposition during regroup
        unit.x += (dx / dist) * moveSpeed * dt;
        unit.y += (dy / dist) * moveSpeed * dt;
        unit.stride += dt * (moveSpeed * 0.2);
      }
    }

    // Update FX
    for (let i = state.fx.length - 1; i >= 0; i--) {
      state.fx[i].age += dt;
      if (state.fx[i].age >= state.fx[i].maxAge) state.fx.splice(i, 1);
    }

    if (state.regroupTimer <= 0) {
      state.battlePhase = 'combat';
      cb?.onPhaseChange?.('combat', activeSector.name);
      pushFx(state, {
        kind: 'floating_text',
        x: activeSector.x,
        y: activeSector.y - 44,
        text: 'TAARRUZ BAŞLADI!',
        color: '#f59e0b',
        size: 18,
        maxAge: 1.8,
      });
    }
    return;
  }

  // Passive Income
  const cmdSal = COMMANDER_MAP[state.saldiran.commanderId] ?? COMMANDER_MAP.mehmet;
  const cmdSav = COMMANDER_MAP[state.savunan.commanderId] ?? COMMANDER_MAP.mehmet;
  const salLockedCount = state.sectors.filter((s) => s.status === 'attacker_locked').length;
  const savHeldCount = state.sectors.length - salLockedCount;

  const botIncomeFactor = (side: Side) => {
    if (!state[side].isBot) return 1;
    if (state.botDifficulty === 'kolay') return 0.72;
    if (state.botDifficulty === 'orta') return 0.96;
    return 1.18;
  };

  state.saldiran.money += (16 + salLockedCount * 4) * cmdSal.incomeMultiplier * botIncomeFactor('saldiran') * dt;
  state.savunan.money += (21 + savHeldCount * 3.5) * cmdSav.incomeMultiplier * botIncomeFactor('savunan') * dt;

  // Bot AI
  if (state.saldiran.isBot) {
    state.botTimerSaldiran -= dt;
    if (state.botTimerSaldiran <= 0) {
      runTacticalBot(state, 'saldiran');
      state.botTimerSaldiran = getBotSpawnDelay(state.botDifficulty);
    }
  }
  if (state.savunan.isBot) {
    state.botTimerSavunan -= dt;
    if (state.botTimerSavunan <= 0) {
      runTacticalBot(state, 'savunan');
      state.botTimerSavunan = getBotSpawnDelay(state.botDifficulty);
    }
  }

  const unitMap = new Map<string, GameUnit>();
  for (const u of state.units) unitMap.set(u.id, u);

  // Restrict engagement strictly around ACTIVE sector zone (wide battlefield clarity!)
  const engageCenterX = activeSector.x;
  const engageRadius = 460;

  for (const unit of state.units) {
    const def = UNIT_MAP[unit.defId];
    if (!def) continue;

    unit.hitFlash = Math.max(0, unit.hitFlash - dt * 5);
    unit.recoil = Math.max(0, unit.recoil - dt * 6);
    unit.fireTimer = Math.max(0, unit.fireTimer - dt);
    unit.radarAngle += dt * 3.6;

    // Select closest valid enemy target near the active frontline
    let target: GameUnit | null = null;
    if (unit.targetId) {
      const existing = unitMap.get(unit.targetId);
      if (existing && existing.hp > 0 && existing.side !== unit.side) {
        const eDef = UNIT_MAP[existing.defId];
        if (eDef && canUnitTarget(def, eDef)) {
          const dist = Math.hypot(existing.x - unit.x, existing.y - unit.y);
          if (dist <= def.range * 1.45) target = existing;
        }
      }
    }

    if (!target) {
      let bestDist = Infinity;
      for (const other of state.units) {
        if (other.side === unit.side || other.hp <= 0) continue;
        const oDef = UNIT_MAP[other.defId];
        if (!oDef || !canUnitTarget(def, oDef)) continue;
        // Only lock onto targets fighting in/near active sector (or HQ defense before S1 drops)
        const inActiveFight =
          Math.abs(other.x - engageCenterX) <= engageRadius ||
          (!state.hqProtected && other.x < 460);
        if (!inActiveFight && def.category !== 'air') continue;
        const d = Math.hypot(other.x - unit.x, other.y - unit.y);
        if (d < bestDist) {
          bestDist = d;
          target = other;
        }
      }
      unit.targetId = target ? target.id : null;
    }

    // Air units orbit exclusively over the ACTIVE sector (or assault Attacker HQ if field is empty before S1 falls)
    if (def.category === 'air') {
      const canAirAssaultHq =
        unit.side === 'savunan' &&
        !state.hqProtected &&
        activeSector.index === 0 &&
        !target &&
        !state.units.some((u) => u.side === 'saldiran' && u.hp > 0 && u.x <= activeSector.x + 220);

      unit.orbitAngle += dt * (target || canAirAssaultHq ? 0.92 : 0.68);
      let goalX = activeSector.x + Math.cos(unit.orbitAngle) * 210;
      let goalY = activeSector.y + Math.sin(unit.orbitAngle * 1.35) * 165;
      if (target) {
        goalX = target.x + Math.cos(unit.orbitAngle) * 135;
        goalY = target.y + Math.sin(unit.orbitAngle) * 115;
      } else if (canAirAssaultHq) {
        goalX = ATTACKER_HQ_X + Math.cos(unit.orbitAngle) * 145;
        goalY = ATTACKER_HQ_Y + Math.sin(unit.orbitAngle * 1.2) * 120;
      }

      const desiredAngle = Math.atan2(goalY - unit.y, goalX - unit.x);
      unit.angle = lerpAngle(unit.angle, desiredAngle, dt * 3.5);
      unit.turretAngle = target
        ? Math.atan2(target.y - unit.y, target.x - unit.x)
        : canAirAssaultHq
          ? Math.atan2(ATTACKER_HQ_Y - unit.y, ATTACKER_HQ_X - unit.x)
          : unit.angle;
      unit.x = Math.max(40, Math.min(WORLD_WIDTH - 40, unit.x + Math.cos(unit.angle) * def.speed * dt));
      unit.y = Math.max(45, Math.min(WORLD_HEIGHT - 45, unit.y + Math.sin(unit.angle) * def.speed * dt));

      if (target && Math.hypot(target.x - unit.x, target.y - unit.y) <= def.range && unit.fireTimer <= 0) {
        const targetCategory = UNIT_MAP[target.defId]?.category;
        fireProjectile(state, unit, target.x, target.y, target.id, false, def, 'jet_missile', cb, targetCategory);
      } else if (
        canAirAssaultHq &&
        Math.hypot(ATTACKER_HQ_X - unit.x, ATTACKER_HQ_Y - unit.y) <= def.range + ATTACKER_HQ_RADIUS * 0.6 &&
        unit.fireTimer <= 0
      ) {
        fireProjectile(state, unit, ATTACKER_HQ_X, ATTACKER_HQ_Y, null, true, def, 'jet_missile', cb);
      }
      continue;
    }

    // Defender can assault Attacker HQ while first sector is unprotected (and field is clear for tanks/APCs)
    const hasAttackerGroundThreat = state.units.some(
      (u) =>
        u.side === 'saldiran' &&
        u.hp > 0 &&
        UNIT_MAP[u.defId]?.category !== 'air' &&
        u.x <= activeSector.x + 140
    );
    const distToHq = Math.hypot(ATTACKER_HQ_X - unit.x, ATTACKER_HQ_Y - unit.y);
    const canShootHq =
      unit.side === 'savunan' &&
      !state.hqProtected &&
      def.targetMode !== 'air_only' &&
      !target &&
      (!hasAttackerGroundThreat || def.category === 'soldier') &&
      distToHq <= def.range + ATTACKER_HQ_RADIUS * 0.6;

    const targetDist = target ? Math.hypot(target.x - unit.x, target.y - unit.y) : Infinity;

    if (target && targetDist <= def.range) {
      unit.vx = 0;
      unit.vy = 0;
      const aimAngle = Math.atan2(target.y - unit.y, target.x - unit.x);
      unit.turretAngle = lerpAngle(unit.turretAngle, aimAngle, dt * 9);
      if (def.category === 'soldier') unit.angle = unit.turretAngle;

      if (unit.fireTimer <= 0) {
        const projKind =
          def.id === 'antitank'
            ? 'at4'
            : def.id === 'antiucak' || def.id === 'fvs1'
              ? 'stinger'
              : def.category === 'ground_vehicle'
                ? 'shell'
                : 'bullet';
        const targetCategory = UNIT_MAP[target.defId]?.category;
        fireProjectile(state, unit, target.x, target.y, target.id, false, def, projKind, cb, targetCategory);
      }
    } else if (canShootHq) {
      unit.vx = 0;
      unit.vy = 0;
      const aimAngle = Math.atan2(ATTACKER_HQ_Y - unit.y, ATTACKER_HQ_X - unit.x);
      unit.turretAngle = lerpAngle(unit.turretAngle, aimAngle, dt * 9);
      if (def.category === 'soldier') unit.angle = unit.turretAngle;
      if (unit.fireTimer <= 0) {
        fireProjectile(state, unit, ATTACKER_HQ_X, ATTACKER_HQ_Y, null, true, def, def.category === 'ground_vehicle' ? 'shell' : 'bullet', cb);
      }
    } else {
      const goal = getUnitGoal(state, unit, target, activeSector, def);
      const dx = goal.x - unit.x;
      const dy = goal.y - unit.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 14) {
        const moveAngle = Math.atan2(dy, dx);
        unit.angle = lerpAngle(unit.angle, moveAngle, dt * 6);
        unit.turretAngle = lerpAngle(unit.turretAngle, moveAngle, dt * 5);
        unit.vx = (dx / dist) * def.speed;
        unit.vy = (dy / dist) * def.speed;
        unit.x += unit.vx * dt;
        unit.y += unit.vy * dt;
        unit.stride += dt * (def.speed * 0.24);
      } else {
        unit.vx = 0;
        unit.vy = 0;
      }
    }

    // Soft separation between ground units
    for (const other of state.units) {
      if (other.id === unit.id) continue;
      const oDef = UNIT_MAP[other.defId];
      if (!oDef || oDef.category === 'air') continue;
      const dx = unit.x - other.x;
      const dy = unit.y - other.y;
      const d = Math.hypot(dx, dy);
      const minDist = (def.radius + oDef.radius) * 0.92;
      if (d > 0.01 && d < minDist) {
        const push = (minDist - d) * 0.35;
        unit.x += (dx / d) * push;
        unit.y += (dy / d) * push;
      }
    }

    unit.x = Math.max(40, Math.min(WORLD_WIDTH - 40, unit.x));
    unit.y = Math.max(50, Math.min(WORLD_HEIGHT - 50, unit.y));
  }

  // Projectiles
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    if (p.targetId) {
      const target = unitMap.get(p.targetId);
      if (target && target.hp > 0) {
        p.tx = target.x;
        p.ty = target.y;
      }
    }
    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const dist = Math.hypot(dx, dy);
    const step = p.speed * dt;

    if (dist <= step + 8) {
      if (p.targetHq && !state.hqProtected) {
        state.attackerHqHp = Math.max(0, state.attackerHqHp - p.damage);
        const tr = getVoiceTracker(state);
        if (state.timeElapsed - tr.lastHqAlertTime > 26) {
          tr.lastHqAlertTime = state.timeElapsed;
          cb?.onHqUnderAttack?.();
        }
        pushFx(state, {
          kind: 'explosion',
          x: ATTACKER_HQ_X + (Math.random() - 0.5) * 32,
          y: ATTACKER_HQ_Y + (Math.random() - 0.5) * 32,
          size: p.kind === 'jet_missile' ? 32 : p.kind === 'shell' ? 24 : 12,
          maxAge: 0.38,
        });
        if (p.kind !== 'bullet') cb?.onExplosion?.(0.9, p.side);
      } else if (p.targetId) {
        const target = unitMap.get(p.targetId);
        if (target && target.hp > 0) {
          applyDamage(state, p.side, target, p.damage, cb);
        }
      }

      if (p.kind !== 'bullet') {
        pushFx(state, {
          kind: 'explosion',
          x: p.tx,
          y: p.ty,
          size: p.kind === 'jet_missile' ? 32 : p.kind === 'at4' ? 28 : 22,
          maxAge: 0.45,
        });
        cb?.onExplosion?.(p.kind === 'jet_missile' ? 1.15 : p.kind === 'at4' ? 1.0 : 0.72, p.side);
      }
      state.projectiles.splice(i, 1);
    } else {
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
      p.progress = Math.min(1, p.progress + dt * 2.5);
    }
  }

  for (let i = state.units.length - 1; i >= 0; i--) {
    if (state.units[i].hp <= 0) state.units.splice(i, 1);
  }

  // HQ 30-second occupation rule (ACTIVE ONLY before S1 falls permanently!)
  if (!state.hqProtected) {
    const defendersInHq = state.units.filter((u) => {
      if (u.side !== 'savunan') return false;
      const d = UNIT_MAP[u.defId];
      if (!d || d.category === 'air') return false;
      return Math.hypot(u.x - ATTACKER_HQ_X, u.y - ATTACKER_HQ_Y) <= ATTACKER_HQ_RADIUS + 20;
    }).length;

    const wasOccupied = state.hqOccupied;
    state.hqOccupied = defendersInHq > 0;
    if (state.hqOccupied) {
      if (!wasOccupied) {
        cb?.onHqAlert?.('Saldıran Karargahı işgal altında! 30 sn içinde temizle!');
        const tr = getVoiceTracker(state);
        if (state.timeElapsed - tr.lastHqAlertTime > 22) {
          tr.lastHqAlertTime = state.timeElapsed;
          cb?.onHqUnderAttack?.();
        }
      }
      state.hqOccupationTimer = Math.max(0, state.hqOccupationTimer - dt);
    } else {
      state.hqOccupationTimer = Math.min(HQ_OCCUPATION_DURATION, state.hqOccupationTimer + dt * 2.2);
    }
  } else {
    state.hqOccupied = false;
    state.hqOccupationTimer = HQ_OCCUPATION_DURATION;
  }

  // Count ground units per sector
  for (const sector of state.sectors) {
    let salCount = 0;
    let savCount = 0;
    for (const u of state.units) {
      const d = UNIT_MAP[u.defId];
      if (!d || d.category === 'air') continue;
      if (Math.hypot(u.x - sector.x, u.y - sector.y) <= sector.radius + 18) {
        if (u.side === 'saldiran') salCount += 1;
        else savCount += 1;
      }
    }
    sector.salCount = salCount;
    sector.savCount = savCount;
    sector.contested = salCount > 0 && savCount > 0;
  }

  // Sequential active sector capture & 15s hold-to-lock
  if (activeSector && activeSector.status !== 'attacker_locked') {
    const { salCount, savCount } = activeSector;
    const tr = getVoiceTracker(state);
    if (tr.lastTrackedSectorIndex !== activeSector.index) {
      tr.lastTrackedSectorIndex = activeSector.index;
      tr.sectorWasOccupiedByAttacker = false;
    }

    if (activeSector.status === 'defender_held') {
      if (salCount > 0 && !tr.sectorWasOccupiedByAttacker) {
        tr.sectorWasOccupiedByAttacker = true;
        if (state.timeElapsed - tr.lastSectorEnterTime > 12) {
          tr.lastSectorEnterTime = state.timeElapsed;
          cb?.onSectorEntered?.(activeSector.name, activeSector.index === state.sectors.length - 1);
        }
      } else if (salCount === 0 && activeSector.captureProgress <= 0) {
        tr.sectorWasOccupiedByAttacker = false;
      }

      if (salCount > 0 && savCount === 0) {
        activeSector.captureProgress = Math.min(100, activeSector.captureProgress + (100 / SECTOR_EMPTY_CAPTURE_TIME) * dt);
      } else if (salCount > 0 && savCount > 0) {
        const rate20 = 100 / SECTOR_CONTESTED_CAPTURE_TIME;
        if (salCount > savCount) activeSector.captureProgress = Math.min(100, activeSector.captureProgress + rate20 * dt);
        else if (savCount > salCount) activeSector.captureProgress = Math.max(0, activeSector.captureProgress - rate20 * dt);
      } else if (salCount === 0 && savCount > 0) {
        activeSector.captureProgress = Math.max(0, activeSector.captureProgress - (100 / SECTOR_CONTESTED_CAPTURE_TIME) * dt);
      }

      if (activeSector.captureProgress >= 100) {
        activeSector.status = 'attacker_holding';
        activeSector.owner = 'saldiran';
        activeSector.holdTimer = SECTOR_HOLD_DURATION;
        pushFx(state, {
          kind: 'floating_text',
          x: activeSector.x,
          y: activeSector.y - 38,
          text: '15 sn Koru!',
          color: '#f59e0b',
          size: 16,
          maxAge: 1.6,
        });
        cb?.onCapture?.(activeSector.name, 'saldiran', false);
      }
    } else if (activeSector.status === 'attacker_holding') {
      if (savCount > salCount) {
        activeSector.captureProgress = Math.max(0, activeSector.captureProgress - (100 / SECTOR_CONTESTED_CAPTURE_TIME) * dt);
        if (activeSector.captureProgress <= 0) {
          activeSector.status = 'defender_held';
          activeSector.owner = 'savunan';
          activeSector.holdTimer = SECTOR_HOLD_DURATION;
          cb?.onCapture?.(activeSector.name, 'savunan', false);
        }
      } else {
        activeSector.holdTimer = Math.max(0, activeSector.holdTimer - dt);
        if (activeSector.holdTimer <= 0) {
          activeSector.status = 'attacker_locked';
          activeSector.owner = 'saldiran';
          activeSector.captureProgress = 100;
          state.lastCapturedSectorIndex = activeSector.index;

          if (state.attackerPower < MAX_ATTACKER_POWER) {
            state.attackerPower = Math.min(MAX_ATTACKER_POWER, state.attackerPower + SECTOR_CAPTURE_POWER_REWARD);
          }

          if (activeSector.index === 0) {
            state.hqProtected = true;
            state.hqOccupied = false;
            cb?.onHqAlert?.('İlk sektör alındı! Saldıran Karargahı artık ele geçirilemez.');
          }

          cb?.onCapture?.(activeSector.name, 'saldiran', true);

          if (state.activeSectorIndex < state.sectors.length - 1) {
            state.activeSectorIndex += 1;
            // Trigger REGROUP phase: attackers HOLD at fallen sector while defenders deploy to NEXT sector!
            state.battlePhase = 'regroup';
            state.regroupTimer = REGROUP_DURATION;
            state.projectiles = [];
            cb?.onPhaseChange?.('regroup', state.sectors[state.activeSectorIndex].name);
          }
        }
      }
    }
  }

  for (let i = state.fx.length - 1; i >= 0; i--) {
    state.fx[i].age += dt;
    if (state.fx[i].age >= state.fx[i].maxAge) state.fx.splice(i, 1);
  }

  // Victory conditions
  const allLocked = state.sectors.every((s) => s.status === 'attacker_locked');
  if (allLocked) {
    state.status = 'finished';
    state.winner = 'saldiran';
    state.finishReason = 'Saldıran taraf 5 sektörün tamamını kalıcı olarak ele geçirdi!';
  } else if (!state.hqProtected && state.hqOccupationTimer <= 0) {
    state.status = 'finished';
    state.winner = 'savunan';
    state.finishReason = 'Saldıran Karargahı 30 sn içinde temizlenemedi ve düştü!';
  } else if (!state.hqProtected && state.attackerHqHp <= 0) {
    state.status = 'finished';
    state.winner = 'savunan';
    state.finishReason = `Saldıran Karargahının canı (${ATTACKER_HQ_MAX_HP}) tükendi ve yıkıldı!`;
  } else if (state.attackerPower <= 0) {
    state.attackerPower = 0;
    state.status = 'finished';
    state.winner = 'savunan';
    state.finishReason = 'Saldıran tarafın gücü tükendi! Savunma hattı korundu.';
  } else if (state.timeRemaining <= 0) {
    state.status = 'finished';
    state.winner = 'savunan';
    state.finishReason = 'Süre doldu! Savunan taraf sektörlerini korudu.';
  }
}

function getUnitGoal(
  state: MatchState,
  unit: GameUnit,
  target: GameUnit | null,
  activeSector: { x: number; y: number; index: number },
  def: { category: string; targetMode: string }
): { x: number; y: number } {
  if (target) return { x: target.x, y: target.y };

  if (unit.side === 'saldiran') {
    if (state.hqOccupied && !state.hqProtected && Math.hypot(unit.x - ATTACKER_HQ_X, unit.y - ATTACKER_HQ_Y) < 380) {
      return { x: ATTACKER_HQ_X + 20, y: ATTACKER_HQ_Y };
    }
    const offset = ((unit.id.charCodeAt(1) % 5) - 2) * 14;
    return { x: activeSector.x, y: activeSector.y + offset };
  }

  // Defender stays STRICTLY at the active frontline sector
  if (def.targetMode === 'air_only') {
    return { x: activeSector.x + 95, y: activeSector.y };
  }
  const laneOffset = ((unit.id.charCodeAt(1) % 5) - 2) * 16;
  const isHqAssaultVehicle = def.category === 'ground_vehicle' && def.targetMode !== 'air_only';
  const fieldEmptyForHq = !state.units.some(
    (u) =>
      u.side === 'saldiran' &&
      u.hp > 0 &&
      UNIT_MAP[u.defId]?.category !== 'air' &&
      u.x <= activeSector.x + 140
  );
  if (
    !state.hqProtected &&
    activeSector.index === 0 &&
    ((isHqAssaultVehicle && fieldEmptyForHq) ||
      (unit.x < activeSector.x - 24 && state.saldiran.unitsSpawned >= 4))
  ) {
    return { x: ATTACKER_HQ_X + 65, y: ATTACKER_HQ_Y + laneOffset };
  }
  return { x: activeSector.x + 14, y: activeSector.y + laneOffset };
}

function fireProjectile(
  state: MatchState,
  attacker: GameUnit,
  tx: number,
  ty: number,
  targetId: string | null,
  targetHq: boolean,
  def: { category?: string; damage: number; fireCooldown: number },
  kind: 'bullet' | 'shell' | 'at4' | 'stinger' | 'jet_missile',
  cb?: StepCallbacks,
  targetCategory?: string
) {
  const commander = COMMANDER_MAP[state[attacker.side].commanderId] ?? COMMANDER_MAP.mehmet;
  let damage = Math.round(def.damage * commander.damageMultiplier);
  if ((def.category === 'ground_vehicle' || def.category === 'air') && targetCategory === 'soldier') {
    damage = Math.max(1, Math.round(damage * 0.5));
  }
  attacker.fireTimer = def.fireCooldown;
  attacker.recoil = 1;

  const speed =
    kind === 'bullet' ? 720 : kind === 'shell' ? 490 : kind === 'at4' ? 390 : kind === 'stinger' ? 450 : 520;

  state.projectiles.push({
    id: `p${state.nextEntityId++}`,
    side: attacker.side,
    kind,
    x: attacker.x + Math.cos(attacker.turretAngle) * 14,
    y: attacker.y + Math.sin(attacker.turretAngle) * 14,
    tx,
    ty,
    targetId,
    targetHq,
    damage,
    speed,
    progress: 0,
  });

  if (kind !== 'bullet') {
    pushFx(state, {
      kind: 'muzzle',
      x: attacker.x + Math.cos(attacker.turretAngle) * 18,
      y: attacker.y + Math.sin(attacker.turretAngle) * 18,
      size: kind === 'shell' ? 15 : 11,
      maxAge: 0.16,
    });
  }

  const soundGroup =
    def.category === 'air' ? 'air' : def.category === 'ground_vehicle' ? 'tank' : 'infantry';
  cb?.onShot?.(soundGroup, attacker.side);
}

function applyDamage(
  state: MatchState,
  attackerSide: Side,
  target: GameUnit,
  damage: number,
  cb?: StepCallbacks
) {
  const prevHp = target.hp;
  target.hp -= damage;
  target.hitFlash = 1;

  if (prevHp > 0 && target.hp <= 0) {
    const tDef = UNIT_MAP[target.defId];
    if (!tDef) return;
    const scorer = state[attackerSide];

    if (tDef.category === 'soldier') {
      scorer.money += SOLDIER_KILL_REWARD;
      scorer.kills += 1;
      pushFx(state, { kind: 'smoke', x: target.x, y: target.y, size: 16, maxAge: 0.4 });
      pushFx(state, { kind: 'floating_text', x: target.x, y: target.y - 14, text: `+${SOLDIER_KILL_REWARD}`, color: '#a3e635', side: attackerSide, size: 13, maxAge: 0.85 });
    } else if (tDef.category === 'ground_vehicle') {
      scorer.money += TANK_KILL_REWARD;
      scorer.vehiclesDestroyed += 1;
      pushFx(state, { kind: 'explosion', x: target.x, y: target.y, size: 50, maxAge: 0.7 });
      pushFx(state, { kind: 'floating_text', x: target.x, y: target.y - 18, text: `+${TANK_KILL_REWARD}`, color: '#fbbf24', side: attackerSide, size: 15, maxAge: 1.05 });
      cb?.onExplosion?.(1.3, attackerSide);
    } else {
      scorer.money += JET_KILL_REWARD;
      scorer.vehiclesDestroyed += 1;
      pushFx(state, { kind: 'explosion', x: target.x, y: target.y, size: 58, maxAge: 0.75 });
      pushFx(state, { kind: 'floating_text', x: target.x, y: target.y - 20, text: `+${JET_KILL_REWARD}`, color: '#38bdf8', side: attackerSide, size: 16, maxAge: 1.1 });
      cb?.onExplosion?.(1.5, attackerSide);
    }

    if (target.side === 'saldiran') {
      state.attackerPower = Math.max(0, state.attackerPower - tDef.powerLoss);
    }
  }
}

function runTacticalBot(state: MatchState, side: Side) {
  const diff = state.botDifficulty;
  const myStats = state[side];
  const enemySide: Side = side === 'saldiran' ? 'savunan' : 'saldiran';
  const myUnits = state.units.filter((u) => u.side === side);
  const enemyUnits = state.units.filter((u) => u.side === enemySide);

  const cap = diff === 'kolay' ? 12 : diff === 'orta' ? 18 : 26;
  if (myUnits.length >= cap) return;

  const enemyTanks = enemyUnits.filter((u) => UNIT_MAP[u.defId]?.category === 'ground_vehicle').length;
  const enemyJets = enemyUnits.filter((u) => UNIT_MAP[u.defId]?.category === 'air').length;
  const myAT = myUnits.filter((u) => u.defId === 'antitank').length;
  const myAA = myUnits.filter((u) => u.defId === 'antiucak' || u.defId === 'fvs1').length;
  const myTanks = myUnits.filter((u) => UNIT_MAP[u.defId]?.category === 'ground_vehicle' && u.defId !== 'fvs1').length;
  const myJets = myUnits.filter((u) => UNIT_MAP[u.defId]?.category === 'air').length;

  if (diff !== 'kolay' && enemyJets > 0 && myAA < enemyJets + (diff === 'zor' ? 1 : 0)) {
    if (myStats.money >= 500 && Math.random() < (diff === 'zor' ? 0.75 : 0.45)) {
      spawnUnit(state, side, 'fvs1');
      return;
    }
    if (myStats.money >= 200) {
      spawnUnit(state, side, 'antiucak');
      return;
    }
  }

  if (diff !== 'kolay' && enemyTanks > 0 && myAT < enemyTanks + (diff === 'zor' ? 1 : 0) && myStats.money >= 200) {
    spawnUnit(state, side, 'antitank');
    return;
  }

  if (myStats.money >= 1000 && myJets === 0) {
    const jetChance = diff === 'kolay' ? 0.14 : diff === 'orta' ? 0.45 : 0.85;
    if (Math.random() < jetChance) {
      const choices = diff === 'zor' ? ['kaan', 'f16', 'f35', 'f4'] : ['kaan'];
      spawnUnit(state, side, choices[Math.floor(Math.random() * choices.length)]);
      return;
    }
  }

  const tankLimit = diff === 'kolay' ? 1 : diff === 'orta' ? 2 : 4;
  if (myStats.money >= 550 && myTanks < tankLimit) {
    const tankChance = diff === 'kolay' ? 0.28 : diff === 'orta' ? 0.55 : 0.78;
    if (Math.random() < tankChance) {
      const pool = diff === 'zor' ? ['altay', 'leopard2', 'fvs', 'asd'] : ['altay', 'fvs'];
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (myStats.money >= (UNIT_MAP[pick]?.deployCost ?? 9999)) {
        spawnUnit(state, side, pick);
        return;
      }
      spawnUnit(state, side, 'altay');
      return;
    }
  }

  if (diff === 'zor' && myStats.money >= 175 && Math.random() < 0.36) {
    spawnUnit(state, side, 'akinci');
    return;
  }
  if (diff !== 'kolay' && myStats.money >= 100 && Math.random() < 0.45) {
    spawnUnit(state, side, 'zirhli_piyade');
    return;
  }
  if (diff !== 'kolay' && myStats.money >= 75 && Math.random() < 0.52) {
    spawnUnit(state, side, 'komando');
    return;
  }
  if (myStats.money >= 50) {
    spawnUnit(state, side, 'piyade');
  }
}

function lerpAngle(current: number, target: number, t: number): number {
  let diff = target - current;
  while (diff < -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return current + diff * Math.min(1, t);
}
