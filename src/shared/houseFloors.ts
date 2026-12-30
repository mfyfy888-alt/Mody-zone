import type {
  AABB,
  DoorDef,
  DoorHeader,
  FurnitureDef,
  RoomDef,
  SconceDef,
  WallSegment,
  WardrobeDef,
} from './houseMap.ts';
import type { BreakablePropDef } from './maps/types.ts';

export const HOUSE_FLOOR_HEIGHT = 3.8;
export const HOUSE_SLAB_THICKNESS = 0.2;
export const HOUSE_NUM_FLOORS = 4; // 0 = ground, 1 = bedrooms, 2 = library/office, 3 = rooftop/storage
export const UPPER_WALL_HEIGHT = 3.6;
export const UPPER_WALL_THICKNESS = 0.32;
export const UPPER_DOOR_WIDTH = 1.6;
export const UPPER_DOOR_HEIGHT = 2.45;

export const HOUSE_FLOOR_LABELS_AR: Record<number, string> = {
  0: 'الأرضي',
  1: 'الأول — أوض نوم',
  2: 'التاني — مكتبة ومكتب',
  3: 'التالت — السطح والمخزن',
};

export interface StairFlightDef {
  id: string;
  fromFloor: number;
  toFloor: number;
  minX: number;
  maxX: number;
  zBottom: number; // south entry on fromFloor (y = yBottom)
  zTop: number; // north exit on toFloor (y = yTop)
  yBottom: number;
  yTop: number;
}

/**
 * Three alternating wooden stair flights in the central foyer:
 * - 0 -> 1 on East side (x: 2.6..4.4, z: 8.8 -> 2.4)
 * - 1 -> 2 on West side (x: -4.4..-2.6, z: 8.8 -> 2.4)
 * - 2 -> 3 on East side (x: 2.6..4.4, z: 8.8 -> 2.4)
 * Central bay (x: -1.4..1.4, z: 10.6..13.0) stays clear for the upcoming elevator.
 */
export const HOUSE_STAIRS: StairFlightDef[] = [
  {
    id: 'stair-0-1',
    fromFloor: 0,
    toFloor: 1,
    minX: 2.6,
    maxX: 4.4,
    zBottom: 8.8,
    zTop: 2.4,
    yBottom: 0,
    yTop: HOUSE_FLOOR_HEIGHT,
  },
  {
    id: 'stair-1-2',
    fromFloor: 1,
    toFloor: 2,
    minX: -4.4,
    maxX: -2.6,
    zBottom: 8.8,
    zTop: 2.4,
    yBottom: HOUSE_FLOOR_HEIGHT,
    yTop: HOUSE_FLOOR_HEIGHT * 2,
  },
  {
    id: 'stair-2-3',
    fromFloor: 2,
    toFloor: 3,
    minX: 2.6,
    maxX: 4.4,
    zBottom: 8.8,
    zTop: 2.4,
    yBottom: HOUSE_FLOOR_HEIGHT * 2,
    yTop: HOUSE_FLOOR_HEIGHT * 3,
  },
];

export function getHouseFloorY(floorIdx: number): number {
  return Math.max(0, Math.min(HOUSE_NUM_FLOORS - 1, floorIdx)) * HOUSE_FLOOR_HEIGHT;
}

export function getHouseFloorIndex(y: number): number {
  if (!Number.isFinite(y)) return 0;
  return Math.max(0, Math.min(HOUSE_NUM_FLOORS - 1, Math.floor((y + HOUSE_FLOOR_HEIGHT * 0.5) / HOUSE_FLOOR_HEIGHT)));
}

/**
 * Returns the exact supporting floor or stair ramp height at (x, z) for an actor at currentY.
 * Never lets players or monsters fall through slabs.
 */
export function getHouseSurfaceY(x: number, z: number, currentY: number): number {
  const safeY = Number.isFinite(currentY) ? currentY : 0;

  let bestRamp: number | null = null;
  let bestDiff = Infinity;

  for (const f of HOUSE_STAIRS) {
    if (x >= f.minX - 0.14 && x <= f.maxX + 0.14 && z >= f.zTop - 0.18 && z <= f.zBottom + 0.18) {
      const span = f.zBottom - f.zTop;
      const t = Math.max(0, Math.min(1, (f.zBottom - z) / span));
      const rampY = f.yBottom + t * (f.yTop - f.yBottom);
      const diff = Math.abs(safeY - rampY);
      if (diff <= 1.75 && diff < bestDiff) {
        bestDiff = diff;
        bestRamp = rampY;
      }
    }
  }

  if (bestRamp !== null) {
    return bestRamp;
  }

  return getHouseFloorIndex(safeY) * HOUSE_FLOOR_HEIGHT;
}

/**
 * Returns the stairwell cutout rectangle in a given floor slab (if a stair arrives at that floor).
 */
export function getStairCutoutForFloor(floorIdx: number): AABB | null {
  const incoming = HOUSE_STAIRS.find((f) => f.toFloor === floorIdx);
  if (!incoming) return null;
  return {
    minX: incoming.minX - 0.06,
    maxX: incoming.maxX + 0.06,
    minZ: incoming.zTop,
    maxZ: incoming.zBottom + 0.12,
  };
}

/**
 * Side & guardrail colliders on a given floor so players:
 * - cannot fall sideways off stairs or through cutouts
 * - enter ascending stairs from South (z = 8.8) and exit North (z = 2.4)
 */
export function getStairCollidersForFloor(floorIdx: number): AABB[] {
  const boxes: AABB[] = [];
  const t = 0.12;

  for (const f of HOUSE_STAIRS) {
    if (f.fromFloor === floorIdx) {
      // Ascending flight departing this floor: open at South (zBottom), walled on E/W/N
      boxes.push({ minX: f.minX - t, maxX: f.minX, minZ: f.zTop, maxZ: f.zBottom });
      boxes.push({ minX: f.maxX, maxX: f.maxX + t, minZ: f.zTop, maxZ: f.zBottom });
      boxes.push({ minX: f.minX - t, maxX: f.maxX + t, minZ: f.zTop - t, maxZ: f.zTop });
    }
    if (f.toFloor === floorIdx) {
      // Arriving cutout on this floor: open at North (zTop), guardrails on E/W/S
      boxes.push({ minX: f.minX - t, maxX: f.minX, minZ: f.zTop, maxZ: f.zBottom + t });
      boxes.push({ minX: f.maxX, maxX: f.maxX + t, minZ: f.zTop, maxZ: f.zBottom + t });
      boxes.push({ minX: f.minX - t, maxX: f.maxX + t, minZ: f.zBottom, maxZ: f.zBottom + t });
    }
  }

  return boxes;
}

/**
 * Returns the stair flight connecting two floor indices one step apart, or null.
 */
export function getConnectingStair(fromFloor: number, toFloor: number): StairFlightDef | null {
  if (toFloor > fromFloor) {
    return HOUSE_STAIRS.find((f) => f.fromFloor === fromFloor && f.toFloor === fromFloor + 1) ?? null;
  }
  if (toFloor < fromFloor) {
    return HOUSE_STAIRS.find((f) => f.toFloor === fromFloor && f.fromFloor === fromFloor - 1) ?? null;
  }
  return null;
}

function uWall(id: string, floor: number, x1: number, z1: number, x2: number, z2: number): WallSegment {
  return {
    id,
    floor,
    x1,
    z1,
    x2,
    z2,
    thickness: UPPER_WALL_THICKNESS,
    height: UPPER_WALL_HEIGHT,
  };
}

// ============================================================
// FLOOR 1 (y = 3.8): أوض نوم (Bedrooms)
// ============================================================
const F1_ROOMS: RoomDef[] = [
  { id: 'f1-hall', floor: 1, nameAr: 'طرقة الدور الأول', minX: -6, maxX: 6, minZ: -4, maxZ: 14, floorType: 'wood' },
  { id: 'f1-master', floor: 1, nameAr: 'أوضة النوم الرئيسية', minX: -16, maxX: -6, minZ: -14, maxZ: 14, floorType: 'wood' },
  { id: 'f1-guest', floor: 1, nameAr: 'أوضة الضيوف', minX: -6, maxX: 6, minZ: -14, maxZ: -4, floorType: 'wood' },
  { id: 'f1-twin', floor: 1, nameAr: 'أوضة النوم الشرقية', minX: 6, maxX: 16, minZ: -14, maxZ: 14, floorType: 'wood' },
];

const F1_WALLS: WallSegment[] = [
  // Outer perimeter
  uWall('f1-outer-n', 1, -16, -14, 16, -14),
  uWall('f1-outer-s', 1, -16, 14, 16, 14),
  uWall('f1-outer-w', 1, -16, -14, -16, 14),
  uWall('f1-outer-e', 1, 16, -14, 16, 14),
  // West divider x = -6 (door at z = 0)
  uWall('f1-v-w1', 1, -6, -14, -6, -0.8),
  uWall('f1-v-w2', 1, -6, 0.8, -6, 14),
  // East divider x = 6 (door at z = 0)
  uWall('f1-v-e1', 1, 6, -14, 6, -0.8),
  uWall('f1-v-e2', 1, 6, 0.8, 6, 14),
  // North guest divider z = -4 (door at x = 0)
  uWall('f1-h-n1', 1, -6, -4, -0.8, -4),
  uWall('f1-h-n2', 1, 0.8, -4, 6, -4),
];

const F1_DOORS: DoorDef[] = [
  { id: 'f1-d-west', floor: 1, label: 'باب أوضة النوم الرئيسية', x: -6, z: 0, axis: 'z', width: UPPER_DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: 'f1-d-east', floor: 1, label: 'باب أوضة النوم الشرقية', x: 6, z: 0, axis: 'z', width: UPPER_DOOR_WIDTH, swingDir: 1, hingeSide: -1 },
  { id: 'f1-d-north', floor: 1, label: 'باب أوضة الضيوف', x: 0, z: -4, axis: 'x', width: UPPER_DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
];

const F1_WARDROBES: WardrobeDef[] = [
  { id: 'f1-w-master', floor: 1, roomId: 'f1-master', x: -15.32, z: -8.0, width: 1.5, depth: 0.9, facingYaw: -Math.PI / 2 },
  { id: 'f1-w-guest', floor: 1, roomId: 'f1-guest', x: 4.5, z: -13.32, width: 1.5, depth: 0.9, facingYaw: Math.PI },
  { id: 'f1-w-twin', floor: 1, roomId: 'f1-twin', x: 15.32, z: 6.5, width: 1.5, depth: 0.9, facingYaw: Math.PI / 2 },
];

const F1_FURNITURE: FurnitureDef[] = [
  // Master Bedroom (West)
  { id: 'f1-f-bed1', floor: 1, kind: 'bed', x: -13.2, z: -2.0, w: 2.2, d: 2.4, h: 1.1, rotationY: Math.PI / 2, collides: true },
  { id: 'f1-f-ns1', floor: 1, kind: 'nightstand', x: -14.8, z: -4.1, w: 0.7, d: 0.65, h: 0.7, rotationY: 0, collides: true },
  { id: 'f1-f-bed2', floor: 1, kind: 'bed', x: -12.6, z: 9.2, w: 2.0, d: 2.3, h: 1.05, rotationY: 0, collides: true },
  { id: 'f1-f-cab1', floor: 1, kind: 'cabinet', x: -9.5, z: 13.2, w: 1.8, d: 0.65, h: 1.05, rotationY: 0, collides: true },
  // Guest Bedroom (North)
  { id: 'f1-f-gbed', floor: 1, kind: 'bed', x: -2.6, z: -11.8, w: 2.0, d: 2.3, h: 1.05, rotationY: 0, collides: true },
  { id: 'f1-f-gtbl', floor: 1, kind: 'table', x: 1.8, z: -9.0, w: 1.6, d: 0.95, h: 0.8, rotationY: 0, collides: true },
  { id: 'f1-f-gch', floor: 1, kind: 'chair', x: 1.8, z: -7.9, w: 0.55, d: 0.55, h: 0.9, rotationY: 0.2, collides: false },
  // Twin Bedroom (East)
  { id: 'f1-f-tbed1', floor: 1, kind: 'bed', x: 12.8, z: -9.6, w: 1.9, d: 2.3, h: 1.05, rotationY: 0, collides: true },
  { id: 'f1-f-tbed2', floor: 1, kind: 'bed', x: 12.8, z: 0.8, w: 1.9, d: 2.3, h: 1.05, rotationY: 0, collides: true },
  { id: 'f1-f-tns', floor: 1, kind: 'nightstand', x: 14.8, z: -4.2, w: 0.7, d: 0.65, h: 0.7, rotationY: 0, collides: true },
  { id: 'f1-f-tcab', floor: 1, kind: 'cabinet', x: 11.0, z: 13.2, w: 1.8, d: 0.65, h: 1.05, rotationY: 0, collides: true },
  // Hallway console
  { id: 'f1-f-hcon', floor: 1, kind: 'consoleTable', x: 0.0, z: 0.0, w: 1.6, d: 0.6, h: 0.88, rotationY: 0, collides: true },
];

const F1_SCONCES: SconceDef[] = [
  { floor: 1, x: 0, y: HOUSE_FLOOR_HEIGHT + 2.15, z: -3.72, nx: 0, nz: 1, color: 0xd4944e, intensity: 4.0, distance: 12, flickerSpeed: 1.9 },
  { floor: 1, x: -5.75, y: HOUSE_FLOOR_HEIGHT + 2.15, z: 5.5, nx: 1, nz: 0, color: 0xcf8e48, intensity: 3.4, distance: 10, flickerSpeed: 2.8 },
  { floor: 1, x: 5.75, y: HOUSE_FLOOR_HEIGHT + 2.15, z: 5.5, nx: -1, nz: 0, color: 0x99b0ad, intensity: 3.2, distance: 10, flickerSpeed: 1.4 },
  { floor: 1, x: -15.72, y: HOUSE_FLOOR_HEIGHT + 2.15, z: 0.0, nx: 1, nz: 0, color: 0xc4823d, intensity: 3.6, distance: 12, flickerSpeed: 3.1 },
  { floor: 1, x: 15.72, y: HOUSE_FLOOR_HEIGHT + 2.15, z: -4.0, nx: -1, nz: 0, color: 0x8ea9c4, intensity: 3.2, distance: 12, flickerSpeed: 2.2 },
  { floor: 1, x: 0.0, y: HOUSE_FLOOR_HEIGHT + 2.15, z: -13.72, nx: 0, nz: 1, color: 0xc48440, intensity: 3.0, distance: 10, flickerSpeed: 2.5 },
];

const F1_PROPS: BreakablePropDef[] = [
  { id: 'f1-p-lamp1', floor: 1, kind: 'lamp', material: 'glass', x: -14.8, y: HOUSE_FLOOR_HEIGHT + 0.7, z: -4.1, labelAr: 'أباجورة' },
  { id: 'f1-p-vase1', floor: 1, kind: 'vase', material: 'ceramic', x: 0.0, y: HOUSE_FLOOR_HEIGHT + 0.88, z: 0.0, labelAr: 'فازة الطرقة' },
  { id: 'f1-p-bot1', floor: 1, kind: 'bottle', material: 'glass', x: 1.8, y: HOUSE_FLOOR_HEIGHT + 0.8, z: -9.0, labelAr: 'زجاجة' },
  { id: 'f1-p-lamp2', floor: 1, kind: 'lamp', material: 'glass', x: 14.8, y: HOUSE_FLOOR_HEIGHT + 0.7, z: -4.2, labelAr: 'لمبة قديمة' },
];

// ============================================================
// FLOOR 2 (y = 7.6): مكتبة ومكتب (Library & Office)
// ============================================================
const F2_ROOMS: RoomDef[] = [
  { id: 'f2-gallery', floor: 2, nameAr: 'معرض الدور التاني', minX: -6, maxX: 6, minZ: -4, maxZ: 14, floorType: 'wood' },
  { id: 'f2-library', floor: 2, nameAr: 'المكتبة الكبيرة', minX: -16, maxX: -6, minZ: -14, maxZ: 14, floorType: 'wood' },
  { id: 'f2-archive', floor: 2, nameAr: 'أرشيف الورق', minX: -6, maxX: 6, minZ: -14, maxZ: -4, floorType: 'wood' },
  { id: 'f2-office', floor: 2, nameAr: 'مكتب المدير', minX: 6, maxX: 16, minZ: -14, maxZ: 14, floorType: 'wood' },
];

const F2_WALLS: WallSegment[] = [
  // Outer perimeter
  uWall('f2-outer-n', 2, -16, -14, 16, -14),
  uWall('f2-outer-s', 2, -16, 14, 16, 14),
  uWall('f2-outer-w', 2, -16, -14, -16, 14),
  uWall('f2-outer-e', 2, 16, -14, 16, 14),
  // West divider x = -6 (door at z = 0)
  uWall('f2-v-w1', 2, -6, -14, -6, -0.8),
  uWall('f2-v-w2', 2, -6, 0.8, -6, 14),
  // East divider x = 6 (door at z = 0)
  uWall('f2-v-e1', 2, 6, -14, 6, -0.8),
  uWall('f2-v-e2', 2, 6, 0.8, 6, 14),
  // North archive divider z = -4 (door at x = 0)
  uWall('f2-h-n1', 2, -6, -4, -0.8, -4),
  uWall('f2-h-n2', 2, 0.8, -4, 6, -4),
];

const F2_DOORS: DoorDef[] = [
  { id: 'f2-d-library', floor: 2, label: 'باب المكتبة الكبيرة', x: -6, z: 0, axis: 'z', width: UPPER_DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: 'f2-d-office', floor: 2, label: 'باب مكتب المدير', x: 6, z: 0, axis: 'z', width: UPPER_DOOR_WIDTH, swingDir: 1, hingeSide: -1 },
  { id: 'f2-d-archive', floor: 2, label: 'باب الأرشيف', x: 0, z: -4, axis: 'x', width: UPPER_DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
];

const F2_WARDROBES: WardrobeDef[] = [
  { id: 'f2-w-lib', floor: 2, roomId: 'f2-library', x: -15.32, z: 11.2, width: 1.5, depth: 0.9, facingYaw: -Math.PI / 2 },
  { id: 'f2-w-arc', floor: 2, roomId: 'f2-archive', x: -4.2, z: -13.32, width: 1.5, depth: 0.9, facingYaw: Math.PI },
  { id: 'f2-w-off', floor: 2, roomId: 'f2-office', x: 15.32, z: -10.4, width: 1.5, depth: 0.9, facingYaw: Math.PI / 2 },
];

const F2_FURNITURE: FurnitureDef[] = [
  // Library (West)
  { id: 'f2-f-bs1', floor: 2, kind: 'bookshelf', x: -13.4, z: -13.2, w: 2.6, d: 0.65, h: 2.7, rotationY: 0, collides: true },
  { id: 'f2-f-bs2', floor: 2, kind: 'bookshelf', x: -9.6, z: -13.2, w: 2.6, d: 0.65, h: 2.7, rotationY: 0, collides: true },
  { id: 'f2-f-bs3', floor: 2, kind: 'bookshelf', x: -15.3, z: -5.0, w: 2.6, d: 0.65, h: 2.7, rotationY: Math.PI / 2, collides: true },
  { id: 'f2-f-bs4', floor: 2, kind: 'bookshelf', x: -15.3, z: 2.0, w: 2.6, d: 0.65, h: 2.7, rotationY: Math.PI / 2, collides: true },
  { id: 'f2-f-ltbl', floor: 2, kind: 'diningTable', x: -10.8, z: 0.0, w: 3.0, d: 1.3, h: 0.82, rotationY: 0, collides: true },
  { id: 'f2-f-lch1', floor: 2, kind: 'chair', x: -10.8, z: 1.15, w: 0.55, d: 0.55, h: 0.9, rotationY: 0.15, collides: false },
  { id: 'f2-f-lch2', floor: 2, kind: 'chair', x: -10.8, z: -1.15, w: 0.55, d: 0.55, h: 0.9, rotationY: Math.PI - 0.1, collides: false },
  // Archive (North)
  { id: 'f2-f-rack1', floor: 2, kind: 'rack', x: 3.0, z: -12.8, w: 2.8, d: 0.65, h: 2.3, rotationY: 0, collides: true },
  { id: 'f2-f-cr1', floor: 2, kind: 'crates', x: -3.2, z: -8.6, w: 1.4, d: 1.2, h: 1.2, rotationY: 0.12, collides: true },
  // Director Office (East)
  { id: 'f2-f-desk', floor: 2, kind: 'desk', x: 11.4, z: -2.0, w: 2.4, d: 1.1, h: 0.82, rotationY: 0, collides: true },
  { id: 'f2-f-och', floor: 2, kind: 'chair', x: 11.4, z: -3.1, w: 0.6, d: 0.6, h: 0.95, rotationY: Math.PI, collides: false },
  { id: 'f2-f-sofa', floor: 2, kind: 'sofa', x: 11.0, z: 7.4, w: 2.6, d: 1.0, h: 0.9, rotationY: Math.PI, collides: true },
  { id: 'f2-f-ct', floor: 2, kind: 'coffeeTable', x: 11.0, z: 5.5, w: 1.6, d: 0.9, h: 0.48, rotationY: 0, collides: true },
  { id: 'f2-f-obs', floor: 2, kind: 'bookshelf', x: 10.6, z: 13.2, w: 2.6, d: 0.65, h: 2.7, rotationY: 0, collides: true },
];

const F2_SCONCES: SconceDef[] = [
  { floor: 2, x: 0, y: HOUSE_FLOOR_HEIGHT * 2 + 2.15, z: -3.72, nx: 0, nz: 1, color: 0xd18f4a, intensity: 4.0, distance: 12, flickerSpeed: 1.5 },
  { floor: 2, x: -5.75, y: HOUSE_FLOOR_HEIGHT * 2 + 2.15, z: 5.5, nx: 1, nz: 0, color: 0xcf8e48, intensity: 3.3, distance: 10, flickerSpeed: 2.7 },
  { floor: 2, x: 5.75, y: HOUSE_FLOOR_HEIGHT * 2 + 2.15, z: 5.5, nx: -1, nz: 0, color: 0x8ea9c4, intensity: 3.2, distance: 10, flickerSpeed: 1.2 },
  { floor: 2, x: -10.8, y: HOUSE_FLOOR_HEIGHT * 2 + 2.15, z: -13.72, nx: 0, nz: 1, color: 0xc48440, intensity: 3.5, distance: 12, flickerSpeed: 2.9 },
  { floor: 2, x: 15.72, y: HOUSE_FLOOR_HEIGHT * 2 + 2.15, z: -2.0, nx: -1, nz: 0, color: 0xcf8c46, intensity: 3.6, distance: 12, flickerSpeed: 2.1 },
  { floor: 2, x: 0.0, y: HOUSE_FLOOR_HEIGHT * 2 + 2.15, z: -13.72, nx: 0, nz: 1, color: 0x8ba2b8, intensity: 2.8, distance: 10, flickerSpeed: 3.6 },
];

const F2_PROPS: BreakablePropDef[] = [
  { id: 'f2-p-bot1', floor: 2, kind: 'bottle', material: 'glass', x: -10.2, y: HOUSE_FLOOR_HEIGHT * 2 + 0.82, z: 0.1, labelAr: 'زجاجة حبر' },
  { id: 'f2-p-mug1', floor: 2, kind: 'mug', material: 'ceramic', x: 11.9, y: HOUSE_FLOOR_HEIGHT * 2 + 0.82, z: -2.0, labelAr: 'مج قديم' },
  { id: 'f2-p-vase1', floor: 2, kind: 'vase', material: 'ceramic', x: 11.0, y: HOUSE_FLOOR_HEIGHT * 2 + 0.48, z: 5.5, labelAr: 'فازة المكتب' },
  { id: 'f2-p-lamp1', floor: 2, kind: 'lamp', material: 'glass', x: -11.4, y: HOUSE_FLOOR_HEIGHT * 2 + 0.82, z: -0.2, labelAr: 'مصباح القراءة' },
];

// ============================================================
// FLOOR 3 (y = 11.4): سطح خشب ومخزن قديم (Wooden Rooftop & Storage)
// ============================================================
const F3_ROOMS: RoomDef[] = [
  { id: 'f3-rooftop', floor: 3, nameAr: 'السطح الخشب', minX: -16, maxX: 16, minZ: -4, maxZ: 14, floorType: 'wood' },
  { id: 'f3-storage', floor: 3, nameAr: 'المخزن القديم', minX: -8, maxX: 8, minZ: -14, maxZ: -4, floorType: 'wood' },
  { id: 'f3-terrace-w', floor: 3, nameAr: 'السطح الغربي', minX: -16, maxX: -8, minZ: -14, maxZ: -4, floorType: 'wood' },
  { id: 'f3-terrace-e', floor: 3, nameAr: 'السطح الشرقي', minX: 8, maxX: 16, minZ: -14, maxZ: -4, floorType: 'wood' },
];

const F3_WALLS: WallSegment[] = [
  // Enclosed Old Storage room (x: -8..8, z: -14..-4) with South door at x = 0
  uWall('f3-sto-n', 3, -8, -14, 8, -14),
  uWall('f3-sto-w', 3, -8, -14, -8, -4),
  uWall('f3-sto-e', 3, 8, -14, 8, -4),
  uWall('f3-sto-s1', 3, -8, -4, -0.8, -4),
  uWall('f3-sto-s2', 3, 0.8, -4, 8, -4),
  // Rooftop perimeter low parapet walls (waist-high wooden/stone railing: height 1.2m)
  { id: 'f3-rail-s', floor: 3, x1: -16, z1: 14, x2: 16, z2: 14, thickness: 0.28, height: 1.25 },
  { id: 'f3-rail-w', floor: 3, x1: -16, z1: -14, x2: -16, z2: 14, thickness: 0.28, height: 1.25 },
  { id: 'f3-rail-e', floor: 3, x1: 16, z1: -14, x2: 16, z2: 14, thickness: 0.28, height: 1.25 },
  { id: 'f3-rail-nw', floor: 3, x1: -16, z1: -14, x2: -8, z2: -14, thickness: 0.28, height: 1.25 },
  { id: 'f3-rail-ne', floor: 3, x1: 8, z1: -14, x2: 16, z2: -14, thickness: 0.28, height: 1.25 },
];

const F3_DOORS: DoorDef[] = [
  { id: 'f3-d-storage', floor: 3, label: 'باب المخزن القديم', x: 0, z: -4, axis: 'x', width: UPPER_DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
];

const F3_WARDROBES: WardrobeDef[] = [
  { id: 'f3-w-sto1', floor: 3, roomId: 'f3-storage', x: -7.32, z: -9.0, width: 1.5, depth: 0.9, facingYaw: -Math.PI / 2 },
  { id: 'f3-w-sto2', floor: 3, roomId: 'f3-storage', x: 7.32, z: -9.0, width: 1.5, depth: 0.9, facingYaw: Math.PI / 2 },
];

const F3_FURNITURE: FurnitureDef[] = [
  // Storage room
  { id: 'f3-f-rack1', floor: 3, kind: 'rack', x: -3.6, z: -13.1, w: 2.6, d: 0.65, h: 2.3, rotationY: 0, collides: true },
  { id: 'f3-f-rack2', floor: 3, kind: 'rack', x: 3.6, z: -13.1, w: 2.6, d: 0.65, h: 2.3, rotationY: 0, collides: true },
  { id: 'f3-f-tbl', floor: 3, kind: 'table', x: 0, z: -10.5, w: 1.8, d: 1.1, h: 0.8, rotationY: 0, collides: true },
  { id: 'f3-f-cr1', floor: 3, kind: 'crates', x: -4.2, z: -6.8, w: 1.5, d: 1.3, h: 1.3, rotationY: 0.1, collides: true },
  // Rooftop wooden terrace crates & bench/tables
  { id: 'f3-f-rcr1', floor: 3, kind: 'crates', x: -12.4, z: 10.6, w: 1.6, d: 1.4, h: 1.25, rotationY: 0.15, collides: true },
  { id: 'f3-f-rcr2', floor: 3, kind: 'crates', x: 11.8, z: 10.8, w: 1.5, d: 1.2, h: 1.1, rotationY: -0.2, collides: true },
  { id: 'f3-f-rtbl', floor: 3, kind: 'table', x: -10.8, z: 0.5, w: 1.8, d: 1.0, h: 0.8, rotationY: 0.08, collides: true },
  { id: 'f3-f-rcon', floor: 3, kind: 'crates', x: 12.6, z: -8.6, w: 1.4, d: 1.2, h: 1.15, rotationY: 0.3, collides: true },
];

const F3_SCONCES: SconceDef[] = [
  { floor: 3, x: 0, y: HOUSE_FLOOR_HEIGHT * 3 + 2.15, z: -3.72, nx: 0, nz: 1, color: 0xd4944e, intensity: 4.5, distance: 14, flickerSpeed: 1.8 },
  { floor: 3, x: 0, y: HOUSE_FLOOR_HEIGHT * 3 + 2.15, z: -13.72, nx: 0, nz: 1, color: 0xcf8e48, intensity: 3.8, distance: 12, flickerSpeed: 2.4 },
  { floor: 3, x: -7.72, y: HOUSE_FLOOR_HEIGHT * 3 + 2.15, z: -9.0, nx: -1, nz: 0, color: 0x8ea9c4, intensity: 3.2, distance: 14, flickerSpeed: 1.1 },
  { floor: 3, x: 7.72, y: HOUSE_FLOOR_HEIGHT * 3 + 2.15, z: -9.0, nx: 1, nz: 0, color: 0x8ea9c4, intensity: 3.2, distance: 14, flickerSpeed: 1.3 },
];

const F3_PROPS: BreakablePropDef[] = [
  { id: 'f3-p-bot1', floor: 3, kind: 'bottle', material: 'glass', x: 0.3, y: HOUSE_FLOOR_HEIGHT * 3 + 0.8, z: -10.4, labelAr: 'زجاجة مخزن' },
  { id: 'f3-p-mug1', floor: 3, kind: 'mug', material: 'ceramic', x: -0.4, y: HOUSE_FLOOR_HEIGHT * 3 + 0.8, z: -10.6, labelAr: 'كوب قديم' },
  { id: 'f3-p-lamp1', floor: 3, kind: 'lantern', material: 'glass', x: -10.8, y: HOUSE_FLOOR_HEIGHT * 3 + 0.8, z: 0.5, labelAr: 'فانوس السطح' },
  { id: 'f3-p-vase1', floor: 3, kind: 'bottle', material: 'glass', x: -11.9, y: HOUSE_FLOOR_HEIGHT * 3 + 1.25, z: 10.6, labelAr: 'برطمان' },
];

export const UPPER_ROOMS: RoomDef[] = [...F1_ROOMS, ...F2_ROOMS, ...F3_ROOMS];
export const UPPER_WALLS: WallSegment[] = [...F1_WALLS, ...F2_WALLS, ...F3_WALLS];
export const UPPER_DOORS: DoorDef[] = [...F1_DOORS, ...F2_DOORS, ...F3_DOORS];
export const UPPER_WARDROBES: WardrobeDef[] = [...F1_WARDROBES, ...F2_WARDROBES, ...F3_WARDROBES];
export const UPPER_FURNITURE: FurnitureDef[] = [...F1_FURNITURE, ...F2_FURNITURE, ...F3_FURNITURE];
export const UPPER_SCONCES: SconceDef[] = [...F1_SCONCES, ...F2_SCONCES, ...F3_SCONCES];
export const UPPER_PROPS: BreakablePropDef[] = [...F1_PROPS, ...F2_PROPS, ...F3_PROPS];

export const UPPER_DOOR_HEADERS: DoorHeader[] = UPPER_DOORS.map((d) => ({
  floor: d.floor ?? 0,
  x1: d.axis === 'x' ? d.x - d.width / 2 : d.x,
  z1: d.axis === 'z' ? d.z - d.width / 2 : d.z,
  x2: d.axis === 'x' ? d.x + d.width / 2 : d.x,
  z2: d.axis === 'z' ? d.z + d.width / 2 : d.z,
  bottomY: UPPER_DOOR_HEIGHT,
  topY: UPPER_WALL_HEIGHT,
  thickness: UPPER_WALL_THICKNESS,
}));

export function buildAABBsForWalls(walls: WallSegment[]): AABB[] {
  return walls.map((w) => {
    const ht = w.thickness / 2;
    return {
      minX: Math.min(w.x1, w.x2) - ht,
      maxX: Math.max(w.x1, w.x2) + ht,
      minZ: Math.min(w.z1, w.z2) - ht,
      maxZ: Math.max(w.z1, w.z2) + ht,
    };
  });
}

export function buildAABBsForFurniture(furniture: FurnitureDef[]): AABB[] {
  return furniture
    .filter((f) => f.collides)
    .map((f) => {
      const alongZ = Math.abs(Math.sin(f.rotationY)) > 0.5;
      const hw = (alongZ ? f.d : f.w) / 2;
      const hd = (alongZ ? f.w : f.d) / 2;
      return {
        minX: f.x - hw,
        maxX: f.x + hw,
        minZ: f.z - hd,
        maxZ: f.z + hd,
      };
    });
}
