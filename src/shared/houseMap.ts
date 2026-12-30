export const HOUSE_HALF_W = 16;
export const HOUSE_HALF_D = 14;
export const WALL_HEIGHT = 3.6;
export const WALL_THICKNESS = 0.36;
export const DOOR_WIDTH = 1.6;
export const DOOR_HEIGHT = 2.45;
export const PLAYER_RADIUS = 0.36;
export const PLAYER_EYE_HEIGHT = 1.62;
export const WALK_SPEED = 3.5;
export const SPRINT_SPEED = 5.4;
export const DOOR_INTERACT_DIST = 2.6;
export const WARDROBE_INTERACT_DIST = 2.4;
export const DRAWER_INTERACT_DIST = 2.3;

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WallSegment {
  id: string;
  floor?: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  thickness: number;
  height: number;
}

export interface DoorHeader {
  floor?: number;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  bottomY: number;
  topY: number;
  thickness: number;
}

export interface DoorDef {
  id: string;
  floor?: number;
  label: string;
  x: number;
  z: number;
  axis: 'x' | 'z'; // 'x' means wall runs along X, door spans X
  width: number;
  swingDir: 1 | -1; // which side it swings toward when opened
  hingeSide: 1 | -1; // which end of the doorway has the hinge
}

export interface WardrobeDef {
  id: string;
  floor?: number;
  roomId: string;
  x: number;
  z: number;
  width: number; // width along front opening
  depth: number; // depth back-to-front
  facingYaw: number; // direction outward from wardrobe (0 = -Z, PI = +Z, -PI/2 = +X, PI/2 = -X)
}

export interface DrawerDef {
  id: string;
  floor?: number;
  parentFurnitureId: string;
  labelAr: string;
  /** Center X/Z of the drawer tray when closed */
  x: number;
  z: number;
  /** Exact Y of the INNER bottom surface where items rest inside the drawer */
  y: number;
  /** Width perpendicular to slide direction */
  width: number;
  /** Depth along slide direction */
  depth: number;
  /** Height of the drawer side walls */
  height: number;
  /** Unit slide vector pointing outward toward the room */
  slideDirX: 1 | -1 | 0;
  slideDirZ: 1 | -1 | 0;
  /** Maximum slide distance in meters when open */
  maxSlide: number;
}

export interface RoomDef {
  id: string;
  floor?: number;
  nameAr: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorType: 'wood' | 'tile' | 'stone';
}

export interface FurnitureDef {
  id: string;
  floor?: number;
  kind:
    | 'bed'
    | 'nightstand'
    | 'bookshelf'
    | 'table'
    | 'chair'
    | 'diningTable'
    | 'counter'
    | 'stove'
    | 'crates'
    | 'rack'
    | 'sofa'
    | 'coffeeTable'
    | 'desk'
    | 'consoleTable'
    | 'grandfatherClock'
    | 'cabinet';
  x: number;
  z: number;
  w: number; // X extent (for collision & sizing)
  d: number; // Z extent (for collision & sizing)
  h: number;
  rotationY: number;
  collides: boolean;
}

export interface SconceDef {
  floor?: number;
  x: number;
  y: number;
  z: number;
  nx: number; // normal pointing out from wall
  nz: number;
  color: number;
  intensity: number;
  distance: number;
  flickerSpeed: number;
}

export const ROOMS: RoomDef[] = [
  { id: 'foyer', nameAr: 'البهو الرئيسي', minX: -6, maxX: 6, minZ: 0, maxZ: 14, floorType: 'wood' },
  { id: 'corridor', nameAr: 'الممر الرئيسي', minX: -16, maxX: 16, minZ: -4, maxZ: 0, floorType: 'wood' },
  { id: 'bedroom', nameAr: 'غرفة النوم القديمة', minX: -16, maxX: -6, minZ: -14, maxZ: -4, floorType: 'wood' },
  { id: 'library', nameAr: 'المكتبة المهجورة', minX: -6, maxX: 6, minZ: -14, maxZ: -4, floorType: 'wood' },
  { id: 'dining', nameAr: 'غرفة الطعام', minX: 6, maxX: 16, minZ: -14, maxZ: -4, floorType: 'wood' },
  { id: 'kitchen', nameAr: 'المطبخ', minX: -16, maxX: -6, minZ: 0, maxZ: 8, floorType: 'tile' },
  { id: 'storage', nameAr: 'المخزن', minX: -16, maxX: -6, minZ: 8, maxZ: 14, floorType: 'stone' },
  { id: 'living', nameAr: 'غرفة المعيشة', minX: 6, maxX: 16, minZ: 0, maxZ: 8, floorType: 'wood' },
  { id: 'study', nameAr: 'غرفة المكتب', minX: 6, maxX: 16, minZ: 8, maxZ: 14, floorType: 'wood' },
];

export const EXIT_DOOR = {
  x: 0,
  z: 14,
  width: 2.2,
  height: 2.6,
};

function wall(id: string, x1: number, z1: number, x2: number, z2: number): WallSegment {
  return { id, x1, z1, x2, z2, thickness: WALL_THICKNESS, height: WALL_HEIGHT };
}

export const WALLS: WallSegment[] = [
  // Outer perimeter
  wall('outer-n', -16, -14, 16, -14),
  wall('outer-s', -16, 14, 16, 14),
  wall('outer-w', -16, -14, -16, 14),
  wall('outer-e', 16, -14, 16, 14),

  // Horizontal z = -4 (North wing divider with 3 doors at x=-11, 0, 11)
  wall('h-n-1', -16, -4, -11.8, -4),
  wall('h-n-2', -10.2, -4, -0.8, -4),
  wall('h-n-3', 0.8, -4, 10.2, -4),
  wall('h-n-4', 11.8, -4, 16, -4),

  // Horizontal z = 0 (Corridor south wall: door at x=-11, open arch at x=0 width 3.0, door at x=11)
  wall('h-c-1', -16, 0, -11.8, 0),
  wall('h-c-2', -10.2, 0, -1.5, 0),
  wall('h-c-3', 1.5, 0, 10.2, 0),
  wall('h-c-4', 11.8, 0, 16, 0),

  // Horizontal z = 8 (Kitchen/Storage and Living/Study)
  wall('h-s-1', -16, 8, -11.8, 8),
  wall('h-s-2', -10.2, 8, -6, 8),
  wall('h-s-3', 6, 8, 10.2, 8),
  wall('h-s-4', 11.8, 8, 16, 8),

  // Vertical x = -6 (North wing door z=-9; corridor open -4..0; South doors z=4, z=11)
  wall('v-w-n1', -6, -14, -6, -9.8),
  wall('v-w-n2', -6, -8.2, -6, -4),
  wall('v-w-s1', -6, 0, -6, 3.2),
  wall('v-w-s2', -6, 4.8, -6, 10.2),
  wall('v-w-s3', -6, 11.8, -6, 14),

  // Vertical x = 6 (North wing door z=-9; corridor open -4..0; South doors z=4, z=11)
  wall('v-e-n1', 6, -14, 6, -9.8),
  wall('v-e-n2', 6, -8.2, 6, -4),
  wall('v-e-s1', 6, 0, 6, 3.2),
  wall('v-e-s2', 6, 4.8, 6, 10.2),
  wall('v-e-s3', 6, 11.8, 6, 14),
];

export const DOORS: DoorDef[] = [
  { id: 'd-bed-cor', label: 'باب غرفة النوم', x: -11, z: -4, axis: 'x', width: DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: 'd-lib-cor', label: 'باب المكتبة', x: 0, z: -4, axis: 'x', width: DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: 'd-din-cor', label: 'باب غرفة الطعام', x: 11, z: -4, axis: 'x', width: DOOR_WIDTH, swingDir: -1, hingeSide: 1 },
  { id: 'd-bed-lib', label: 'باب داخلي', x: -6, z: -9, axis: 'z', width: DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: 'd-lib-din', label: 'باب داخلي', x: 6, z: -9, axis: 'z', width: DOOR_WIDTH, swingDir: 1, hingeSide: -1 },
  { id: 'd-kit-cor', label: 'باب المطبخ', x: -11, z: 0, axis: 'x', width: DOOR_WIDTH, swingDir: 1, hingeSide: -1 },
  { id: 'd-liv-cor', label: 'باب غرفة المعيشة', x: 11, z: 0, axis: 'x', width: DOOR_WIDTH, swingDir: 1, hingeSide: 1 },
  { id: 'd-kit-foy', label: 'باب المطبخ', x: -6, z: 4, axis: 'z', width: DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: 'd-liv-foy', label: 'باب المعيشة', x: 6, z: 4, axis: 'z', width: DOOR_WIDTH, swingDir: 1, hingeSide: -1 },
  { id: 'd-kit-sto', label: 'باب المخزن', x: -11, z: 8, axis: 'x', width: DOOR_WIDTH, swingDir: 1, hingeSide: -1 },
  { id: 'd-liv-stu', label: 'باب المكتب', x: 11, z: 8, axis: 'x', width: DOOR_WIDTH, swingDir: 1, hingeSide: 1 },
  { id: 'd-sto-foy', label: 'باب المخزن', x: -6, z: 11, axis: 'z', width: DOOR_WIDTH, swingDir: -1, hingeSide: -1 },
  { id: 'd-stu-foy', label: 'باب المكتب', x: 6, z: 11, axis: 'z', width: DOOR_WIDTH, swingDir: 1, hingeSide: -1 },
];

export const DOOR_HEADERS: DoorHeader[] = [
  ...DOORS.map((d) => ({
    x1: d.axis === 'x' ? d.x - d.width / 2 : d.x,
    z1: d.axis === 'z' ? d.z - d.width / 2 : d.z,
    x2: d.axis === 'x' ? d.x + d.width / 2 : d.x,
    z2: d.axis === 'z' ? d.z + d.width / 2 : d.z,
    bottomY: DOOR_HEIGHT,
    topY: WALL_HEIGHT,
    thickness: WALL_THICKNESS,
  })),
  // Wide foyer archway lintel
  {
    x1: -1.5,
    z1: 0,
    x2: 1.5,
    z2: 0,
    bottomY: 2.75,
    topY: WALL_HEIGHT,
    thickness: WALL_THICKNESS,
  },
];

// facingYaw uses camera yaw convention where forward vector = (-sin(yaw), 0, -cos(yaw))
// -Z (North) => yaw = 0
// +Z (South) => yaw = Math.PI
// +X (East)  => yaw = -Math.PI / 2
// -X (West)  => yaw = Math.PI / 2
export const WARDROBES: WardrobeDef[] = [
  { id: 'w-bedroom', roomId: 'bedroom', x: -15.32, z: -9.5, width: 1.5, depth: 0.9, facingYaw: -Math.PI / 2 },
  { id: 'w-library', roomId: 'library', x: 3.6, z: -13.32, width: 1.5, depth: 0.9, facingYaw: Math.PI },
  { id: 'w-dining', roomId: 'dining', x: 15.32, z: -9.5, width: 1.5, depth: 0.9, facingYaw: Math.PI / 2 },
  { id: 'w-kitchen', roomId: 'kitchen', x: -8.2, z: 7.32, width: 1.45, depth: 0.88, facingYaw: 0 },
  { id: 'w-storage', roomId: 'storage', x: -15.32, z: 11.4, width: 1.5, depth: 0.9, facingYaw: -Math.PI / 2 },
  { id: 'w-living', roomId: 'living', x: 15.32, z: 4.0, width: 1.5, depth: 0.9, facingYaw: Math.PI / 2 },
  { id: 'w-study', roomId: 'study', x: 15.32, z: 11.4, width: 1.5, depth: 0.9, facingYaw: Math.PI / 2 },
];

export const FURNITURE: FurnitureDef[] = [
  // Bedroom
  { id: 'f-bed', kind: 'bed', x: -12.6, z: -12.2, w: 2.2, d: 2.4, h: 1.1, rotationY: 0, collides: true },
  { id: 'f-ns', kind: 'nightstand', x: -10.8, z: -13.2, w: 0.7, d: 0.65, h: 0.7, rotationY: 0, collides: true },
  { id: 'f-bed-cab', kind: 'cabinet', x: -7.5, z: -13.2, w: 1.4, d: 0.7, h: 1.2, rotationY: 0, collides: true },

  // Library
  { id: 'f-bs1', kind: 'bookshelf', x: -3.2, z: -13.3, w: 2.4, d: 0.65, h: 2.7, rotationY: 0, collides: true },
  { id: 'f-bs2', kind: 'bookshelf', x: 0.0, z: -13.3, w: 2.4, d: 0.65, h: 2.7, rotationY: 0, collides: true },
  { id: 'f-lib-tbl', kind: 'table', x: -1.2, z: -8.6, w: 2.0, d: 1.2, h: 0.8, rotationY: 0, collides: true },
  { id: 'f-lib-ch1', kind: 'chair', x: -1.2, z: -7.5, w: 0.55, d: 0.55, h: 0.9, rotationY: 0.25, collides: false },

  // Dining room
  { id: 'f-din-tbl', kind: 'diningTable', x: 10.6, z: -9.2, w: 3.4, d: 1.4, h: 0.82, rotationY: 0, collides: true },
  { id: 'f-din-ch1', kind: 'chair', x: 9.6, z: -10.2, w: 0.55, d: 0.55, h: 0.9, rotationY: Math.PI + 0.15, collides: false },
  { id: 'f-din-ch2', kind: 'chair', x: 11.4, z: -10.2, w: 0.55, d: 0.55, h: 0.9, rotationY: Math.PI - 0.12, collides: false },
  { id: 'f-din-ch3', kind: 'chair', x: 10.2, z: -8.1, w: 0.55, d: 0.55, h: 0.9, rotationY: 0.4, collides: false },
  { id: 'f-din-cab', kind: 'cabinet', x: 11.0, z: -13.3, w: 2.2, d: 0.65, h: 1.15, rotationY: 0, collides: true },

  // Kitchen
  { id: 'f-kit-cnt1', kind: 'counter', x: -15.3, z: 3.8, w: 0.85, d: 4.4, h: 0.92, rotationY: 0, collides: true },
  { id: 'f-kit-stove', kind: 'stove', x: -15.25, z: 6.7, w: 0.9, d: 1.0, h: 0.95, rotationY: 0, collides: true },
  { id: 'f-kit-tbl', kind: 'table', x: -10.8, z: 4.0, w: 1.9, d: 1.2, h: 0.8, rotationY: 0, collides: true },

  // Storage
  { id: 'f-sto-cr1', kind: 'crates', x: -11.4, z: 12.6, w: 1.6, d: 1.3, h: 1.35, rotationY: 0.08, collides: true },
  { id: 'f-sto-cr2', kind: 'crates', x: -8.4, z: 12.7, w: 1.2, d: 1.2, h: 1.0, rotationY: -0.1, collides: true },
  { id: 'f-sto-rack', kind: 'rack', x: -13.5, z: 9.0, w: 2.2, d: 0.6, h: 2.3, rotationY: 0, collides: true },

  // Main Foyer
  { id: 'f-foy-con1', kind: 'consoleTable', x: -4.9, z: 1.5, w: 0.7, d: 1.6, h: 0.9, rotationY: 0, collides: true },
  { id: 'f-foy-clk', kind: 'grandfatherClock', x: 4.9, z: 1.2, w: 0.75, d: 0.75, h: 2.45, rotationY: -Math.PI / 2, collides: true },
  { id: 'f-foy-con2', kind: 'consoleTable', x: -4.9, z: 7.5, w: 0.7, d: 1.5, h: 0.9, rotationY: 0, collides: true },

  // Living Room
  { id: 'f-liv-sofa', kind: 'sofa', x: 10.6, z: 6.2, w: 2.6, d: 1.0, h: 0.9, rotationY: Math.PI, collides: true },
  { id: 'f-liv-ct', kind: 'coffeeTable', x: 10.6, z: 4.4, w: 1.6, d: 0.9, h: 0.48, rotationY: 0, collides: true },
  { id: 'f-liv-cab', kind: 'cabinet', x: 13.8, z: 1.2, w: 1.8, d: 0.6, h: 0.95, rotationY: 0, collides: true },

  // Study
  { id: 'f-stu-desk', kind: 'desk', x: 11.2, z: 11.6, w: 2.0, d: 1.0, h: 0.8, rotationY: 0, collides: true },
  { id: 'f-stu-ch', kind: 'chair', x: 11.2, z: 12.6, w: 0.6, d: 0.6, h: 0.95, rotationY: Math.PI, collides: false },
  { id: 'f-stu-bs', kind: 'bookshelf', x: 8.2, z: 13.3, w: 2.0, d: 0.65, h: 2.6, rotationY: 0, collides: true },
];

export const HOUSE_DRAWERS: DrawerDef[] = [
  // Bedroom nightstand (f-ns: x=-10.8, z=-13.2, w=0.70, d=0.65, h=0.70)
  {
    id: 'dr-bed-ns',
    floor: 0,
    parentFurnitureId: 'f-ns',
    labelAr: 'درج الكومودينو',
    x: -10.8,
    z: -13.2,
    y: 0.42,
    width: 0.56,
    depth: 0.54,
    height: 0.19,
    slideDirX: 0,
    slideDirZ: 1,
    maxSlide: 0.4,
  },
  // Bedroom cabinet (f-bed-cab: x=-7.5, z=-13.2, w=1.40, d=0.70, h=1.20)
  {
    id: 'dr-bed-cab',
    floor: 0,
    parentFurnitureId: 'f-bed-cab',
    labelAr: 'درج خزانة غرفة النوم',
    x: -7.5,
    z: -13.2,
    y: 0.86,
    width: 1.24,
    depth: 0.58,
    height: 0.22,
    slideDirX: 0,
    slideDirZ: 1,
    maxSlide: 0.44,
  },
  // Dining cabinet (f-din-cab: x=11.0, z=-13.3, w=2.20, d=0.65, h=1.15)
  {
    id: 'dr-din-cab',
    floor: 0,
    parentFurnitureId: 'f-din-cab',
    labelAr: 'درج بوفيه الطعام',
    x: 11.0,
    z: -13.3,
    y: 0.82,
    width: 2.0,
    depth: 0.54,
    height: 0.21,
    slideDirX: 0,
    slideDirZ: 1,
    maxSlide: 0.42,
  },
  // Kitchen counter (f-kit-cnt1: x=-15.3, z=3.8, w=0.85, d=4.40, h=0.92)
  {
    id: 'dr-kit-cnt',
    floor: 0,
    parentFurnitureId: 'f-kit-cnt1',
    labelAr: 'درج كاونتر المطبخ',
    x: -15.3,
    z: 4.8,
    y: 0.64,
    width: 0.78,
    depth: 0.72,
    height: 0.17,
    slideDirX: 1,
    slideDirZ: 0,
    maxSlide: 0.44,
  },
  // Foyer north console table (f-foy-con1: x=-4.9, z=1.5, w=0.70, d=1.60, h=0.90)
  {
    id: 'dr-foy-con1',
    floor: 0,
    parentFurnitureId: 'f-foy-con1',
    labelAr: 'درج كونسول البهو',
    x: -4.9,
    z: 1.5,
    y: 0.66,
    width: 1.24,
    depth: 0.56,
    height: 0.14,
    slideDirX: 1,
    slideDirZ: 0,
    maxSlide: 0.38,
  },
  // Living room cabinet (f-liv-cab: x=13.8, z=1.2, w=1.80, d=0.60, h=0.95)
  {
    id: 'dr-liv-cab',
    floor: 0,
    parentFurnitureId: 'f-liv-cab',
    labelAr: 'درج دولاب الصالة',
    x: 13.8,
    z: 1.2,
    y: 0.64,
    width: 1.62,
    depth: 0.5,
    height: 0.2,
    slideDirX: 0,
    slideDirZ: 1,
    maxSlide: 0.38,
  },
  // Study desk (f-stu-desk: x=11.2, z=11.6, w=2.00, d=1.00, h=0.80) — slides north away from chair
  {
    id: 'dr-stu-desk',
    floor: 0,
    parentFurnitureId: 'f-stu-desk',
    labelAr: 'درج مكتب الدراسة',
    x: 11.2,
    z: 11.6,
    y: 0.56,
    width: 1.58,
    depth: 0.8,
    height: 0.14,
    slideDirX: 0,
    slideDirZ: -1,
    maxSlide: 0.42,
  },
];

export const WALL_SCONCES: SconceDef[] = [
  // Foyer warm dim sconces
  { x: -5.72, y: 2.15, z: 6.5, nx: 1, nz: 0, color: 0xd4944e, intensity: 4.5, distance: 11, flickerSpeed: 1.7 },
  { x: 5.72, y: 2.15, z: 6.5, nx: -1, nz: 0, color: 0xcf8e48, intensity: 3.8, distance: 10, flickerSpeed: 2.6 },
  // Corridor sconces (spaced for atmospheric pools of light & shadow)
  { x: 0, y: 2.25, z: -0.25, nx: 0, nz: -1, color: 0xd18f4a, intensity: 4.2, distance: 11, flickerSpeed: 3.4 },
  { x: -9.0, y: 2.25, z: -3.72, nx: 0, nz: 1, color: 0xc4823d, intensity: 3.0, distance: 9, flickerSpeed: 4.8 },
  { x: 9.0, y: 2.25, z: -3.72, nx: 0, nz: 1, color: 0x8ea9c4, intensity: 2.6, distance: 9, flickerSpeed: 0.9 },
  // Library & Dining hints
  { x: -1.5, y: 2.2, z: -13.7, nx: 0, nz: 1, color: 0xc48440, intensity: 2.6, distance: 9, flickerSpeed: 2.1 },
  { x: 10.6, y: 2.2, z: -13.7, nx: 0, nz: 1, color: 0x8ba2b8, intensity: 2.4, distance: 9, flickerSpeed: 1.3 },
  // Kitchen & Living hints
  { x: -15.7, y: 2.15, z: 2.0, nx: 1, nz: 0, color: 0x99b0ad, intensity: 2.8, distance: 9, flickerSpeed: 5.2 },
  { x: 10.6, y: 2.15, z: 7.72, nx: 0, nz: -1, color: 0xcf8c46, intensity: 2.6, distance: 9, flickerSpeed: 2.3 },
];

export const SPAWN_POINTS: Array<{ x: number; z: number; yaw: number }> = [
  { x: 0.0, z: 9.6, yaw: 0 },
  { x: -1.8, z: 9.6, yaw: 0 },
  { x: 1.8, z: 9.6, yaw: 0 },
  { x: -1.2, z: 11.4, yaw: 0 },
  { x: 1.2, z: 11.4, yaw: 0 },
  { x: 0.0, z: 11.8, yaw: 0 },
];

export function getWallAABBs(): AABB[] {
  return WALLS.map((w) => {
    const ht = w.thickness / 2;
    return {
      minX: Math.min(w.x1, w.x2) - ht,
      maxX: Math.max(w.x1, w.x2) + ht,
      minZ: Math.min(w.z1, w.z2) - ht,
      maxZ: Math.max(w.z1, w.z2) + ht,
    };
  });
}

export function getFurnitureAABBs(): AABB[] {
  return FURNITURE.filter((f) => f.collides).map((f) => ({
    minX: f.x - f.w / 2,
    maxX: f.x + f.w / 2,
    minZ: f.z - f.d / 2,
    maxZ: f.z + f.d / 2,
  }));
}

export function getWardrobeAABB(w: WardrobeDef): AABB {
  // facingYaw 0 or PI -> wide along X, deep along Z
  const alongX = Math.abs(Math.cos(w.facingYaw)) > 0.5;
  const hw = (alongX ? w.width : w.depth) / 2;
  const hd = (alongX ? w.depth : w.width) / 2;
  return {
    minX: w.x - hw,
    maxX: w.x + hw,
    minZ: w.z - hd,
    maxZ: w.z + hd,
  };
}

export function getDoorAABB(d: DoorDef): AABB {
  const halfThick = 0.14;
  if (d.axis === 'x') {
    return {
      minX: d.x - d.width / 2,
      maxX: d.x + d.width / 2,
      minZ: d.z - halfThick,
      maxZ: d.z + halfThick,
    };
  }
  return {
    minX: d.x - halfThick,
    maxX: d.x + halfThick,
    minZ: d.z - d.width / 2,
    maxZ: d.z + d.width / 2,
  };
}

export function getWardrobeFrontPosition(w: WardrobeDef): { x: number; z: number } {
  const fx = -Math.sin(w.facingYaw);
  const fz = -Math.cos(w.facingYaw);
  const dist = w.depth / 2 + PLAYER_RADIUS + 0.35;
  return { x: w.x + fx * dist, z: w.z + fz * dist };
}

export function getWardrobeInsidePosition(w: WardrobeDef): { x: number; z: number } {
  return { x: w.x, z: w.z };
}

const STATIC_COLLIDERS: AABB[] = [
  ...getWallAABBs(),
  ...getFurnitureAABBs(),
  ...WARDROBES.map(getWardrobeAABB),
];

export function resolveCircleCollisions(
  x: number,
  z: number,
  radius: number,
  openDoors: Record<string, boolean>,
): { x: number; z: number } {
  let rx = Math.max(-HOUSE_HALF_W + WALL_THICKNESS / 2 + radius, Math.min(HOUSE_HALF_W - WALL_THICKNESS / 2 - radius, x));
  let rz = Math.max(-HOUSE_HALF_D + WALL_THICKNESS / 2 + radius, Math.min(HOUSE_HALF_D - WALL_THICKNESS / 2 - radius, z));

  const boxes: AABB[] = [...STATIC_COLLIDERS];
  for (const d of DOORS) {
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
          // Inside the box: push out through nearest face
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

export function getRoomNameAt(x: number, z: number): string {
  for (const r of ROOMS) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return r.nameAr;
    }
  }
  return 'البيت المهجور';
}

export function getFloorTypeAt(x: number, z: number): RoomDef['floorType'] {
  for (const r of ROOMS) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return r.floorType;
    }
  }
  return 'wood';
}
