import { getDoorAABB, getWardrobeAABB, type AABB, type RoomDef } from '../houseMap.ts';
import {
  buildAABBsForFurniture,
  buildAABBsForWalls,
  getHouseFloorIndex,
  getStairCollidersForFloor,
} from '../houseFloors.ts';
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

const houseFloorColliderCache = new Map<number, AABB[]>();

function getHouseFloorColliders(map: MapDefinition, floorIdx: number): AABB[] {
  let cached = houseFloorColliderCache.get(floorIdx);
  if (cached) return cached;

  const walls = map.walls.filter((w) => (w.floor ?? 0) === floorIdx);
  const furn = map.furniture.filter((f) => (f.floor ?? 0) === floorIdx);
  const wardrobes = map.wardrobes.filter((w) => (w.floor ?? 0) === floorIdx);
  cached = [
    ...buildAABBsForWalls(walls),
    ...buildAABBsForFurniture(furn),
    ...wardrobes.map(getWardrobeAABB),
    ...getStairCollidersForFloor(floorIdx),
  ];
  houseFloorColliderCache.set(floorIdx, cached);
  return cached;
}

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
  currentY = 0,
): { x: number; z: number } {
  let rx = Math.max(-map.halfW + map.wallThickness / 2 + radius, Math.min(map.halfW - map.wallThickness / 2 - radius, x));
  let rz = Math.max(-map.halfD + map.wallThickness / 2 + radius, Math.min(map.halfD - map.wallThickness / 2 - radius, z));

  const isHouse = map.id === 'house';
  const floorIdx = isHouse ? getHouseFloorIndex(currentY) : 0;
  const boxes: AABB[] = isHouse
    ? [...getHouseFloorColliders(map, floorIdx)]
    : [...map.staticColliders];

  for (const d of map.doors) {
    if (isHouse && (d.floor ?? 0) !== floorIdx) continue;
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

export function getRoomForMap(map: MapDefinition, x: number, z: number, currentY = 0): RoomDef | null {
  const floorIdx = map.id === 'house' ? getHouseFloorIndex(currentY) : 0;
  for (const r of map.rooms) {
    if (map.id === 'house' && (r.floor ?? 0) !== floorIdx) continue;
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return r;
    }
  }
  return null;
}

export function getRoomNameForMap(map: MapDefinition, x: number, z: number, currentY = 0): string {
  return getRoomForMap(map, x, z, currentY)?.nameAr ?? map.nameAr;
}

export function getFloorTypeForMap(map: MapDefinition, x: number, z: number, currentY = 0): RoomDef['floorType'] {
  return getRoomForMap(map, x, z, currentY)?.floorType ?? 'wood';
}

export function getReverbZoneForMap(map: MapDefinition, x: number, z: number, currentY = 0): 'room' | 'corridor' | 'outdoor' {
  if (map.atmosphere.outdoor) return 'outdoor';
  if (map.id === 'house' && getHouseFloorIndex(currentY) === 3 && (z > -4 || x < -8 || x > 8)) {
    return 'outdoor';
  }
  const room = getRoomForMap(map, x, z, currentY);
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
