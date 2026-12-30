import { getConnectingStair, getHouseFloorIndex, getHouseFloorY } from './houseFloors.ts';
import type { MapDefinition } from './maps/types.ts';
import { resolveCircleCollisionsForMap } from './maps/index.ts';

export type ExtraMonsterKind = 'behind_you' | 'doorkeeper';

export type ExtraMonsterPhase =
  | 'lurk'
  | 'stalk'
  | 'chase'
  | 'door'
  | 'wardrobe'
  | 'warning'
  | 'strike';

export type ExtraMonsterAction = 'spot' | 'door' | 'wardrobe' | 'warn';

export interface ExtraMonsterSnapshot {
  id: string;
  kind: ExtraMonsterKind;
  nameAr: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  active: boolean;
  watched: boolean;
  phase: ExtraMonsterPhase;
  speed?: number;
}

export interface ExtraMonsterServerState extends ExtraMonsterSnapshot {
  targetX: number;
  targetY: number;
  targetZ: number;
  speed: number;
  warningEndsAt: number | null;
  targetPlayerId: string | null;
  lastWarningBroadcastAt: number;
  lastSoundAt: number;
  lastSoundPriority: number;
  patrolWaitUntil: number;
  actionUntil: number;
  pendingDoorId: string | null;
  pendingWardrobeId: string | null;
  doorCooldownUntil: Record<string, number>;
  wardrobeCooldownUntil: Record<string, number>;
  seenEnteringWardrobe: Record<string, string>;
}

const MAX_EXTRA_MONSTERS_PER_ROUND = 2;

const BEHIND_YOU_SPEED = 2.4;
const BEHIND_YOU_RADIUS = 0.36;
const WATCH_DIST = 18.0;
const WATCH_COS_THRESHOLD = 0.56; // ~56 deg half-FOV cone
const WARN_RANGE = 3.2;
const WARN_DURATION_MS = 1_350;
const CATCH_RANGE = 2.15;

const DOORKEEPER_PATROL_SPEED = 1.95;
const DOORKEEPER_CHASE_SPEED = 3.35;
const DOORKEEPER_RADIUS = 0.36;
const DOORKEEPER_VISION_DIST = 13.5;
const DOORKEEPER_VISION_COS = 0.42; // ~65 deg half-cone
const DOORKEEPER_CLOSE_SENSE_DIST = 4.2;
const DOORKEEPER_WARN_RANGE = 2.4;
const DOORKEEPER_CATCH_RANGE = 1.85;
const DOORKEEPER_WARN_MS = 1_050;
const DOORKEEPER_DOOR_OPEN_MS = 850;
const DOORKEEPER_WARDROBE_OPEN_MS = 950;
const DOORKEEPER_HEARING_LOUD = 28;
const DOORKEEPER_HEARING_MED = 20;

function getBehindYouSpawnForMap(
  map?: MapDefinition,
): { x: number; y: number; z: number; yaw: number } {
  if (map?.id === 'school') {
    return { x: 0, y: 0, z: -8.5, yaw: 0 };
  }
  if (map?.id === 'hospital') {
    return { x: -10.5, y: 0, z: 0, yaw: Math.PI * 0.5 };
  }
  return { x: 4.1, y: 0, z: -5.6, yaw: 0 };
}

export function createBehindYouMonster(
  active: boolean,
  map?: MapDefinition,
): ExtraMonsterServerState {
  const spawn = getBehindYouSpawnForMap(map);
  return {
    id: 'extra-behind-you',
    kind: 'behind_you',
    nameAr: 'الواقف وراك',
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    yaw: spawn.yaw,
    active,
    watched: false,
    phase: 'lurk',
    targetX: spawn.x,
    targetY: spawn.y,
    targetZ: spawn.z,
    speed: 0,
    warningEndsAt: null,
    targetPlayerId: null,
    lastWarningBroadcastAt: 0,
    lastSoundAt: 0,
    lastSoundPriority: 0,
    patrolWaitUntil: 0,
    actionUntil: 0,
    pendingDoorId: null,
    pendingWardrobeId: null,
    doorCooldownUntil: {},
    wardrobeCooldownUntil: {},
    seenEnteringWardrobe: {},
  };
}

function getDoorkeeperSpawnForMap(map: MapDefinition): { x: number; y: number; z: number; yaw: number } {
  if (map.id === 'house') {
    return { x: -10.5, y: 0, z: -2.0, yaw: Math.PI * 0.5 };
  }
  if (map.id === 'school') {
    return { x: -10.5, y: 0, z: 0, yaw: Math.PI * 0.5 };
  }
  if (map.id === 'hospital') {
    return { x: 10.5, y: 0, z: 0, yaw: -Math.PI * 0.5 };
  }
  return { x: 0, y: 0, z: -6, yaw: 0 };
}

export function createDoorkeeperMonster(
  map: MapDefinition,
  active: boolean,
): ExtraMonsterServerState {
  const spawn = getDoorkeeperSpawnForMap(map);
  return {
    id: 'extra-doorkeeper',
    kind: 'doorkeeper',
    nameAr: 'البوّاب',
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    yaw: spawn.yaw,
    active,
    watched: false,
    phase: 'stalk',
    targetX: spawn.x,
    targetY: spawn.y,
    targetZ: spawn.z,
    speed: 0,
    warningEndsAt: null,
    targetPlayerId: null,
    lastWarningBroadcastAt: 0,
    lastSoundAt: 0,
    lastSoundPriority: 0,
    patrolWaitUntil: 0,
    actionUntil: 0,
    pendingDoorId: null,
    pendingWardrobeId: null,
    doorCooldownUntil: {},
    wardrobeCooldownUntil: {},
    seenEnteringWardrobe: {},
  };
}

/**
 * Picks up to 2 extra monsters randomly for the current map and mode.
 * Returns [] when host disables extra monsters or during hide-and-seek.
 */
export function pickExtraMonstersForMap(
  map: MapDefinition,
  enabled: boolean,
  activeMode: string,
): ExtraMonsterServerState[] {
  if (!enabled || activeMode === 'hide_seek') return [];

  const pool: ExtraMonsterServerState[] = [];
  if (map.id === 'house' || map.id === 'school' || map.id === 'hospital') {
    pool.push(createDoorkeeperMonster(map, true));
    pool.push(createBehindYouMonster(true, map));
  }

  // Fisher-Yates shuffle & cap at MAX_EXTRA_MONSTERS_PER_ROUND (2)
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, MAX_EXTRA_MONSTERS_PER_ROUND);
}

export function toExtraMonsterSnapshot(
  m: ExtraMonsterServerState | null,
): ExtraMonsterSnapshot | null {
  if (!m || !m.active) return null;
  return {
    id: m.id,
    kind: m.kind,
    nameAr: m.nameAr,
    x: Number(m.x.toFixed(3)),
    y: Number(m.y.toFixed(3)),
    z: Number(m.z.toFixed(3)),
    yaw: Number(m.yaw.toFixed(3)),
    active: m.active,
    watched: m.watched,
    phase: m.phase,
    speed: Number(m.speed.toFixed(2)),
  };
}

export function toExtraMonsterSnapshots(
  monsters: ExtraMonsterServerState[],
): ExtraMonsterSnapshot[] {
  const out: ExtraMonsterSnapshot[] = [];
  for (const m of monsters) {
    const snap = toExtraMonsterSnapshot(m);
    if (snap) out.push(snap);
  }
  return out;
}

export interface MinimalPlayerForExtraMonster {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  caught: boolean;
  hidingInWardrobeId: string | null;
  loudInWardrobeUntil?: number;
}

/**
 * Fast 2D segment-vs-AABB intersection test used for indoor line-of-sight checks.
 */
function segmentIntersectsAABB(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-6) {
    if (ax < minX || ax > maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ax) * inv;
    let t2 = (maxX - ax) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-6) {
    if (az < minZ || az > maxZ) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (minZ - az) * inv;
    let t2 = (maxZ - az) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMax >= tMin;
}

/**
 * Checks whether two points on the same indoor floor have unobstructed line of sight
 * across map walls and CLOSED doors. Open doors do not block sight.
 */
export function hasIndoorLineOfSight(
  map: MapDefinition,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  doors: Record<string, boolean>,
): boolean {
  if (Math.abs(ay - by) > 2.2) return false;
  const halfT = Math.max(0.08, map.wallThickness * 0.48);

  for (const w of map.walls) {
    const wMinY = map.id === 'house' ? getHouseFloorY(w.floor ?? 0) : 0;
    const wMaxY = wMinY + (w.height ?? map.wallHeight);
    if (ay + 1.2 < wMinY || ay + 0.5 > wMaxY) continue;
    const minX = Math.min(w.x1, w.x2) - (w.x1 === w.x2 ? halfT : 0);
    const maxX = Math.max(w.x1, w.x2) + (w.x1 === w.x2 ? halfT : 0);
    const minZ = Math.min(w.z1, w.z2) - (w.z1 === w.z2 ? halfT : 0);
    const maxZ = Math.max(w.z1, w.z2) + (w.z1 === w.z2 ? halfT : 0);
    if (segmentIntersectsAABB(ax, az, bx, bz, minX, maxX, minZ, maxZ)) {
      return false;
    }
  }

  for (const d of map.doors) {
    if (doors[d.id]) continue; // open door lets Doorkeeper see right through
    const dFloor = d.floor ?? 0;
    const dY = map.id === 'house' ? getHouseFloorY(dFloor) : 0;
    if (Math.abs(dY - ay) > 2.2) continue;
    const halfW = d.width * 0.5;
    const minX = d.axis === 'x' ? d.x - halfW : d.x - 0.12;
    const maxX = d.axis === 'x' ? d.x + halfW : d.x + 0.12;
    const minZ = d.axis === 'z' ? d.z - halfW : d.z - 0.12;
    const maxZ = d.axis === 'z' ? d.z + halfW : d.z + 0.12;
    if (segmentIntersectsAABB(ax, az, bx, bz, minX, maxX, minZ, maxZ)) {
      return false;
    }
  }

  return true;
}

export function isPlayerLookingAt(
  p: MinimalPlayerForExtraMonster,
  mx: number,
  my: number,
  mz: number,
  map?: MapDefinition,
  doors?: Record<string, boolean>,
): boolean {
  if (p.caught || p.hidingInWardrobeId) return false;
  if (Math.abs(p.y - my) > 2.25) return false;
  const dx = mx - p.x;
  const dz = mz - p.z;
  const dist = Math.hypot(dx, dz);
  if (dist > WATCH_DIST) return false;
  if (dist >= 0.35) {
    // Player forward vector matches Three.js camera yaw convention
    const fx = -Math.sin(p.yaw);
    const fz = -Math.cos(p.yaw);
    const dot = (dx / dist) * fx + (dz / dist) * fz;
    if (dot < WATCH_COS_THRESHOLD) return false;
  }
  if (map && doors) {
    return hasIndoorLineOfSight(map, p.x, p.y, p.z, mx, my, mz, doors);
  }
  return true;
}

export interface ExtraMonsterStepResult {
  changed: boolean;
  warned: boolean;
  warningAction?: ExtraMonsterAction;
  caughtPlayerId: string | null;
  openedDoorId?: string;
  openedWardrobeId?: string;
  rattledWardrobeId?: string;
}

/**
 * Alerts sound-responsive extra monsters (like "البوّاب") when a LOUD sound occurs.
 * Quiet speech never invokes this function.
 */
export function notifyExtraMonstersSound(
  monsters: ExtraMonsterServerState[],
  map: MapDefinition,
  x: number,
  y: number,
  z: number,
  priority: number,
  now: number,
): void {
  for (const m of monsters) {
    if (!m.active || m.kind !== 'doorkeeper') continue;
    if (m.phase === 'warning' || m.phase === 'strike') continue;

    const floorDiff =
      map.id === 'house' ? Math.abs(getHouseFloorIndex(y) - getHouseFloorIndex(m.y)) : 0;
    const dist = Math.hypot(x - m.x, z - m.z) + floorDiff * 5.2;
    const hearingRange = priority >= 0.75 ? DOORKEEPER_HEARING_LOUD : DOORKEEPER_HEARING_MED;
    if (dist > hearingRange) continue;

    const stale = now - m.lastSoundAt > 2600;
    if (m.phase === 'chase' && !stale && priority + 0.08 < m.lastSoundPriority) continue;

    m.targetX = x;
    m.targetY = map.id === 'house' ? getHouseFloorY(getHouseFloorIndex(y)) : 0;
    m.targetZ = z;
    m.lastSoundAt = now;
    m.lastSoundPriority = priority;
    if (m.phase === 'stalk' || m.phase === 'lurk') {
      m.phase = 'chase';
      m.patrolWaitUntil = 0;
    }
  }
}

/**
 * Shared server-authoritative AI for "الواقف وراك" (House, School, Hospital, non-bloody).
 * Freezes immediately when ANY living player actually sees it (cone + wall/door LOS); creeps when unseen.
 */
export function stepBehindYouMonster(
  m: ExtraMonsterServerState,
  map: MapDefinition,
  players: MinimalPlayerForExtraMonster[],
  doors: Record<string, boolean>,
  dt: number,
  now: number,
): ExtraMonsterStepResult {
  if (!m.active || (map.id !== 'house' && map.id !== 'school' && map.id !== 'hospital')) {
    return { changed: false, warned: false, caughtPlayerId: null };
  }

  const prevWatched = m.watched;
  const prevPhase = m.phase;
  const prevX = m.x;
  const prevZ = m.z;

  const watched = players.some((p) => isPlayerLookingAt(p, m.x, m.y, m.z, map, doors));
  m.watched = watched;

  if (watched) {
    m.phase = 'lurk';
    m.speed = 0;
    m.warningEndsAt = null;
    m.targetPlayerId = null;
    return {
      changed: prevWatched !== watched || prevPhase !== m.phase,
      warned: false,
      caughtPlayerId: null,
    };
  }

  let nearest: MinimalPlayerForExtraMonster | null = null;
  let nearestDist = Infinity;
  for (const p of players) {
    if (p.caught || p.hidingInWardrobeId) continue;
    const floorPenalty = Math.abs(p.y - m.y) > 2.2 ? 6.5 : 0;
    const d = Math.hypot(p.x - m.x, p.z - m.z) + floorPenalty;
    if (d < nearestDist) {
      nearestDist = d;
      nearest = p;
    }
  }

  if (!nearest) {
    m.phase = 'lurk';
    m.speed = 0;
    m.warningEndsAt = null;
    return {
      changed: prevWatched !== watched || prevPhase !== m.phase,
      warned: false,
      caughtPlayerId: null,
    };
  }

  if (map.id === 'house') {
    const pFloorY = getHouseFloorY(Math.round(nearest.y / 3.8));
    if (Math.abs(pFloorY - m.y) > 2.5 && Math.hypot(nearest.x - m.x, nearest.z - m.z) > 6.5) {
      m.y = pFloorY;
    }
  } else {
    m.y = 0;
  }

  const dx = nearest.x - m.x;
  const dz = nearest.z - m.z;
  const dist = Math.hypot(dx, dz);
  m.yaw = Math.atan2(dx, dz);

  if (Math.abs(nearest.y - m.y) <= 2.2 && dist <= WARN_RANGE) {
    let warned = false;
    m.speed = 0;
    if (m.phase !== 'warning' || !m.warningEndsAt) {
      m.phase = 'warning';
      m.warningEndsAt = now + WARN_DURATION_MS;
      m.targetPlayerId = nearest.id;
      if (now - m.lastWarningBroadcastAt > 2_500) {
        m.lastWarningBroadcastAt = now;
        warned = true;
      }
    }
    if (m.warningEndsAt !== null && now >= m.warningEndsAt && dist <= CATCH_RANGE) {
      m.phase = 'strike';
      m.warningEndsAt = null;
      return { changed: true, warned, warningAction: 'warn', caughtPlayerId: nearest.id };
    }
    return {
      changed: prevWatched !== watched || prevPhase !== m.phase || warned,
      warned,
      warningAction: warned ? 'warn' : undefined,
      caughtPlayerId: null,
    };
  }

  m.phase = 'stalk';
  m.warningEndsAt = null;
  m.targetPlayerId = nearest.id;
  m.speed = BEHIND_YOU_SPEED;

  if (dist > 0.2) {
    const step = Math.min(dist, BEHIND_YOU_SPEED * dt);
    const next = resolveCircleCollisionsForMap(
      map,
      m.x + (dx / dist) * step,
      m.z + (dz / dist) * step,
      BEHIND_YOU_RADIUS,
      doors,
      m.y,
    );
    m.x = next.x;
    m.z = next.z;
  }

  const moved = Math.hypot(m.x - prevX, m.z - prevZ) > 0.015;
  return {
    changed: moved || prevWatched !== watched || prevPhase !== m.phase,
    warned: false,
    caughtPlayerId: null,
  };
}

function pickDoorkeeperPatrolTarget(
  map: MapDefinition,
  m: ExtraMonsterServerState,
): { x: number; y: number; z: number } {
  const rooms = map.rooms.filter((r) => !r.id.startsWith('exit'));
  const pool = rooms.length > 0 ? rooms : map.rooms;
  if (pool.length === 0) {
    return { x: 0, y: 0, z: 0 };
  }
  for (let i = 0; i < 8; i++) {
    const r = pool[Math.floor(Math.random() * pool.length)];
    const x = r.minX + 1.2 + Math.random() * Math.max(0.4, r.maxX - r.minX - 2.4);
    const z = r.minZ + 1.2 + Math.random() * Math.max(0.4, r.maxZ - r.minZ - 2.4);
    const y = map.id === 'house' ? getHouseFloorY(r.floor ?? 0) : 0;
    if (Math.hypot(x - m.x, z - m.z) >= 3.2) {
      return { x, y, z };
    }
  }
  return { x: 0, y: 0, z: 0 };
}

function canDoorkeeperSeePlayer(
  m: ExtraMonsterServerState,
  map: MapDefinition,
  p: MinimalPlayerForExtraMonster,
  doors: Record<string, boolean>,
): boolean {
  if (p.caught || p.hidingInWardrobeId) return false;
  if (Math.abs(p.y - m.y) > 2.1) return false;

  const dx = p.x - m.x;
  const dz = p.z - m.z;
  const dist = Math.hypot(dx, dz);
  if (dist > DOORKEEPER_VISION_DIST) return false;

  if (dist > DOORKEEPER_CLOSE_SENSE_DIST) {
    // Doorkeeper forward matches Math.atan2(dx, dz) => (sin(yaw), cos(yaw))
    const fx = Math.sin(m.yaw);
    const fz = Math.cos(m.yaw);
    const dot = (dx / Math.max(0.001, dist)) * fx + (dz / Math.max(0.001, dist)) * fz;
    if (dot < DOORKEEPER_VISION_COS) return false;
  }

  return hasIndoorLineOfSight(map, m.x, m.y, m.z, p.x, p.y, p.z, doors);
}

/**
 * Shared server-authoritative AI for "البوّاب" (The Doorkeeper) on House, School, Hospital.
 * - Sees players within cone + line of sight (blocked by walls & closed doors).
 * - Opens closed doors along his path with a metallic keychain warning.
 * - Opens occupied wardrobes ONLY if the player was loud inside or seen entering; quiet unseen hiders stay safe.
 * - Rattles nearby unoccupied wardrobes occasionally for eerie tension.
 */
export function stepDoorkeeperMonster(
  m: ExtraMonsterServerState,
  map: MapDefinition,
  players: MinimalPlayerForExtraMonster[],
  doors: Record<string, boolean>,
  wardrobesOccupied: Record<string, string>,
  dt: number,
  now: number,
): ExtraMonsterStepResult {
  if (!m.active || (map.id !== 'house' && map.id !== 'school' && map.id !== 'hospital')) {
    return { changed: false, warned: false, caughtPlayerId: null };
  }

  const prevPhase = m.phase;
  const prevX = m.x;
  const prevZ = m.z;
  const prevY = m.y;

  // Clear stale seen-entering tags for players no longer inside that wardrobe
  for (const [pid, wid] of Object.entries(m.seenEnteringWardrobe)) {
    const p = players.find((pl) => pl.id === pid);
    if (!p || p.caught || p.hidingInWardrobeId !== wid) {
      delete m.seenEnteringWardrobe[pid];
    }
  }

  // Handle active door-opening animation pause
  if (m.phase === 'door') {
    m.speed = 0;
    if (now >= m.actionUntil) {
      const openedDoorId = m.pendingDoorId ?? undefined;
      m.pendingDoorId = null;
      if (openedDoorId) {
        m.doorCooldownUntil[openedDoorId] = now + 5000;
      }
      m.phase = m.targetPlayerId ? 'chase' : 'stalk';
      return {
        changed: true,
        warned: false,
        caughtPlayerId: null,
        openedDoorId,
      };
    }
    return { changed: prevPhase !== m.phase, warned: false, caughtPlayerId: null };
  }

  // Handle active wardrobe-opening animation pause
  if (m.phase === 'wardrobe') {
    m.speed = 0;
    if (now >= m.actionUntil) {
      const targetWid = m.pendingWardrobeId;
      m.pendingWardrobeId = null;
      if (targetWid) {
        m.wardrobeCooldownUntil[targetWid] = now + 11_000;
        const occupantId = wardrobesOccupied[targetWid];
        if (occupantId) {
          delete m.seenEnteringWardrobe[occupantId];
          m.phase = 'warning';
          m.targetPlayerId = occupantId;
          m.warningEndsAt = now + DOORKEEPER_WARN_MS;
          return {
            changed: true,
            warned: true,
            warningAction: 'wardrobe',
            caughtPlayerId: null,
            openedWardrobeId: targetWid,
          };
        }
      }
      m.phase = 'stalk';
      return {
        changed: true,
        warned: false,
        caughtPlayerId: null,
        rattledWardrobeId: targetWid ?? undefined,
      };
    }
    return { changed: prevPhase !== m.phase, warned: false, caughtPlayerId: null };
  }

  // Handle post-strike recovery pause
  if (m.phase === 'strike') {
    m.speed = 0;
    if (now >= m.actionUntil) {
      const next = pickDoorkeeperPatrolTarget(map, m);
      m.targetX = next.x;
      m.targetY = next.y;
      m.targetZ = next.z;
      m.targetPlayerId = null;
      m.phase = 'stalk';
    }
    return { changed: prevPhase !== m.phase, warned: false, caughtPlayerId: null };
  }

  // Track visible players (vision cone + walls + closed doors!)
  let visibleTarget: MinimalPlayerForExtraMonster | null = null;
  let visibleDist = Infinity;
  for (const p of players) {
    if (!canDoorkeeperSeePlayer(m, map, p, doors)) continue;
    const d = Math.hypot(p.x - m.x, p.z - m.z);
    if (d < visibleDist) {
      visibleDist = d;
      visibleTarget = p;
    }
  }

  // Also remember if a player hides inside a wardrobe right in front of the Doorkeeper
  for (const p of players) {
    if (!p.caught && p.hidingInWardrobeId && !m.seenEnteringWardrobe[p.id]) {
      const w = map.wardrobes.find((wd) => wd.id === p.hidingInWardrobeId);
      if (!w) continue;
      const wY = map.id === 'house' ? getHouseFloorY(w.floor ?? 0) : 0;
      const dist = Math.hypot(w.x - m.x, w.z - m.z);
      if (
        dist <= 7.5 &&
        Math.abs(wY - m.y) <= 2.1 &&
        m.phase === 'chase' &&
        hasIndoorLineOfSight(map, m.x, m.y, m.z, w.x, wY, w.z, doors)
      ) {
        m.seenEnteringWardrobe[p.id] = w.id;
      }
    }
  }

  // Warning pause before catching a player (fair escape chance)
  if (m.phase === 'warning') {
    m.speed = 0;
    const victim = players.find((p) => p.id === m.targetPlayerId && !p.caught);
    if (!victim || Math.abs(victim.y - m.y) > 2.2) {
      m.phase = 'stalk';
      m.warningEndsAt = null;
      m.targetPlayerId = null;
      return { changed: true, warned: false, caughtPlayerId: null };
    }
    const d = Math.hypot(victim.x - m.x, victim.z - m.z);
    m.yaw = Math.atan2(victim.x - m.x, victim.z - m.z);
    if (d > DOORKEEPER_WARN_RANGE + 1.0) {
      m.phase = 'chase';
      m.warningEndsAt = null;
      return { changed: true, warned: false, caughtPlayerId: null };
    }
    if (m.warningEndsAt !== null && now >= m.warningEndsAt) {
      m.warningEndsAt = null;
      if (d <= DOORKEEPER_CATCH_RANGE + 0.55 && !victim.hidingInWardrobeId) {
        m.phase = 'strike';
        m.actionUntil = now + 2200;
        return { changed: true, warned: false, caughtPlayerId: victim.id };
      }
      m.phase = 'chase';
      return { changed: true, warned: false, caughtPlayerId: null };
    }
    return { changed: prevPhase !== m.phase, warned: false, caughtPlayerId: null };
  }

  // Target selection priority:
  // 1) Directly visible player
  // 2) Loud or seen-entering occupied wardrobe
  // 3) Recent loud noise target (chase)
  // 4) Patrol target (stalk)
  let warned = false;
  let warningAction: ExtraMonsterAction | undefined;
  let targetedWardrobeId: string | null = null;

  if (visibleTarget) {
    if (m.phase !== 'chase' && now - m.lastWarningBroadcastAt > 4500) {
      m.lastWarningBroadcastAt = now;
      warned = true;
      warningAction = 'spot';
    }
    m.phase = 'chase';
    m.targetPlayerId = visibleTarget.id;
    m.targetX = visibleTarget.x;
    m.targetY = map.id === 'house' ? getHouseFloorY(getHouseFloorIndex(visibleTarget.y)) : 0;
    m.targetZ = visibleTarget.z;
    m.lastSoundAt = now;

    if (visibleDist <= DOORKEEPER_WARN_RANGE) {
      m.phase = 'warning';
      m.warningEndsAt = now + DOORKEEPER_WARN_MS;
      m.speed = 0;
      m.yaw = Math.atan2(visibleTarget.x - m.x, visibleTarget.z - m.z);
      if (now - m.lastWarningBroadcastAt > 2000) {
        m.lastWarningBroadcastAt = now;
        warned = true;
        warningAction = 'spot';
      }
      return { changed: true, warned, warningAction, caughtPlayerId: null };
    }
  } else {
    // Check if any occupied wardrobe should be investigated (loud OR seen entering)
    let bestWDist = Infinity;
    for (const [wid, pid] of Object.entries(wardrobesOccupied)) {
      const p = players.find((pl) => pl.id === pid);
      if (!p || p.caught) continue;
      const isLoud = (p.loudInWardrobeUntil ?? 0) > now;
      const wasSeen = m.seenEnteringWardrobe[pid] === wid;
      if (!isLoud && !wasSeen) continue; // Quiet unseen player stays hidden!
      const w = map.wardrobes.find((wd) => wd.id === wid);
      if (!w) continue;
      const wY = map.id === 'house' ? getHouseFloorY(w.floor ?? 0) : 0;
      const floorPenalty = Math.abs(wY - m.y) > 2.2 ? 6.0 : 0;
      const d = Math.hypot(w.x - m.x, w.z - m.z) + floorPenalty;
      if (d < bestWDist && d < 22) {
        bestWDist = d;
        targetedWardrobeId = wid;
        m.targetX = w.x + Math.sin(w.facingYaw) * -0.95;
        m.targetY = wY;
        m.targetZ = w.z + Math.cos(w.facingYaw) * -0.95;
        m.phase = 'chase';
      }
    }

    if (!targetedWardrobeId && m.phase === 'chase' && now - m.lastSoundAt > 6000) {
      m.phase = 'stalk';
      m.targetPlayerId = null;
      m.lastSoundPriority = 0;
    }
  }

  // Check if right next to a targeted occupied wardrobe -> open it!
  if (targetedWardrobeId) {
    const w = map.wardrobes.find((wd) => wd.id === targetedWardrobeId);
    if (w) {
      const wY = map.id === 'house' ? getHouseFloorY(w.floor ?? 0) : 0;
      const distW = Math.hypot(w.x - m.x, w.z - m.z);
      if (Math.abs(wY - m.y) <= 2.1 && distW <= 2.25) {
        m.phase = 'wardrobe';
        m.pendingWardrobeId = w.id;
        m.actionUntil = now + DOORKEEPER_WARDROBE_OPEN_MS;
        m.yaw = Math.atan2(w.x - m.x, w.z - m.z);
        m.speed = 0;
        m.lastWarningBroadcastAt = now;
        return {
          changed: true,
          warned: true,
          warningAction: 'wardrobe',
          caughtPlayerId: null,
        };
      }
    }
  }

  // Occasional eerie wardrobe rattle while patrolling past an EMPTY wardrobe
  if (m.phase === 'stalk') {
    for (const w of map.wardrobes) {
      if (wardrobesOccupied[w.id]) continue; // never unfairly expose quiet hidden players
      if ((m.wardrobeCooldownUntil[w.id] ?? 0) > now) continue;
      const wY = map.id === 'house' ? getHouseFloorY(w.floor ?? 0) : 0;
      if (Math.abs(wY - m.y) > 2.1) continue;
      const distW = Math.hypot(w.x - m.x, w.z - m.z);
      if (distW <= 2.1) {
        m.wardrobeCooldownUntil[w.id] = now + 22_000;
        m.phase = 'wardrobe';
        m.pendingWardrobeId = w.id;
        m.actionUntil = now + 700;
        m.yaw = Math.atan2(w.x - m.x, w.z - m.z);
        m.speed = 0;
        return {
          changed: true,
          warned: true,
          warningAction: 'wardrobe',
          caughtPlayerId: null,
        };
      }
    }
  }

  // Check for closed doors blocking path -> Doorkeeper stops, jingles keys, and opens them!
  for (const d of map.doors) {
    if (doors[d.id]) continue;
    if ((m.doorCooldownUntil[d.id] ?? 0) > now) continue;
    const dY = map.id === 'house' ? getHouseFloorY(d.floor ?? 0) : 0;
    if (Math.abs(dY - m.y) > 2.1) continue;
    const distD = Math.hypot(d.x - m.x, d.z - m.z);
    if (distD <= 2.05) {
      const toDoorX = d.x - m.x;
      const toDoorZ = d.z - m.z;
      const toTargetX = m.targetX - m.x;
      const toTargetZ = m.targetZ - m.z;
      const alignment =
        (toDoorX * toTargetX + toDoorZ * toTargetZ) /
        (Math.max(0.01, distD) * Math.max(0.01, Math.hypot(toTargetX, toTargetZ)));
      if (alignment > 0.25 || distD < 1.35) {
        m.phase = 'door';
        m.pendingDoorId = d.id;
        m.actionUntil = now + DOORKEEPER_DOOR_OPEN_MS;
        m.yaw = Math.atan2(toDoorX, toDoorZ);
        m.speed = 0;
        if (now - m.lastWarningBroadcastAt > 1800) {
          m.lastWarningBroadcastAt = now;
          warned = true;
          warningAction = 'door';
        }
        return { changed: true, warned, warningAction, caughtPlayerId: null };
      }
    }
  }

  // Multi-floor stair steering on House map
  let navX = m.targetX;
  let navZ = m.targetZ;
  if (map.id === 'house') {
    const myFloor = getHouseFloorIndex(m.y);
    const tgtFloor = getHouseFloorIndex(m.targetY);
    if (myFloor !== tgtFloor) {
      const stair = getConnectingStair(myFloor, tgtFloor);
      if (stair) {
        const cx = (stair.minX + stair.maxX) / 2;
        const goingUp = tgtFloor > myFloor;
        const inLaneX = m.x >= stair.minX + 0.2 && m.x <= stair.maxX - 0.2;
        if (goingUp) {
          if (inLaneX && m.z <= stair.zBottom + 0.25 && m.z >= stair.zTop - 0.4) {
            navX = cx;
            navZ = stair.zTop - 1.0;
          } else {
            navX = cx;
            navZ = stair.zBottom + 0.75;
          }
        } else {
          if (inLaneX && m.z >= stair.zTop - 0.25 && m.z <= stair.zBottom + 0.4) {
            navX = cx;
            navZ = stair.zBottom + 1.0;
          } else {
            navX = cx;
            navZ = stair.zTop - 0.75;
          }
        }
      }
    }
  }

  const dx = navX - m.x;
  const dz = navZ - m.z;
  const distToNav = Math.hypot(dx, dz);
  const distToFinal = Math.hypot(m.targetX - m.x, m.targetZ - m.z);
  const sameFloor =
    map.id !== 'house' || getHouseFloorIndex(m.y) === getHouseFloorIndex(m.targetY);

  if (sameFloor && distToFinal < 0.95) {
    m.speed = 0;
    if (now >= m.patrolWaitUntil) {
      const next = pickDoorkeeperPatrolTarget(map, m);
      m.targetX = next.x;
      m.targetY = next.y;
      m.targetZ = next.z;
      m.phase = 'stalk';
      m.patrolWaitUntil = now + 900;
    }
    return {
      changed: warned || prevPhase !== m.phase,
      warned,
      warningAction,
      caughtPlayerId: null,
    };
  }

  const moveSpeed = m.phase === 'chase' ? DOORKEEPER_CHASE_SPEED : DOORKEEPER_PATROL_SPEED;
  m.speed = moveSpeed;

  if (distToNav > 0.08) {
    m.yaw = Math.atan2(dx, dz);
    const step = Math.min(distToNav, moveSpeed * dt);
    const next = resolveCircleCollisionsForMap(
      map,
      m.x + (dx / distToNav) * step,
      m.z + (dz / distToNav) * step,
      DOORKEEPER_RADIUS,
      doors,
      m.y,
    );
    const actualMove = Math.hypot(next.x - m.x, next.z - m.z);
    m.x = next.x;
    m.z = next.z;
    if (map.id === 'house') {
      const stair = getConnectingStair(getHouseFloorIndex(m.y), getHouseFloorIndex(m.targetY));
      if (
        stair &&
        m.x >= stair.minX &&
        m.x <= stair.maxX &&
        m.z <= stair.zBottom + 0.3 &&
        m.z >= stair.zTop - 0.3
      ) {
        const t = Math.max(0, Math.min(1, (stair.zBottom - m.z) / Math.max(0.1, stair.zBottom - stair.zTop)));
        m.y = stair.yBottom + (stair.yTop - stair.yBottom) * t;
      }
    }
    // If stuck against wall/furniture, repick a fresh patrol target
    if (actualMove < step * 0.15 && m.phase === 'stalk') {
      const nextT = pickDoorkeeperPatrolTarget(map, m);
      m.targetX = nextT.x;
      m.targetY = nextT.y;
      m.targetZ = nextT.z;
    }
  }

  const moved = Math.hypot(m.x - prevX, m.z - prevZ) > 0.015 || Math.abs(m.y - prevY) > 0.02;
  return {
    changed: moved || warned || prevPhase !== m.phase,
    warned,
    warningAction,
    caughtPlayerId: null,
  };
}
