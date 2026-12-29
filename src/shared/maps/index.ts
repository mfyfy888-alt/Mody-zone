import { getDoorAABB, type AABB, type RoomDef } from '../houseMap.ts';
import { forestMap } from './forest.ts';
import { hospitalMap } from './hospital.ts';
import { houseMap } from './house.ts';
import { schoolMap } from './school.ts';
import type { MapDefinition, MapId } from './types.ts';

export const MAPS: Record<MapId, MapDefinition> = {
  house: houseMap,
  hospital: hospitalMap,
  school: schoolMap,
  forest: forestMap,
};

export const MAP_LIST: MapDefinition[] = [houseMap, hospitalMap, schoolMap, forestMap];

export function isValidMapId(raw: unknown): raw is MapId {
  return raw === 'house' || raw === 'hospital' || raw === 'school' || raw === 'forest';
}

export function getMapDefinition(id: MapId | undefined | null): MapDefinition {
  if (id && MAPS[id]) return MAPS[id];
  return houseMap;
}

export function resolveCircleCollisionsForMap(
  map: MapDefinition,
  x: number,
  z: number,
  radius: number,
  openDoors: Record<string, boolean>,
): { x: number; z: number } {
  let rx = Math.max(-map.halfW + map.wallThickness / 2 + radius, Math.min(map.halfW - map.wallThickness / 2 - radius, x));
  let rz = Math.max(-map.halfD + map.wallThickness / 2 + radius, Math.min(map.halfD - map.wallThickness / 2 - radius, z));

  const boxes: AABB[] = [...map.staticColliders];
  for (const d of map.doors) {
    if (!openDoors[d.id]) {
      boxes.push(getDoorAABB(d));
    }
  }

  for (let iter = 0; iter < 3; iter++) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const closestX = Math.max(b.minX, Math.min(rx, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(rz, b.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          const toLeft = rx - b.minX;
          const toRight = b.maxX - rx;
          const toTop = rz - b.minZ;
          const toBottom = b.maxZ - rz;
          const m = Math.min(toLeft, toRight, toTop, toBottom);
          if (m === toLeft) rx = b.minX - radius;
          else if (m === toRight) rx = b.maxX + radius;
          else if (m === toTop) rz = b.minZ - radius;
          else rz = b.maxZ + radius;
        }
      }
    }
  }

  return { x: rx, z: rz };
}

export function getRoomForMap(map: MapDefinition, x: number, z: number): RoomDef | null {
  for (const r of map.rooms) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return r;
    }
  }
  return null;
}

export function getRoomNameForMap(map: MapDefinition, x: number, z: number): string {
  return getRoomForMap(map, x, z)?.nameAr ?? map.nameAr;
}

export function getFloorTypeForMap(map: MapDefinition, x: number, z: number): RoomDef['floorType'] {
  return getRoomForMap(map, x, z)?.floorType ?? 'wood';
}

export function getReverbZoneForMap(map: MapDefinition, x: number, z: number): 'room' | 'corridor' | 'outdoor' {
  if (map.atmosphere.outdoor) return 'outdoor';
  const room = getRoomForMap(map, x, z);
  if (room && map.corridorRoomIds.includes(room.id)) return 'corridor';
  return 'room';
}

export type {
  BreakablePropDef,
  FramePictureDef,
  GeneratorDef,
  KeySpawnDef,
  MapAtmosphere,
  MapDefinition,
  MapId,
  MirrorDef,
  NoteDef,
  ToolPickupDef,
} from './types.ts';
