import { DOOR_HEIGHT, DOOR_WIDTH, getWardrobeAABB, type AABB, type DoorDef, type FurnitureDef, type WallSegment, type WardrobeDef } from '../houseMap.ts';
import type { MapDefinition } from './types.ts';

const W = 16;
const D = 14;
const H = 3.6;
const T = 0.36;

const wall = (id: string, x1: number, z1: number, x2: number, z2: number): WallSegment => ({
  id,
  x1,
  z1,
  x2,
  z2,
  thickness: T,
  height: H,
});

const WALLS: WallSegment[] = [
  wall('sc-n', -W, -D, W, -D),
  wall('sc-s', -W, D, W, D),
  wall('sc-w', -W, -D, -W, D),
  wall('sc-e', W, -D, W, D),
  wall('sc-h1', -W, -3.5, -10.8, -3.5),
  wall('sc-h2', -9.2, -3.5, -0.8, -3.5),
  wall('sc-h3', 0.8, -3.5, 9.2, -3.5),
  wall('sc-h4', 10.8, -3.5, W, -3.5),
  wall('sc-h5', -W, 3.5, -10.8, 3.5),
  wall('sc-h6', -9.2, 3.5, -1.6, 3.5),
  wall('sc-h7', 1.6, 3.5, 9.2, 3.5),
  wall('sc-h8', 10.8, 3.5, W, 3.5),
  wall('sc-v1', -5.5, -D, -5.5, -3.5),
  wall('sc-v2', 5.5, -D, 5.5, -3.5),
  wall('sc-v3', -5.5, 3.5, -5.5, D),
  wall('sc-v4', 5.5, 3.5, 5.5, D),
];

const DOORS: DoorDef[] = [
  { id: 'sd-class1', label: 'فصل 1/أ', x: -10, z: -3.5, axis: 'x', width: DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: 'sd-lib', label: 'مكتبة المدرسة', x: 0, z: -3.5, axis: 'x', width: DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: 'sd-prin', label: 'مكتب المدير', x: 10, z: -3.5, axis: 'x', width: DOOR_WIDTH, swingDir: -1, hingeSide: 1 },
  { id: 'sd-music', label: 'حجرة الجرس', x: -10, z: 3.5, axis: 'x', width: DOOR_WIDTH, swingDir: 1, hingeSide: -1 },
  { id: 'sd-class2', label: 'فصل 2/ب', x: 10, z: 3.5, axis: 'x', width: DOOR_WIDTH, swingDir: 1, hingeSide: 1 },
];

const WARDROBES: WardrobeDef[] = [
  { id: 'sw-1', roomId: 'class_a', x: -15.2, z: -9.5, width: 1.45, depth: 0.9, facingYaw: -Math.PI / 2 },
  { id: 'sw-2', roomId: 'school_lib', x: 4.7, z: -9.5, width: 1.45, depth: 0.9, facingYaw: Math.PI / 2 },
  { id: 'sw-3', roomId: 'principal', x: 15.2, z: -9.5, width: 1.45, depth: 0.9, facingYaw: Math.PI / 2 },
  { id: 'sw-4', roomId: 'bell_room', x: -15.2, z: 9.5, width: 1.45, depth: 0.9, facingYaw: -Math.PI / 2 },
  { id: 'sw-5', roomId: 'class_b', x: 15.2, z: 9.5, width: 1.45, depth: 0.9, facingYaw: Math.PI / 2 },
];

const FURNITURE: FurnitureDef[] = [
  { id: 'sf-d1', kind: 'desk', x: -11.5, z: -10.5, w: 1.6, d: 0.9, h: 0.8, rotationY: 0, collides: true },
  { id: 'sf-d2', kind: 'desk', x: -8.5, z: -10.5, w: 1.6, d: 0.9, h: 0.8, rotationY: 0, collides: true },
  { id: 'sf-bs1', kind: 'bookshelf', x: -2.0, z: -13.1, w: 2.6, d: 0.65, h: 2.6, rotationY: 0, collides: true },
  { id: 'sf-bs2', kind: 'bookshelf', x: 1.4, z: -13.1, w: 2.6, d: 0.65, h: 2.6, rotationY: 0, collides: true },
  { id: 'sf-pr', kind: 'desk', x: 10.6, z: -10.5, w: 2.2, d: 1.1, h: 0.85, rotationY: 0, collides: true },
  { id: 'sf-bt', kind: 'table', x: -10.5, z: 9.5, w: 2.0, d: 1.1, h: 0.82, rotationY: 0, collides: true },
  { id: 'sf-d3', kind: 'desk', x: 10.5, z: 9.5, w: 2.0, d: 1.0, h: 0.82, rotationY: 0, collides: true },
  { id: 'sf-ch1', kind: 'chair', x: 10.5, z: 10.6, w: 0.6, d: 0.6, h: 0.9, rotationY: Math.PI, collides: false },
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

export const schoolMap: MapDefinition = {
  id: 'school',
  nameAr: 'المدرسة القديمة',
  shortDescAr: 'فصول ومكاتب وسبورة وجرس قديم ومكتبة سرية.',
  halfW: W,
  halfD: D,
  wallHeight: H,
  wallThickness: T,
  rooms: [
    { id: 'courtyard', nameAr: 'مدخل المدرسة', minX: -5.5, maxX: 5.5, minZ: 3.5, maxZ: D, floorType: 'stone' },
    { id: 'corridor', nameAr: 'طرقة الفصول', minX: -W, maxX: W, minZ: -3.5, maxZ: 3.5, floorType: 'tile' },
    { id: 'class_a', nameAr: 'فصل 1/أ', minX: -W, maxX: -5.5, minZ: -D, maxZ: -3.5, floorType: 'wood' },
    { id: 'school_lib', nameAr: 'مكتبة المدرسة', minX: -5.5, maxX: 5.5, minZ: -D, maxZ: -3.5, floorType: 'wood' },
    { id: 'principal', nameAr: 'مكتب المدير', minX: 5.5, maxX: W, minZ: -D, maxZ: -3.5, floorType: 'wood' },
    { id: 'bell_room', nameAr: 'حجرة الجرس', minX: -W, maxX: -5.5, minZ: 3.5, maxZ: D, floorType: 'wood' },
    { id: 'class_b', nameAr: 'فصل 2/ب', minX: 5.5, maxX: W, minZ: 3.5, maxZ: D, floorType: 'wood' },
  ],
  walls: WALLS,
  doors: DOORS,
  doorHeaders: [
    ...DOORS.map((d) => ({
      x1: d.x - d.width / 2,
      z1: d.z,
      x2: d.x + d.width / 2,
      z2: d.z,
      bottomY: DOOR_HEIGHT,
      topY: H,
      thickness: T,
    })),
    { x1: -1.6, z1: 3.5, x2: 1.6, z2: 3.5, bottomY: 2.75, topY: H, thickness: T },
  ],
  wardrobes: WARDROBES,
  furniture: FURNITURE,
  sconces: [
    { x: 0, y: 2.5, z: 10.0, nx: 0, nz: -1, color: 0xffe0a3, intensity: 4.2, distance: 12, flickerSpeed: 2.1 },
    { x: -10, y: 2.5, z: -3.1, nx: 0, nz: 1, color: 0xf2c97d, intensity: 3.4, distance: 11, flickerSpeed: 3.9 },
    { x: 0, y: 2.5, z: 0, nx: 0, nz: 1, color: 0xffd584, intensity: 4.0, distance: 13, flickerSpeed: 1.4 },
    { x: 10, y: 2.5, z: -3.1, nx: 0, nz: 1, color: 0xebb96c, intensity: 3.2, distance: 11, flickerSpeed: 4.8 },
    { x: -10, y: 2.5, z: -13.6, nx: 0, nz: 1, color: 0x9bd19b, intensity: 2.8, distance: 9, flickerSpeed: 1.2 },
  ],
  mirrors: [
    { id: 'sm-1', x: -5.28, y: 1.65, z: 8.5, width: 1.15, height: 1.5, rotY: Math.PI / 2 },
    { id: 'sm-2', x: 5.28, y: 1.65, z: 8.5, width: 1.15, height: 1.5, rotY: -Math.PI / 2 },
  ],
  props: [
    { id: 'sp-1', kind: 'mug', material: 'ceramic', x: 10.8, y: 0.85, z: -10.4, labelAr: 'كوب المدير' },
    { id: 'sp-2', kind: 'vase', material: 'ceramic', x: -10.5, y: 0.82, z: 9.5, labelAr: 'مزهرية' },
    { id: 'sp-3', kind: 'bottle', material: 'glass', x: -8.6, y: 0.8, z: -10.5, labelAr: 'حبر زجاج' },
  ],
  notes: [
    { id: 'sn-1', x: 10.2, y: 0.88, z: -10.6, titleAr: 'مفكرة المدير', bodyAr: 'المسألة على السبورة في فصل 1/أ تفتح الدرج السري.' },
    { id: 'sn-2', x: -10.8, y: 0.84, z: 9.8, titleAr: 'جدول الحصص', bodyAr: 'الترتيب الصح للحصص موجود على الورقة. لو رتبت الكتب صح هتسمع صوت القفل.' },
  ],
  keySpawns: [
    { id: 'sk-1', x: -11.5, y: 0.83, z: -10.5, labelAr: 'مفتاح فصل 1/أ' },
    { id: 'sk-2', x: 0.0, y: 0.9, z: -12.2, labelAr: 'مفتاح المكتبة' },
    { id: 'sk-3', x: 10.6, y: 0.88, z: -10.5, labelAr: 'مفتاح المدير' },
    { id: 'sk-4', x: -10.5, y: 0.85, z: 9.5, labelAr: 'مفتاح الجرس' },
    { id: 'sk-5', x: 10.5, y: 0.85, z: 9.5, labelAr: 'مفتاح فصل 2/ب' },
  ],
  generators: [
    { id: 'sg-1', x: -13.5, z: -6.5, labelAr: 'مولد الفصل الشمالي' },
    { id: 'sg-2', x: 13.5, z: -6.0, labelAr: 'مولد الإدارة' },
    { id: 'sg-3', x: -13.5, z: 6.5, labelAr: 'مولد الجرس' },
    { id: 'sg-4', x: 13.5, z: 12.2, labelAr: 'مولد الفناء' },
  ],
  toolPickups: [
    { id: 'st-1', x: -6.5, z: 0.0 },
    { id: 'st-2', x: 6.5, z: 0.0 },
    { id: 'st-3', x: 0.0, z: -9.5 },
    { id: 'st-4', x: -10.0, z: 12.0 },
  ],
  pictures: [
    { id: 'spic-1', imageUrl: '/images/friend.jpg', x: 0.0, y: 1.85, z: -13.75, width: 1.25, height: 0.95, rotY: 0 },
  ],
  exitDoor: { x: 0, z: D, width: 2.2, height: 2.6 },
  spawnPoints: [
    { x: 0, z: 10.5, yaw: 0 },
    { x: -1.6, z: 10.5, yaw: 0 },
    { x: 1.6, z: 10.5, yaw: 0 },
    { x: -1.2, z: 12.0, yaw: 0 },
    { x: 1.2, z: 12.0, yaw: 0 },
    { x: 0, z: 12.2, yaw: 0 },
  ],
  atmosphere: {
    bgColor: 0x090806,
    fogColor: 0x0d0b08,
    fogDensity: 0.078,
    ambientColor: 0x3b352a,
    ambientIntensity: 0.45,
    hemiSky: 0x5c503a,
    hemiGround: 0x1a150e,
    hemiIntensity: 0.36,
    wallColor: 0x827862,
    floorColor: 0x574c3c,
    ceilingColor: 0x363026,
  },
  staticColliders: [...wallAABBs, ...furnAABBs, ...WARDROBES.map(getWardrobeAABB)],
  corridorRoomIds: ['corridor'],
};
