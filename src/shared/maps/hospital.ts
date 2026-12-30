import { DOOR_HEIGHT, DOOR_WIDTH, getWardrobeAABB, type AABB, type DoorDef, type FurnitureDef, type WallSegment, type WardrobeDef } from '../houseMap.ts';
import type { MapDefinition } from './types.ts';

const W = 16;
const D = 14;
const H = 3.7;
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
  wall('ho-n', -W, -D, W, -D),
  wall('ho-s', -W, D, W, D),
  wall('ho-w', -W, -D, -W, D),
  wall('ho-e', W, -D, W, D),
  // Corridor dividers z = -3.5 and z = 3.5
  wall('ho-h1', -W, -3.5, -10.8, -3.5),
  wall('ho-h2', -9.2, -3.5, -0.8, -3.5),
  wall('ho-h3', 0.8, -3.5, 9.2, -3.5),
  wall('ho-h4', 10.8, -3.5, W, -3.5),
  wall('ho-h5', -W, 3.5, -10.8, 3.5),
  wall('ho-h6', -9.2, 3.5, -1.6, 3.5),
  wall('ho-h7', 1.6, 3.5, 9.2, 3.5),
  wall('ho-h8', 10.8, 3.5, W, 3.5),
  // Vertical dividers x = -5.5 and x = 5.5
  wall('ho-v1', -5.5, -D, -5.5, -3.5),
  wall('ho-v2', 5.5, -D, 5.5, -3.5),
  wall('ho-v3', -5.5, 3.5, -5.5, D),
  wall('ho-v4', 5.5, 3.5, 5.5, D),
];

const DOORS: DoorDef[] = [
  { id: 'hd-ward-a', label: 'عنبر أ', x: -10, z: -3.5, axis: 'x', width: DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: 'hd-xray', label: 'غرفة الأشعة', x: 0, z: -3.5, axis: 'x', width: DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: 'hd-pharm', label: 'الصيدلية', x: 10, z: -3.5, axis: 'x', width: DOOR_WIDTH, swingDir: -1, hingeSide: 1 },
  { id: 'hd-ward-b', label: 'عنبر ب', x: -10, z: 3.5, axis: 'x', width: DOOR_WIDTH, swingDir: 1, hingeSide: -1 },
  { id: 'hd-ecg', label: 'غرفة القلب', x: 10, z: 3.5, axis: 'x', width: DOOR_WIDTH, swingDir: 1, hingeSide: 1 },
];

const WARDROBES: WardrobeDef[] = [
  { id: 'hw-1', roomId: 'ward_a', x: -15.2, z: -9.5, width: 1.45, depth: 0.9, facingYaw: -Math.PI / 2 },
  { id: 'hw-2', roomId: 'xray', x: 4.7, z: -9.5, width: 1.45, depth: 0.9, facingYaw: Math.PI / 2 },
  { id: 'hw-3', roomId: 'pharmacy', x: 15.2, z: -9.5, width: 1.45, depth: 0.9, facingYaw: Math.PI / 2 },
  { id: 'hw-4', roomId: 'ward_b', x: -15.2, z: 9.5, width: 1.45, depth: 0.9, facingYaw: -Math.PI / 2 },
  { id: 'hw-5', roomId: 'ecg', x: 15.2, z: 9.5, width: 1.45, depth: 0.9, facingYaw: Math.PI / 2 },
];

const FURNITURE: FurnitureDef[] = [
  { id: 'hf-bed1', kind: 'bed', x: -12.0, z: -11.5, w: 1.8, d: 2.3, h: 0.95, rotationY: 0, collides: true },
  { id: 'hf-bed2', kind: 'bed', x: -8.0, z: -11.5, w: 1.8, d: 2.3, h: 0.95, rotationY: 0, collides: true },
  { id: 'hf-bed3', kind: 'bed', x: -11.5, z: 11.2, w: 1.8, d: 2.3, h: 0.95, rotationY: 0, collides: true },
  { id: 'hf-xdesk', kind: 'desk', x: 0, z: -11.5, w: 2.6, d: 1.0, h: 0.85, rotationY: 0, collides: true },
  { id: 'hf-ph1', kind: 'rack', x: 10.5, z: -12.6, w: 3.4, d: 0.65, h: 2.3, rotationY: 0, collides: true },
  { id: 'hf-ph2', kind: 'counter', x: 10.5, z: -8.0, w: 2.6, d: 0.8, h: 0.95, rotationY: 0, collides: true },
  { id: 'hf-ecg', kind: 'table', x: 10.5, z: 9.5, w: 2.2, d: 1.1, h: 0.85, rotationY: 0, collides: true },
  { id: 'hf-rec', kind: 'counter', x: 0, z: 6.4, w: 3.6, d: 0.9, h: 1.0, rotationY: 0, collides: true },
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

export const hospitalMap: MapDefinition = {
  id: 'hospital',
  nameAr: 'المستشفى المهجورة',
  shortDescAr: 'ممرات طويلة باردة وأصوات صدى عالية، عنابر وأشعة وصيدلية.',
  halfW: W,
  halfD: D,
  wallHeight: H,
  wallThickness: T,
  rooms: [
    { id: 'reception', nameAr: 'الاستقبال', minX: -5.5, maxX: 5.5, minZ: 3.5, maxZ: D, floorType: 'tile' },
    { id: 'corridor', nameAr: 'الممر الطبي', minX: -W, maxX: W, minZ: -3.5, maxZ: 3.5, floorType: 'tile' },
    { id: 'ward_a', nameAr: 'عنبر أ', minX: -W, maxX: -5.5, minZ: -D, maxZ: -3.5, floorType: 'tile' },
    { id: 'xray', nameAr: 'غرفة الأشعة', minX: -5.5, maxX: 5.5, minZ: -D, maxZ: -3.5, floorType: 'stone' },
    { id: 'pharmacy', nameAr: 'الصيدلية', minX: 5.5, maxX: W, minZ: -D, maxZ: -3.5, floorType: 'tile' },
    { id: 'ward_b', nameAr: 'عنبر ب', minX: -W, maxX: -5.5, minZ: 3.5, maxZ: D, floorType: 'tile' },
    { id: 'ecg', nameAr: 'غرفة القلب', minX: 5.5, maxX: W, minZ: 3.5, maxZ: D, floorType: 'tile' },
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
    { x: 0, y: 2.6, z: 10.5, nx: 0, nz: -1, color: 0xaad8e6, intensity: 4.5, distance: 12, flickerSpeed: 3.8 },
    { x: -10, y: 2.6, z: -3.1, nx: 0, nz: 1, color: 0x99d1dc, intensity: 3.8, distance: 12, flickerSpeed: 5.2 },
    { x: 0, y: 2.6, z: 0, nx: 0, nz: 1, color: 0xbde6f0, intensity: 4.2, distance: 14, flickerSpeed: 2.1 },
    { x: 10, y: 2.6, z: -3.1, nx: 0, nz: 1, color: 0x95ccd6, intensity: 3.6, distance: 12, flickerSpeed: 4.5 },
    { x: 0, y: 2.6, z: -13.6, nx: 0, nz: 1, color: 0x80d4e8, intensity: 3.5, distance: 10, flickerSpeed: 1.6 },
    { x: 10.5, y: 2.6, z: -13.6, nx: 0, nz: 1, color: 0x98e0b8, intensity: 3.0, distance: 10, flickerSpeed: 2.9 },
  ],
  mirrors: [
    { id: 'hm-1', x: -5.28, y: 1.65, z: 8.5, width: 1.2, height: 1.5, rotY: Math.PI / 2 },
    { id: 'hm-2', x: 5.28, y: 1.65, z: -8.0, width: 1.2, height: 1.5, rotY: -Math.PI / 2 },
  ],
  props: [
    { id: 'hp-1', kind: 'flask', material: 'glass', x: 10.2, y: 0.95, z: -8.0, labelAr: 'قارورة طبية' },
    { id: 'hp-2', kind: 'bottle', material: 'glass', x: 11.2, y: 0.95, z: -8.1, labelAr: 'زجاجة دواء' },
    { id: 'hp-3', kind: 'mug', material: 'ceramic', x: -0.9, y: 1.0, z: 6.4, labelAr: 'كوب طبيب' },
    { id: 'hp-4', kind: 'flask', material: 'glass', x: 0.7, y: 0.85, z: -11.4, labelAr: 'أنبوبة أشعة' },
  ],
  notes: [
    { id: 'hn-1', x: 0.2, y: 1.02, z: 6.4, titleAr: 'سجل الاستقبال', bodyAr: 'تم إغلاق الدور الثاني بعد عطل جهاز القلب. الملفات مرتبة في عنبر أ.' },
    { id: 'hn-2', x: -12.0, y: 0.98, z: -10.5, titleAr: 'ملف المريض', bodyAr: 'صوت الممر بيرد الصدى مرتين… لو سمعت ضحكة وراك بص في المراية بس بلاش تلف بسرعة.' },
  ],
  keySpawns: [
    { id: 'hk-1', x: -10.0, y: 0.65, z: -10.0, labelAr: 'مفتاح العنبر' },
    { id: 'hk-2', x: 0.0, y: 0.88, z: -11.5, labelAr: 'مفتاح الأشعة' },
    { id: 'hk-3', x: 11.5, y: 0.98, z: -8.0, labelAr: 'مفتاح الصيدلية' },
    { id: 'hk-4', x: 10.5, y: 0.88, z: 9.5, labelAr: 'مفتاح غرفة القلب' },
    { id: 'hk-5', x: -10.5, y: 0.65, z: 10.5, labelAr: 'مفتاح الطوارئ' },
  ],
  generators: [
    { id: 'hg-1', x: -13.5, z: -6.5, labelAr: 'مولد عنبر أ' },
    { id: 'hg-2', x: 13.5, z: -6.0, labelAr: 'مولد الصيدلية' },
    { id: 'hg-3', x: -13.5, z: 6.5, labelAr: 'مولد عنبر ب' },
    { id: 'hg-4', x: 13.5, z: 12.2, labelAr: 'مولد القلب' },
  ],
  toolPickups: [
    { id: 'ht-1', x: -6.0, z: 0.0 },
    { id: 'ht-2', x: 6.0, z: 0.0 },
    { id: 'ht-3', x: -10.0, z: -7.0 },
    { id: 'ht-4', x: 12.5, z: 6.5 },
  ],
  pictures: [
    { id: 'hpic-1', imageUrl: '/images/friend.jpg', x: 5.28, y: 1.8, z: 8.5, width: 1.2, height: 0.95, rotY: -Math.PI / 2 },
    { id: 'hpic-2-poster', imageUrl: '/assets/aistudio/WhatsApp_Image_2026-12-30_at_1.30.52_PM_5e81078a.jpeg', x: 5.28, y: 1.68, z: 7.0, width: 1.06, height: 1.92, rotY: -Math.PI / 2 },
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
    bgColor: 0x050a0c,
    fogColor: 0x061014,
    fogDensity: 0.082,
    ambientColor: 0x2a454d,
    ambientIntensity: 0.45,
    hemiSky: 0x45707d,
    hemiGround: 0x10181a,
    hemiIntensity: 0.4,
    wallColor: 0x6c8082,
    floorColor: 0x4f5a5c,
    ceilingColor: 0x2b3638,
  },
  staticColliders: [...wallAABBs, ...furnAABBs, ...WARDROBES.map(getWardrobeAABB)],
  corridorRoomIds: ['corridor'],
};
