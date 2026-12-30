import { getHouseFloorY } from './houseFloors.ts';
import type { MapDefinition } from './maps/types.ts';
import { resolveCircleCollisionsForMap } from './maps/index.ts';

export type ExtraMonsterKind = 'behind_you';

export type ExtraMonsterPhase = 'lurk' | 'stalk' | 'warning' | 'strike';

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
}

export interface ExtraMonsterServerState extends ExtraMonsterSnapshot {
  warningEndsAt: number | null;
  targetPlayerId: string | null;
  lastWarningBroadcastAt: number;
}

const BEHIND_YOU_SPEED = 2.4;
const BEHIND_YOU_RADIUS = 0.36;
const WATCH_DIST = 18.0;
const WATCH_COS_THRESHOLD = 0.56; // ~56 deg half-FOV cone
const WARN_RANGE = 3.2;
const WARN_DURATION_MS = 1_350;
const CATCH_RANGE = 2.15;

export function createBehindYouMonster(active: boolean): ExtraMonsterServerState {
  return {
    id: 'extra-behind-you',
    kind: 'behind_you',
    nameAr: 'الواقف وراك',
    x: 4.1,
    y: 0,
    z: -5.6,
    yaw: 0,
    active,
    watched: false,
    phase: 'lurk',
    warningEndsAt: null,
    targetPlayerId: null,
    lastWarningBroadcastAt: 0,
  };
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
  };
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
}

export function isPlayerLookingAt(
  p: MinimalPlayerForExtraMonster,
  mx: number,
  my: number,
  mz: number,
): boolean {
  if (p.caught || p.hidingInWardrobeId) return false;
  if (Math.abs(p.y - my) > 2.25) return false;
  const dx = mx - p.x;
  const dz = mz - p.z;
  const dist = Math.hypot(dx, dz);
  if (dist > WATCH_DIST) return false;
  if (dist < 0.35) return true;
  // Player forward vector matches Three.js camera yaw convention
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  const dot = (dx / dist) * fx + (dz / dist) * fz;
  return dot >= WATCH_COS_THRESHOLD;
}

export interface ExtraMonsterStepResult {
  changed: boolean;
  warned: boolean;
  caughtPlayerId: string | null;
}

/**
 * Shared server-authoritative AI for "الواقف وراك" (House map only, non-bloody).
 * Freezes immediately when ANY living player is looking toward it; creeps when unseen.
 * Gives an audible warning pause before striking so players always have a fair chance to turn around or run.
 */
export function stepBehindYouMonster(
  m: ExtraMonsterServerState,
  map: MapDefinition,
  players: MinimalPlayerForExtraMonster[],
  doors: Record<string, boolean>,
  dt: number,
  now: number,
): ExtraMonsterStepResult {
  if (!m.active || map.id !== 'house') {
    return { changed: false, warned: false, caughtPlayerId: null };
  }

  const prevWatched = m.watched;
  const prevPhase = m.phase;
  const prevX = m.x;
  const prevZ = m.z;

  const watched = players.some((p) => isPlayerLookingAt(p, m.x, m.y, m.z));
  m.watched = watched;

  if (watched) {
    m.phase = 'lurk';
    m.warningEndsAt = null;
    m.targetPlayerId = null;
    return {
      changed: prevWatched !== watched || prevPhase !== m.phase,
      warned: false,
      caughtPlayerId: null,
    };
  }

  // Pick nearest living, non-hiding player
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
    m.warningEndsAt = null;
    return {
      changed: prevWatched !== watched || prevPhase !== m.phase,
      warned: false,
      caughtPlayerId: null,
    };
  }

  // Gentle floor alignment when unseen on another floor far away
  const pFloorY = getHouseFloorY(Math.round(nearest.y / 3.8));
  if (Math.abs(pFloorY - m.y) > 2.5 && Math.hypot(nearest.x - m.x, nearest.z - m.z) > 6.5) {
    m.y = pFloorY;
  }

  const dx = nearest.x - m.x;
  const dz = nearest.z - m.z;
  const dist = Math.hypot(dx, dz);
  m.yaw = Math.atan2(dx, dz);

  if (Math.abs(nearest.y - m.y) <= 2.2 && dist <= WARN_RANGE) {
    let warned = false;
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
      return { changed: true, warned, caughtPlayerId: nearest.id };
    }
    return {
      changed: prevWatched !== watched || prevPhase !== m.phase || warned,
      warned,
      caughtPlayerId: null,
    };
  }

  // Unseen & outside warning distance -> creep silently forward
  m.phase = 'stalk';
  m.warningEndsAt = null;
  m.targetPlayerId = nearest.id;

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
