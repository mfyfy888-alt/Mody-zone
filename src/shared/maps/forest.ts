import { getWardrobeAABB, type AABB, type DoorDef, type FurnitureDef, type WallSegment, type WardrobeDef } from '../houseMap.ts';
import type { MapDefinition } from './types.ts';

const W = 20;
const D = 20;
const H = 4.2;
const T = 0.5;

const wall = (id: string, x1: number, z1: number, x2: number, z2: number): WallSegment => ({
  id,
  x1,
  z1,
  x2,
  z2,
  thickness: T,
  height: H,
});

// Outer timber fence perimeter + small abandoned ranger cabin in the northwest
const WALLS: WallSegment[] = [
  wall('fo-n', -W, -D, W, -D),
  wall('fo-s', -W, D, W, D),
  wall('fo-w', -W, -D, -W, D),
  wall('fo-e', W, -D, W, D),
  // Cabin walls around x:-14..-6, z:-14..-7
  wall('fo-cb-n', -14, -14, -6, -14),
  wall('fo-cb-w', -14, -14, -14, -7),
  wall('fo-cb-e', -6, -14, -6, -7),
  wall('fo-cb-s1', -14, -7, -10.9, -7),
  wall('fo-cb-s2', -9.1, -7, -6, -7),
];

const DOORS: DoorDef[] = [
  { id: 'fd-cabin', label: 'باب الكوخ', x: -10, z: -7, axis: 'x', width: 1.8, swingDir: -1, hingeSide: -1 },
];

// Hollow trunks / tents / cabin wardrobe act as hiding spots
const WARDROBES: WardrobeDef[] = [
  { id: 'fw-cabin', roomId: 'cabin', x: -13.2, z: -10.5, width: 1.45, depth: 0.9, facingYaw: -Math.PI / 2 },
  { id: 'fw-tent1', roomId: 'camp', x: 11.5, z: -6.0, width: 1.5, depth: 1.0, facingYaw: Math.PI / 2 },
  { id: 'fw-tent2', roomId: 'east_trail', x: 12.5, z: 9.0, width: 1.5, depth: 1.0, facingYaw: 0 },
  { id: 'fw-shed', roomId: 'west_trail', x: -14.5, z: 8.5, width: 1.5, depth: 1.0, facingYaw: -Math.PI / 2 },
];

// Crates/tables represent logs, rocks, campfire base, cabin desk
const FURNITURE: FurnitureDef[] = [
  { id: 'ff-desk', kind: 'desk', x: -8.5, z: -12.6, w: 1.8, d: 0.9, h: 0.8, rotationY: 0, collides: true },
  { id: 'ff-fire', kind: 'coffeeTable', x: 0, z: 0, w: 1.6, d: 1.6, h: 0.45, rotationY: 0, collides: true },
  { id: 'ff-log1', kind: 'crates', x: -4.0, z: -2.0, w: 1.4, d: 1.4, h: 0.9, rotationY: 0.2, collides: true },
  { id: 'ff-log2', kind: 'crates', x: 5.5, z: -4.0, w: 1.5, d: 1.2, h: 0.85, rotationY: -0.3, collides: true },
  { id: 'ff-log3', kind: 'crates', x: 6.5, z: 5.5, w: 1.5, d: 1.5, h: 1.0, rotationY: 0.1, collides: true },
  { id: 'ff-log4', kind: 'crates', x: -8.0, z: 6.5, w: 1.6, d: 1.4, h: 1.1, rotationY: -0.15, collides: true },
  { id: 'ff-tree1', kind: 'crates', x: -16.0, z: -2.0, w: 1.3, d: 1.3, h: 2.8, rotationY: 0, collides: true },
  { id: 'ff-tree2', kind: 'crates', x: 15.5, z: -1.5, w: 1.3, d: 1.3, h: 2.8, rotationY: 0, collides: true },
  { id: 'ff-tree3', kind: 'crates', x: 2.0, z: -13.0, w: 1.3, d: 1.3, h: 2.8, rotationY: 0, collides: true },
  { id: 'ff-tree4', kind: 'crates', x: -2.0, z: 10.5, w: 1.3, d: 1.3, h: 2.8, rotationY: 0, collides: true },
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
    { id: 'camp', nameAr: 'ساحة النار', minX: -5.5, maxX: 5.5, minZ: -5.5, maxZ: 5.5, floorType: 'stone' },
    { id: 'cabin', nameAr: 'كوخ الحارس', minX: -14, maxX: -6, minZ: -14, maxZ: -7, floorType: 'wood' },
    { id: 'north_trail', nameAr: 'الممر الشمالي', minX: -W, maxX: W, minZ: -D, maxZ: -5.5, floorType: 'stone' },
    { id: 'east_trail', nameAr: 'الجانب الشرقي', minX: 5.5, maxX: W, minZ: -5.5, maxZ: D, floorType: 'stone' },
    { id: 'west_trail', nameAr: 'الجانب الغربي', minX: -W, maxX: -5.5, minZ: -5.5, maxZ: D, floorType: 'stone' },
    { id: 'south_gate', nameAr: 'بوابة الغابة', minX: -5.5, maxX: 5.5, minZ: 5.5, maxZ: D, floorType: 'stone' },
  ],
  walls: WALLS,
  doors: DOORS,
  doorHeaders: [
    { x1: -10.9, z1: -7, x2: -9.1, z2: -7, bottomY: 2.5, topY: H, thickness: T },
  ],
  wardrobes: WARDROBES,
  furniture: FURNITURE,
  sconces: [
    { x: 0, y: 1.4, z: 0, nx: 0, nz: 1, color: 0xff8c3a, intensity: 6.0, distance: 16, flickerSpeed: 4.5 },
    { x: -10, y: 2.4, z: -13.6, nx: 0, nz: 1, color: 0xdba058, intensity: 3.8, distance: 11, flickerSpeed: 2.1 },
    { x: 11, y: 2.0, z: -6.0, nx: -1, nz: 0, color: 0xe6a15c, intensity: 3.2, distance: 10, flickerSpeed: 3.2 },
    { x: -14, y: 2.0, z: 8.5, nx: 1, nz: 0, color: 0x8fa8c2, intensity: 2.8, distance: 10, flickerSpeed: 1.9 },
  ],
  mirrors: [
    { id: 'fm-1', x: -6.28, y: 1.65, z: -10.5, width: 1.1, height: 1.45, rotY: -Math.PI / 2 },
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
    { id: 'ft-2', x: 8.5, z: -1.0 },
    { id: 'ft-3', x: 0.0, z: -9.5 },
    { id: 'ft-4', x: -9.0, z: 2.0 },
  ],
  pictures: [
    { id: 'fpic-1', imageUrl: '/images/friend.jpg', x: -10.0, y: 1.75, z: -13.7, width: 1.2, height: 0.9, rotY: 0 },
  ],
  exitDoor: { x: 0, z: D, width: 2.6, height: 2.8 },
  spawnPoints: [
    { x: 0, z: 14.5, yaw: 0 },
    { x: -1.8, z: 14.5, yaw: 0 },
    { x: 1.8, z: 14.5, yaw: 0 },
    { x: -1.4, z: 16.0, yaw: 0 },
    { x: 1.4, z: 16.0, yaw: 0 },
    { x: 0, z: 16.4, yaw: 0 },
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
