import type {
  AABB,
  DoorDef,
  DoorHeader,
  DrawerDef,
  FurnitureDef,
  RoomDef,
  SconceDef,
  WallSegment,
  WardrobeDef,
} from '../houseMap.ts';

export type MapId = 'house' | 'hospital' | 'school' | 'forest';

export interface MirrorDef {
  id: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  /** Yaw facing outward from the wall (0 = +Z, PI = -Z, PI/2 = +X, -PI/2 = -X) */
  rotY: number;
}

export interface BreakablePropDef {
  id: string;
  floor?: number;
  kind: 'vase' | 'bottle' | 'lamp' | 'mug' | 'flask' | 'lantern';
  material: 'glass' | 'ceramic';
  x: number;
  y: number;
  z: number;
  labelAr: string;
}

export interface NoteDef {
  id: string;
  x: number;
  y: number;
  z: number;
  titleAr: string;
  bodyAr: string;
  isClue?: boolean;
  drawerId?: string;
}

export interface KeySpawnDef {
  id: string;
  x: number;
  y: number;
  z: number;
  labelAr: string;
  drawerId?: string;
}

export interface GeneratorDef {
  id: string;
  x: number;
  z: number;
  labelAr: string;
}

export interface ToolPickupDef {
  id: string;
  x: number;
  y?: number;
  z: number;
  rotY?: number;
}

export interface FramePictureDef {
  id: string;
  imageUrl: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  rotY: number;
}

export interface MapAtmosphere {
  bgColor: number;
  fogColor: number;
  fogDensity: number;
  ambientColor: number;
  ambientIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  wallColor: number;
  floorColor: number;
  ceilingColor: number;
  outdoor?: boolean;
}

export interface MapDefinition {
  id: MapId;
  nameAr: string;
  shortDescAr: string;
  halfW: number;
  halfD: number;
  wallHeight: number;
  wallThickness: number;
  rooms: RoomDef[];
  walls: WallSegment[];
  doors: DoorDef[];
  doorHeaders: DoorHeader[];
  wardrobes: WardrobeDef[];
  drawers?: DrawerDef[];
  furniture: FurnitureDef[];
  sconces: SconceDef[];
  mirrors: MirrorDef[];
  props: BreakablePropDef[];
  notes: NoteDef[];
  keySpawns: KeySpawnDef[];
  generators: GeneratorDef[];
  toolPickups: ToolPickupDef[];
  pictures: FramePictureDef[];
  exitDoor: { x: number; z: number; width: number; height: number };
  spawnPoints: Array<{ x: number; z: number; yaw: number }>;
  atmosphere: MapAtmosphere;
  staticColliders: AABB[];
  corridorRoomIds: string[];
}
