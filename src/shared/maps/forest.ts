import {
  CEMETERY_HOUSE_BOUNDS,
  CEMETERY_HOUSE_DOOR_ID,
  CEMETERY_HOUSE_PROPS,
  FOREST_ESCAPE_GATE,
} from '../forestMission.ts';
import { getWardrobeAABB, type AABB, type DoorDef, type FurnitureDef, type WallSegment, type WardrobeDef } from '../houseMap.ts';
import type { MapDefinition } from './types.ts';

const W = 20;
const D = 20;
const H = 4.2;
const T = 0.5;

export const CEMETERY_FENCE_Z = 12.2;
export const CEMETERY_GATE_ID = 'fd-cemetery-gate';
export const CEMETERY_GATE_WIDTH = 3.4;

export interface CemeteryGraveDef {
  x: number;
  z: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  kind: 'headstone' | 'cross' | 'broken';
  scale: number;
  hasMound: boolean;
}

export const CEMETERY_GATE_PART_SPAWNS = {
  west: [
    { id: 'gk-west-1', x: -12.6, y: 0.08, z: 16.4, labelAr: 'جزء مفتاح البوابة (غرب)' },
    { id: 'gk-west-2', x: -8.4, y: 0.08, z: 18.2, labelAr: 'جزء مفتاح البوابة (غرب)' },
    { id: 'gk-west-3', x: -15.8, y: 0.08, z: 14.3, labelAr: 'جزء مفتاح البوابة (غرب)' },
  ],
  east: [
    { id: 'gk-east-1', x: 12.4, y: 0.08, z: 16.2, labelAr: 'جزء مفتاح البوابة (شرق)' },
    { id: 'gk-east-2', x: 8.6, y: 0.08, z: 18.0, labelAr: 'جزء مفتاح البوابة (شرق)' },
    { id: 'gk-east-3', x: 15.6, y: 0.08, z: 14.4, labelAr: 'جزء مفتاح البوابة (شرق)' },
  ],
};

// 20 irregular cemetery graves behind the iron fence (clear central path around x = 0)
export const CEMETERY_GRAVES: CemeteryGraveDef[] = [
  // West irregular rows (10 graves)
  { x: -3.4, z: 10.2, rotY: 0.09, tiltX: -0.05, tiltZ: 0.07, kind: 'headstone', scale: 1.0, hasMound: true },
  { x: -5.4, z: 10.6, rotY: -0.14, tiltX: 0.04, tiltZ: -0.18, kind: 'cross', scale: 1.05, hasMound: true },
  { x: -7.5, z: 10.0, rotY: 0.21, tiltX: 0.08, tiltZ: 0.22, kind: 'broken', scale: 0.92, hasMound: true },
  { x: -9.6, z: 10.5, rotY: -0.08, tiltX: -0.06, tiltZ: 0.04, kind: 'headstone', scale: 1.12, hasMound: true },

  { x: -3.8, z: 7.4, rotY: -0.11, tiltX: 0.03, tiltZ: -0.12, kind: 'cross', scale: 0.98, hasMound: true },
  { x: -6.0, z: 7.9, rotY: 0.16, tiltX: -0.09, tiltZ: 0.15, kind: 'broken', scale: 1.0, hasMound: true },
  { x: -8.6, z: 7.2, rotY: -0.19, tiltX: 0.05, tiltZ: -0.08, kind: 'headstone', scale: 0.95, hasMound: true },

  { x: -3.3, z: 4.7, rotY: 0.07, tiltX: 0.04, tiltZ: 0.2, kind: 'broken', scale: 0.9, hasMound: true },
  { x: -5.8, z: 4.3, rotY: -0.06, tiltX: -0.04, tiltZ: -0.05, kind: 'headstone', scale: 1.08, hasMound: true },
  { x: -8.4, z: 4.8, rotY: 0.14, tiltX: 0.07, tiltZ: 0.13, kind: 'cross', scale: 1.02, hasMound: false },

  // East irregular rows (10 graves)
  { x: 3.3, z: 10.4, rotY: -0.1, tiltX: 0.04, tiltZ: -0.09, kind: 'headstone', scale: 1.04, hasMound: true },
  { x: 5.5, z: 9.9, rotY: 0.15, tiltX: -0.06, tiltZ: 0.16, kind: 'broken', scale: 0.94, hasMound: true },
  { x: 7.8, z: 10.6, rotY: -0.07, tiltX: 0.05, tiltZ: -0.14, kind: 'cross', scale: 1.08, hasMound: true },
  { x: 9.9, z: 10.1, rotY: 0.18, tiltX: -0.04, tiltZ: 0.08, kind: 'headstone', scale: 0.96, hasMound: true },

  { x: 3.9, z: 7.6, rotY: 0.12, tiltX: -0.08, tiltZ: 0.19, kind: 'cross', scale: 1.0, hasMound: true },
  { x: 6.1, z: 7.1, rotY: -0.17, tiltX: 0.05, tiltZ: -0.06, kind: 'headstone', scale: 1.1, hasMound: true },
  { x: 8.8, z: 7.8, rotY: 0.09, tiltX: 0.09, tiltZ: -0.21, kind: 'broken', scale: 0.88, hasMound: true },

  { x: 3.5, z: 4.5, rotY: -0.13, tiltX: -0.05, tiltZ: 0.11, kind: 'headstone', scale: 0.97, hasMound: true },
  { x: 5.9, z: 4.9, rotY: 0.08, tiltX: 0.06, tiltZ: -0.17, kind: 'broken', scale: 1.02, hasMound: true },
  { x: 8.5, z: 4.4, rotY: -0.09, tiltX: -0.03, tiltZ: 0.07, kind: 'cross', scale: 1.05, hasMound: false },
];

export const CEMETERY_DEAD_TREES: Array<{ x: number; z: number; h: number; r: number }> = [
  { x: -11.0, z: 8.8, h: 5.8, r: 0.85 },
  { x: 11.2, z: 6.2, h: 6.2, r: 0.9 },
];

const wall = (id: string, x1: number, z1: number, x2: number, z2: number): WallSegment => ({
  id,
  x1,
  z1,
  x2,
  z2,
  thickness: T,
  height: H,
});

// Outer timber fence perimeter + small abandoned ranger cabin in the northwest + solid iron cemetery fence across z=12.2
const WALLS: WallSegment[] = [
  wall('fo-n', -W, -D, W, -D),
  wall('fo-s', -W, D, W, D),
  wall('fo-w', -W, -D, -W, D),
  wall('fo-e', W, -D, W, D),
  // Spiked iron cemetery fence spanning full width (no bypass gap!)
  { id: 'fo-cem-w', x1: -W, z1: CEMETERY_FENCE_Z, x2: -CEMETERY_GATE_WIDTH / 2, z2: CEMETERY_FENCE_Z, thickness: 0.45, height: 2.8 },
  { id: 'fo-cem-e', x1: CEMETERY_GATE_WIDTH / 2, z1: CEMETERY_FENCE_Z, x2: W, z2: CEMETERY_FENCE_Z, thickness: 0.45, height: 2.8 },
  // Cabin walls around x:-14..-6, z:-14..-7
  wall('fo-cb-n', -14, -14, -6, -14),
  wall('fo-cb-w', -14, -14, -14, -7),
  wall('fo-cb-e', -6, -14, -6, -7),
  wall('fo-cb-s1', -14, -7, -10.9, -7),
  wall('fo-cb-s2', -9.1, -7, -6, -7),
  // Small cemetery house walls (x: 5.5..11.5, z: -2.2..3.2, door West, window South)
  { id: 'ch-n', x1: CEMETERY_HOUSE_BOUNDS.minX, z1: CEMETERY_HOUSE_BOUNDS.minZ, x2: CEMETERY_HOUSE_BOUNDS.maxX, z2: CEMETERY_HOUSE_BOUNDS.minZ, thickness: 0.4, height: CEMETERY_HOUSE_BOUNDS.height },
  { id: 'ch-e', x1: CEMETERY_HOUSE_BOUNDS.maxX, z1: CEMETERY_HOUSE_BOUNDS.minZ, x2: CEMETERY_HOUSE_BOUNDS.maxX, z2: CEMETERY_HOUSE_BOUNDS.maxZ, thickness: 0.4, height: CEMETERY_HOUSE_BOUNDS.height },
  { id: 'ch-w1', x1: CEMETERY_HOUSE_BOUNDS.minX, z1: CEMETERY_HOUSE_BOUNDS.minZ, x2: CEMETERY_HOUSE_BOUNDS.minX, z2: -0.3, thickness: 0.4, height: CEMETERY_HOUSE_BOUNDS.height },
  { id: 'ch-w2', x1: CEMETERY_HOUSE_BOUNDS.minX, z1: 1.3, x2: CEMETERY_HOUSE_BOUNDS.minX, z2: CEMETERY_HOUSE_BOUNDS.maxZ, thickness: 0.4, height: CEMETERY_HOUSE_BOUNDS.height },
  { id: 'ch-s1', x1: CEMETERY_HOUSE_BOUNDS.minX, z1: CEMETERY_HOUSE_BOUNDS.maxZ, x2: CEMETERY_HOUSE_BOUNDS.windowMinX, z2: CEMETERY_HOUSE_BOUNDS.maxZ, thickness: 0.4, height: CEMETERY_HOUSE_BOUNDS.height },
  { id: 'ch-s2', x1: CEMETERY_HOUSE_BOUNDS.windowMaxX, z1: CEMETERY_HOUSE_BOUNDS.maxZ, x2: CEMETERY_HOUSE_BOUNDS.maxX, z2: CEMETERY_HOUSE_BOUNDS.maxZ, thickness: 0.4, height: CEMETERY_HOUSE_BOUNDS.height },
  // Low sill wall under South window so teammates outside can see inside but cannot walk through glass
  { id: 'ch-s-sill', x1: CEMETERY_HOUSE_BOUNDS.windowMinX, z1: CEMETERY_HOUSE_BOUNDS.windowZ, x2: CEMETERY_HOUSE_BOUNDS.windowMaxX, z2: CEMETERY_HOUSE_BOUNDS.windowZ, thickness: 0.4, height: CEMETERY_HOUSE_BOUNDS.windowSillY },
];

const DOORS: DoorDef[] = [
  { id: 'fd-cabin', label: 'باب الكوخ', x: -10, z: -7, axis: 'x', width: 1.8, swingDir: -1, hingeSide: -1 },
  { id: CEMETERY_GATE_ID, label: 'بوابة المقابر', x: 0, z: CEMETERY_FENCE_Z, axis: 'x', width: CEMETERY_GATE_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: CEMETERY_HOUSE_DOOR_ID, label: 'باب البيت الصغير', x: CEMETERY_HOUSE_BOUNDS.doorX, z: CEMETERY_HOUSE_BOUNDS.doorZ, axis: 'z', width: 1.6, swingDir: 1, hingeSide: -1 },
];

// Hollow trunks / tents / cabin wardrobe act as hiding spots
const WARDROBES: WardrobeDef[] = [
  { id: 'fw-cabin', roomId: 'cabin', x: -13.2, z: -10.5, width: 1.45, depth: 0.9, facingYaw: -Math.PI / 2 },
  { id: 'fw-tent1', roomId: 'camp', x: 11.5, z: -6.0, width: 1.5, depth: 1.0, facingYaw: Math.PI / 2 },
  { id: 'fw-tent2', roomId: 'east_trail', x: 12.5, z: 9.0, width: 1.5, depth: 1.0, facingYaw: 0 },
  { id: 'fw-shed', roomId: 'west_trail', x: -14.5, z: 8.5, width: 1.5, depth: 1.0, facingYaw: -Math.PI / 2 },
  { id: 'fw-cem-house', roomId: 'cemetery_house', x: CEMETERY_HOUSE_PROPS.wardrobe.x, z: CEMETERY_HOUSE_PROPS.wardrobe.z, width: 1.4, depth: 0.85, facingYaw: Math.PI },
];

// Crates/tables represent logs, rocks, campfire base, cabin desk
const FURNITURE: FurnitureDef[] = [
  { id: 'ff-desk', kind: 'desk', x: -8.5, z: -12.6, w: 1.8, d: 0.9, h: 0.8, rotationY: 0, collides: true },
  { id: 'ff-fire', kind: 'coffeeTable', x: 0, z: 0, w: 1.6, d: 1.6, h: 0.45, rotationY: 0, collides: true },
  { id: 'ff-log1', kind: 'crates', x: -4.0, z: -2.0, w: 1.4, d: 1.4, h: 0.9, rotationY: 0.2, collides: true },
  { id: 'ff-log2', kind: 'crates', x: 5.5, z: -4.0, w: 1.5, d: 1.2, h: 0.85, rotationY: -0.3, collides: true },
  { id: 'ff-log3', kind: 'crates', x: 12.5, z: 3.5, w: 1.5, d: 1.5, h: 1.0, rotationY: 0.1, collides: true },
  { id: 'ff-log4', kind: 'crates', x: -12.8, z: 4.5, w: 1.6, d: 1.4, h: 1.1, rotationY: -0.15, collides: true },
  { id: 'ff-tree1', kind: 'crates', x: -16.0, z: -2.0, w: 1.3, d: 1.3, h: 2.8, rotationY: 0, collides: true },
  { id: 'ff-tree2', kind: 'crates', x: 15.5, z: -1.5, w: 1.3, d: 1.3, h: 2.8, rotationY: 0, collides: true },
  { id: 'ff-tree3', kind: 'crates', x: 2.0, z: -13.0, w: 1.3, d: 1.3, h: 2.8, rotationY: 0, collides: true },
  { id: 'ff-tree4', kind: 'crates', x: -13.2, z: 10.2, w: 1.3, d: 1.3, h: 2.8, rotationY: 0, collides: true },
  // Small cemetery house interior furniture
  { id: 'fch-bed', kind: 'bed', x: CEMETERY_HOUSE_PROPS.bed.x, z: CEMETERY_HOUSE_PROPS.bed.z, w: 1.9, d: 1.15, h: 0.62, rotationY: 0, collides: true },
  { id: 'fch-table', kind: 'table', x: CEMETERY_HOUSE_PROPS.candle.x, z: CEMETERY_HOUSE_PROPS.candle.z, w: 1.25, d: 0.85, h: 0.78, rotationY: 0, collides: true },
  { id: 'fch-rocker', kind: 'chair', x: CEMETERY_HOUSE_PROPS.rockingChair.x, z: CEMETERY_HOUSE_PROPS.rockingChair.z, w: 0.7, d: 0.7, h: 0.9, rotationY: 0.35, collides: false },
];

const wallAABBs: AABB[] = WALLS.map((w) => ({
  minX: Math.min(w.x1, w.x2) - w.thickness / 2,
  maxX: Math.max(w.x1, w.x2) + w.thickness / 2,
  minZ: Math.min(w.z1, w.z2) - w.thickness / 2,
  maxZ: Math.max(w.z1, w.z2) + w.thickness / 2,
}));

const furnAABBs: AABB[] = FURNITURE.filter((f) => f.collides).map((f) => ({
  minX: f.x - f.w / 2,
  maxX: f.x + f.w / 2,
  minZ: f.z - f.d / 2,
  maxZ: f.z + f.d / 2,
}));

export const forestMap: MapDefinition = {
  id: 'forest',
  nameAr: 'الغابة المظلمة',
  shortDescAr: 'أشجار كثيفة ونار مخيم وكوخ مهجور وآثار أقدام غريبة.',
  halfW: W,
  halfD: D,
  wallHeight: H,
  wallThickness: T,
  rooms: [
    { id: 'cemetery', nameAr: 'المقابر', minX: -11.5, maxX: 11.5, minZ: 3.0, maxZ: CEMETERY_FENCE_Z, floorType: 'stone' },
    { id: 'cemetery_house', nameAr: 'البيت الصغير بالمقابر', minX: CEMETERY_HOUSE_BOUNDS.minX, maxX: CEMETERY_HOUSE_BOUNDS.maxX, minZ: CEMETERY_HOUSE_BOUNDS.minZ, maxZ: CEMETERY_HOUSE_BOUNDS.maxZ, floorType: 'wood' },
    { id: 'camp', nameAr: 'ساحة النار', minX: -5.5, maxX: 5.5, minZ: -5.5, maxZ: 3.0, floorType: 'stone' },
    { id: 'cabin', nameAr: 'كوخ الحارس', minX: -14, maxX: -6, minZ: -14, maxZ: -7, floorType: 'wood' },
    { id: 'north_trail', nameAr: 'الممر الشمالي', minX: -W, maxX: W, minZ: -D, maxZ: -5.5, floorType: 'stone' },
    { id: 'east_trail', nameAr: 'الجانب الشرقي', minX: 5.5, maxX: W, minZ: -5.5, maxZ: CEMETERY_FENCE_Z, floorType: 'stone' },
    { id: 'west_trail', nameAr: 'الجانب الغربي', minX: -W, maxX: -5.5, minZ: -5.5, maxZ: CEMETERY_FENCE_Z, floorType: 'stone' },
    { id: 'south_gate', nameAr: 'قدام بوابة المقابر', minX: -W, maxX: W, minZ: CEMETERY_FENCE_Z, maxZ: D, floorType: 'stone' },
  ],
  walls: WALLS,
  doors: DOORS,
  doorHeaders: [
    { x1: -10.9, z1: -7, x2: -9.1, z2: -7, bottomY: 2.5, topY: H, thickness: T },
    { x1: CEMETERY_HOUSE_BOUNDS.minX, z1: -0.3, x2: CEMETERY_HOUSE_BOUNDS.minX, z2: 1.3, bottomY: 2.45, topY: CEMETERY_HOUSE_BOUNDS.height, thickness: 0.4 },
    { x1: CEMETERY_HOUSE_BOUNDS.windowMinX, z1: CEMETERY_HOUSE_BOUNDS.windowZ, x2: CEMETERY_HOUSE_BOUNDS.windowMaxX, z2: CEMETERY_HOUSE_BOUNDS.windowZ, bottomY: CEMETERY_HOUSE_BOUNDS.windowTopY, topY: CEMETERY_HOUSE_BOUNDS.height, thickness: 0.4 },
  ],
  wardrobes: WARDROBES,
  furniture: FURNITURE,
  sconces: [
    { x: 0, y: 1.4, z: 0, nx: 0, nz: 1, color: 0xff8c3a, intensity: 6.0, distance: 16, flickerSpeed: 4.5 },
    { x: -10, y: 2.4, z: -13.6, nx: 0, nz: 1, color: 0xdba058, intensity: 3.8, distance: 11, flickerSpeed: 2.1 },
    { x: 11, y: 2.0, z: -6.0, nx: -1, nz: 0, color: 0xe6a15c, intensity: 3.2, distance: 10, flickerSpeed: 3.2 },
    { x: -14, y: 2.0, z: 8.5, nx: 1, nz: 0, color: 0x8fa8c2, intensity: 2.8, distance: 10, flickerSpeed: 1.9 },
    // Two cemetery iron-post lanterns illuminating the graves behind the gate
    { x: -2.4, y: 2.15, z: 9.4, nx: 0, nz: 1, color: 0xffb35c, intensity: 4.8, distance: 13, flickerSpeed: 3.1 },
    { x: 2.4, y: 2.15, z: 9.4, nx: 0, nz: 1, color: 0xffb35c, intensity: 4.8, distance: 13, flickerSpeed: 2.6 },
  ],
  mirrors: [
    { id: 'fm-1', x: -6.28, y: 1.65, z: -10.5, width: 1.1, height: 1.45, rotY: -Math.PI / 2 },
    { id: 'fm-cem-house', x: CEMETERY_HOUSE_PROPS.mirror.x, y: CEMETERY_HOUSE_PROPS.mirror.y, z: CEMETERY_HOUSE_PROPS.mirror.z, width: 1.0, height: 1.35, rotY: 0 },
  ],
  props: [
    { id: 'fp-1', kind: 'lantern', material: 'glass', x: -8.5, y: 0.8, z: -12.6, labelAr: 'فانوس الحارس' },
    { id: 'fp-2', kind: 'bottle', material: 'glass', x: -3.9, y: 0.9, z: -2.0, labelAr: 'زجاجة' },
    { id: 'fp-3', kind: 'mug', material: 'ceramic', x: 5.5, y: 0.85, z: -4.0, labelAr: 'كوب شاي' },
  ],
  notes: [
    { id: 'fn-1', x: -8.4, y: 0.84, z: -12.5, titleAr: 'ورقة الحارس', bodyAr: 'اتبع الآثار المنوّرة في الأرض… هتوصلك لمكان الحطب والكبريت عشان تولّع النار.' },
    { id: 'fn-2', x: 0.8, y: 0.5, z: 0.8, titleAr: 'خريطة مقطوعة', bodyAr: 'الورق متوزع في الغابة — اجمع الـ ٣ حتت عشان تعرف كود البوابة.' },
  ],
  keySpawns: [
    { id: 'fk-1', x: -8.5, y: 0.84, z: -12.2, labelAr: 'مفتاح الكوخ' },
    { id: 'fk-2', x: 11.2, y: 0.7, z: -7.5, labelAr: 'مفتاح المخيم' },
    { id: 'fk-3', x: -12.0, y: 0.7, z: 9.5, labelAr: 'مفتاح الغرب' },
    { id: 'fk-4', x: 12.0, y: 0.7, z: 11.0, labelAr: 'مفتاح الشرق' },
    { id: 'fk-5', x: 0.0, y: 0.55, z: -12.0, labelAr: 'مفتاح البوابة' },
  ],
  generators: [
    { id: 'fg-1', x: -12.0, z: -9.5, labelAr: 'مولد الكوخ' },
    { id: 'fg-2', x: 12.5, z: -12.0, labelAr: 'مولد الشمال' },
    { id: 'fg-3', x: 14.0, z: 12.0, labelAr: 'مولد الشرق' },
    { id: 'fg-4', x: -12.5, z: 13.0, labelAr: 'مولد الغرب' },
  ],
  toolPickups: [
    { id: 'ft-1', x: -4.0, z: 4.5 },
    { id: 'ft-2', x: 4.2, z: -1.0 },
    { id: 'ft-3', x: 0.0, z: -9.5 },
    { id: 'ft-4', x: -9.0, z: 2.0 },
  ],
  pictures: [
    { id: 'fpic-1', imageUrl: '/images/friend.jpg', x: -10.0, y: 1.75, z: -13.7, width: 1.2, height: 0.9, rotY: 0 },
  ],
  exitDoor: FOREST_ESCAPE_GATE,
  spawnPoints: [
    { x: 0, z: 15.6, yaw: 0 },
    { x: -1.6, z: 15.8, yaw: 0 },
    { x: 1.6, z: 15.8, yaw: 0 },
    { x: -1.2, z: 17.2, yaw: 0 },
    { x: 1.2, z: 17.2, yaw: 0 },
    { x: 0, z: 17.5, yaw: 0 },
  ],
  atmosphere: {
    bgColor: 0x0e1013,
    fogColor: 0x16191d,
    fogDensity: 0.032,
    ambientColor: 0xbec5cc,
    ambientIntensity: 0.65,
    hemiSky: 0xd9e0e8,
    hemiGround: 0x3b352c,
    hemiIntensity: 0.72,
    wallColor: 0x3b3024,
    floorColor: 0xffffff,
    ceilingColor: 0x0a120e,
    outdoor: true,
  },
  staticColliders: [...wallAABBs, ...furnAABBs, ...WARDROBES.map(getWardrobeAABB)],
  corridorRoomIds: ['north_trail', 'east_trail', 'west_trail'],
};
