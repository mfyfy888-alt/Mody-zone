import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { MapDefinition, MirrorDef } from '../shared/maps/types';
import {
  CEMETERY_HOUSE_BOUNDS,
  CEMETERY_HOUSE_PROPS,
  type ForestMissionState,
} from '../shared/forestMission';
import {
  CEMETERY_DEAD_TREES,
  CEMETERY_FENCE_Z,
  CEMETERY_GATE_ID,
  CEMETERY_GATE_WIDTH,
  CEMETERY_GRAVES,
} from '../shared/maps/forest';
import { DOOR_HEIGHT } from '../shared/houseMap';
import {
  buildAbandonedHouse,
  type BuiltHouse,
  type DoorRig,
  type SconceRig,
  type WardrobeRig,
} from './houseBuilder';
import type { HouseTextures } from './textures';

export interface ForestMissionVisuals {
  lanterns: Map<string, { group: THREE.Group; glassMat: THREE.MeshStandardMaterial; light: THREE.PointLight; flame: THREE.Mesh }>;
  graveNote: THREE.Mesh;
  graveMarkers: THREE.Mesh[];
  matches: THREE.Group;
  candle: { group: THREE.Group; flame: THREE.Mesh; light: THREE.PointLight };
  portraits: THREE.Group;
  safe: { group: THREE.Group; door: THREE.Mesh };
  cottageLamp: THREE.PointLight;
  rocker: THREE.Group;
  escapeGlowMat: THREE.MeshStandardMaterial;
  creatures: Map<string, { group: THREE.Group; kind: 'wolf' | 'bellman'; legs: THREE.Mesh[]; bell?: THREE.Group }>;
  syncMission: (mission: ForestMissionState, elapsed: number, exitUnlocked: boolean) => void;
}

export interface WorldExtras {
  group: THREE.Group;
  propMeshes: Map<string, THREE.Object3D>;
  keyMeshes: Map<string, THREE.Object3D>;
  genMeshes: Map<string, { group: THREE.Group; beacon: THREE.Mesh; mat: THREE.MeshStandardMaterial }>;
  pickupMeshes: Map<string, THREE.Object3D>;
  puzzleMeshes: Map<string, { group: THREE.Group; mat: THREE.MeshStandardMaterial }>;
  partMeshes: Map<string, { puzzleId: string; partId: string; mesh: THREE.Object3D }>;
  gatePartMeshes: Map<string, THREE.Object3D>;
  noteMeshes: Map<string, THREE.Object3D>;
  mirrors: Array<{ def: MirrorDef; frame: THREE.Group; refl?: THREE.Object3D }>;
  bananaGroup: THREE.Group;
  bananaMeshes: Map<string, THREE.Object3D>;
  forest: ForestMissionVisuals | null;
  addBananaMesh: (id: string, x: number, z: number) => void;
  removeBananaMesh: (id: string) => void;
  spawnShards: (x: number, y: number, z: number, material: 'glass' | 'ceramic') => void;
  updateShards: (dt: number) => void;
  dispose: () => void;
}

export interface BuiltWorld extends BuiltHouse {
  extras: WorldExtras;
}

interface ShardParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

export function buildWorldForMap(
  map: MapDefinition,
  textures: HouseTextures,
  isSoftwareGl: boolean,
  isMobile = false,
): BuiltWorld {
  const base: BuiltHouse =
    map.id === 'house'
      ? buildAbandonedHouse(textures, isSoftwareGl, isMobile)
      : buildThemedMap(map, textures, isSoftwareGl, isMobile);

  const extras = buildWorldExtras(map, isSoftwareGl, isMobile);
  base.group.add(extras.group);

  return {
    ...base,
    extras,
    dispose: () => {
      extras.dispose();
      base.dispose();
    },
  };
}

function buildThemedMap(
  map: MapDefinition,
  textures: HouseTextures,
  isSoftwareGl: boolean,
  isMobile: boolean,
): BuiltHouse {
  const lowPerf = isSoftwareGl || isMobile;
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const ownTextures: THREE.Texture[] = [];

  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: map.atmosphere.wallColor,
      map: map.atmosphere.outdoor ? textures.woodFloor : textures.plasterWall,
      roughness: 0.9,
      metalness: 0.04,
    }),
  );

  let floorMat: THREE.MeshStandardMaterial;
  if (map.id === 'forest') {
    const texLoader = new THREE.TextureLoader();
    const repeatX = Math.max(1, Math.round((map.halfW * 2) / 3));
    const repeatY = Math.max(1, Math.round((map.halfD * 2) / 3));

    const groundColor = texLoader.load('/textures/ground_color.jpg');
    groundColor.colorSpace = THREE.SRGBColorSpace;
    groundColor.wrapS = THREE.RepeatWrapping;
    groundColor.wrapT = THREE.RepeatWrapping;
    groundColor.repeat.set(repeatX, repeatY);

    const groundNormal = texLoader.load('/textures/ground_normal.jpg');
    groundNormal.colorSpace = THREE.NoColorSpace;
    groundNormal.wrapS = THREE.RepeatWrapping;
    groundNormal.wrapT = THREE.RepeatWrapping;
    groundNormal.repeat.set(repeatX, repeatY);

    ownTextures.push(groundColor, groundNormal);

    floorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: groundColor,
        normalMap: groundNormal,
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughness: 0.92,
        metalness: 0.04,
      }),
    );
  } else {
    floorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: map.atmosphere.floorColor,
        map: map.id === 'hospital' ? textures.tileFloor : textures.woodFloor,
        roughness: map.id === 'hospital' ? 0.55 : 0.88,
        metalness: 0.06,
      }),
    );
  }

  const ceilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: map.atmosphere.ceilingColor,
      roughness: 0.95,
    }),
  );
  const woodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.78 }));
  const metalMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.45, metalness: 0.6 }));

  // Floor
  const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(map.halfW * 2, map.halfD * 2)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = !lowPerf;
  group.add(floor);

  // Ceiling (skip solid ceiling for outdoor forest, add dark canopy feel)
  if (!map.atmosphere.outdoor) {
    const ceil = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(map.halfW * 2, map.halfD * 2)), ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = map.wallHeight;
    group.add(ceil);
  }

  // Walls
  for (const w of map.walls) {
    if (map.id === 'forest' && w.id.startsWith('fo-cem-')) continue;
    const dx = w.x2 - w.x1;
    const dz = w.z2 - w.z1;
    const len = Math.max(0.2, Math.hypot(dx, dz));
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, w.height, w.thickness)), wallMat);
    mesh.position.set((w.x1 + w.x2) / 2, w.height / 2, (w.z1 + w.z2) / 2);
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.castShadow = !lowPerf;
    mesh.receiveShadow = !lowPerf;
    group.add(mesh);
  }

  // Door headers
  for (const h of map.doorHeaders) {
    const dx = h.x2 - h.x1;
    const dz = h.z2 - h.z1;
    const len = Math.max(0.2, Math.hypot(dx, dz));
    const hh = Math.max(0.2, h.topY - h.bottomY);
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, hh, h.thickness)), wallMat);
    mesh.position.set((h.x1 + h.x2) / 2, h.bottomY + hh / 2, (h.z1 + h.z2) / 2);
    mesh.rotation.y = -Math.atan2(dz, dx);
    group.add(mesh);
  }

  // Exit door marker (back gate behind ranger cabin on forest map)
  const exitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: map.id === 'forest' ? 0x2b2520 : 0x2c422c,
      emissive: 0x163816,
      emissiveIntensity: map.id === 'forest' ? 0.15 : 0.7,
      roughness: 0.7,
      metalness: map.id === 'forest' ? 0.65 : 0.1,
    }),
  );
  const exitMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(map.exitDoor.width, map.exitDoor.height, 0.2)),
    exitMat,
  );
  exitMesh.position.set(map.exitDoor.x, map.exitDoor.height / 2, map.exitDoor.z + (map.id === 'forest' ? 0.28 : -0.14));
  group.add(exitMesh);

  // Small cemetery house roof, plank floor, window glass & mullions
  if (map.id === 'forest') {
    const b = CEMETERY_HOUSE_BOUNDS;
    const hw = b.maxX - b.minX;
    const hd = b.maxZ - b.minZ;
    const hcx = (b.minX + b.maxX) / 2;
    const hcz = (b.minZ + b.maxZ) / 2;

    const chFloorMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x5c4632, map: textures.woodFloor, roughness: 0.88 }),
    );
    const chFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(hw - 0.1, 0.04, hd - 0.1)), chFloorMat);
    chFloor.position.set(hcx, 0.02, hcz);
    group.add(chFloor);

    const chRoofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x261d17, roughness: 0.94 }));
    const chRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(hw + 0.55, 0.24, hd + 0.55)), chRoofMat);
    chRoof.position.set(hcx, b.height + 0.1, hcz);
    group.add(chRoof);

    // Pitched ridge beam for silhouette clarity
    const chRidge = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, hd * 0.62, hw + 0.6, 3)), chRoofMat);
    chRidge.rotation.z = Math.PI / 2;
    chRidge.rotation.x = Math.PI / 6;
    chRidge.scale.set(1, 0.42, 1);
    chRidge.position.set(hcx, b.height + 0.55, hcz);
    group.add(chRidge);

    // South glass window pane & wooden cross-mullions (clear enough to read the 4-digit code from outside)
    const winW = b.windowMaxX - b.windowMinX;
    const winH = b.windowTopY - b.windowSillY;
    const winCx = (b.windowMinX + b.windowMaxX) / 2;
    const winCy = (b.windowSillY + b.windowTopY) / 2;
    const glassMat = trackMat(
      new THREE.MeshBasicMaterial({ color: 0x99b3c6, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    );
    const pane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(winW, winH)), glassMat);
    pane.position.set(winCx, winCy, b.windowZ);
    group.add(pane);

    const sillTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(winW + 0.22, 0.09, 0.48)), woodMat);
    sillTrim.position.set(winCx, b.windowSillY, b.windowZ);
    const topTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(winW + 0.22, 0.09, 0.48)), woodMat);
    topTrim.position.set(winCx, b.windowTopY, b.windowZ);
    const vBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, winH, 0.09)), woodMat);
    vBar.position.set(winCx, winCy, b.windowZ);
    group.add(sillTrim, topTrim, vBar);
  }

  // Doors
  const doors = new Map<string, DoorRig>();
  for (const d of map.doors) {
    if (map.id === 'forest' && d.id === CEMETERY_GATE_ID) {
      const ironMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3b2c26, roughness: 0.82, metalness: 0.56 }),
      );
      const wingW = d.width / 2;
      const barGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.036, 2.55, 6));
      const tipGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.2, 5));
      const railGeo = trackGeo(new THREE.BoxGeometry(wingW, 0.075, 0.075));
      const lockMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x6b5632, roughness: 0.55, metalness: 0.65 }),
      );

      const buildWing = (side: -1 | 1): THREE.Group => {
        const pivot = new THREE.Group();
        pivot.position.set(d.x + side * wingW, 0, d.z);
        const dir = -side;
        for (let i = 0; i < 6; i++) {
          const bx = dir * (0.14 + i * ((wingW - 0.22) / 5));
          const extraH = (i / 5) * 0.35; // arched top rising toward center
          const bar = new THREE.Mesh(barGeo, ironMat);
          bar.position.set(bx, 1.28 + extraH * 0.5, 0);
          bar.scale.y = (2.55 + extraH) / 2.55;
          const tip = new THREE.Mesh(tipGeo, ironMat);
          tip.position.set(bx, 2.65 + extraH, 0);
          pivot.add(bar, tip);
        }
        for (const ry of [0.35, 1.35, 2.38]) {
          const rail = new THREE.Mesh(railGeo, ironMat);
          rail.position.set(dir * (wingW / 2), ry, 0);
          pivot.add(rail);
        }
        // Subtle brass lock plate at center meeting edge
        const lock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.22, 0.14)), lockMat);
        lock.position.set(dir * (wingW - 0.08), 1.35, 0);
        pivot.add(lock);
        return pivot;
      };

      const leftPivot = buildWing(-1);
      const rightPivot = buildWing(1);
      group.add(leftPivot, rightPivot);
      doors.set(d.id, {
        def: d,
        pivot: leftPivot,
        secondPivot: rightPivot,
        targetAngle: 0,
        currentAngle: 0,
      });
      continue;
    }

    const pivot = new THREE.Group();
    const half = d.width / 2;
    const hx = d.axis === 'x' ? d.x + d.hingeSide * half : d.x;
    const hz = d.axis === 'z' ? d.z + d.hingeSide * half : d.z;
    pivot.position.set(hx, 0, hz);

    const leaf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(d.width, DOOR_HEIGHT, 0.1)), woodMat);
    leaf.position.set(-d.hingeSide * half, DOOR_HEIGHT / 2, 0);
    if (d.axis === 'z') {
      pivot.rotation.y = Math.PI / 2;
    }
    pivot.add(leaf);
    group.add(pivot);
    doors.set(d.id, { def: d, pivot, targetAngle: pivot.rotation.y, currentAngle: pivot.rotation.y });
  }

  // Wardrobes / hiding spots
  const wardrobes = new Map<string, WardrobeRig>();
  for (const w of map.wardrobes) {
    const wg = new THREE.Group();
    wg.position.set(w.x, 0, w.z);
    wg.rotation.y = w.facingYaw;

    const bodyMat = map.id === 'forest'
      ? trackMat(new THREE.MeshStandardMaterial({ color: 0x3f4f3c, roughness: 0.92 }))
      : map.id === 'hospital'
        ? trackMat(new THREE.MeshStandardMaterial({ color: 0x5c6e72, roughness: 0.55, metalness: 0.35 }))
        : woodMat;

    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.width, 2.3, w.depth)), bodyMat);
    body.position.set(0, 1.15, 0);
    wg.add(body);

    const doorGeo = trackGeo(new THREE.BoxGeometry(w.width * 0.46, 2.1, 0.08));
    const leftDoor = new THREE.Mesh(doorGeo, bodyMat);
    leftDoor.position.set(-w.width * 0.25, 1.1, -w.depth / 2 - 0.02);
    const rightDoor = new THREE.Mesh(doorGeo, bodyMat);
    rightDoor.position.set(w.width * 0.25, 1.1, -w.depth / 2 - 0.02);
    wg.add(leftDoor, rightDoor);
    group.add(wg);

    wardrobes.set(w.id, {
      def: w,
      group: wg,
      leftDoor,
      rightDoor,
      occupied: false,
      doorAngle: 0,
      swingTimer: 0,
    });
  }

  // Furniture / forest trees & logs
  const forestTreeCoords: Array<{ x: number; z: number; baseH: number; baseR: number }> = [];
  for (const f of map.furniture) {
    if (map.id === 'forest' && f.id.startsWith('ff-tree')) {
      forestTreeCoords.push({ x: f.x, z: f.z, baseH: 6.4, baseR: 1.05 });
      continue;
    }
    if (map.id === 'forest' && f.id === 'ff-fire') {
      const ring = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.75, 0.85, 0.28, 10)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x4b4844, roughness: 0.95 })),
      );
      ring.position.set(f.x, 0.14, f.z);
      group.add(ring);
      const embers = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(0.42, 0.65, 7)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xff6b22, emissive: 0xff5a11, emissiveIntensity: 1.8 })),
      );
      embers.position.set(f.x, 0.45, f.z);
      group.add(embers);
      continue;
    }
    if (map.id === 'forest' && f.id === 'fch-rocker') {
      continue;
    }
    if (map.id === 'forest' && f.id === 'fch-bed') {
      const bg = new THREE.Group();
      bg.position.set(f.x, 0, f.z);
      const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(f.w, 0.28, f.d)), woodMat);
      frame.position.y = 0.24;
      const mattress = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(f.w - 0.12, 0.18, f.d - 0.1)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x4b3d3a, roughness: 0.92 })),
      );
      mattress.position.y = 0.45;
      const pillow = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.42, 0.12, f.d - 0.34)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x8f8574, roughness: 0.9 })),
      );
      pillow.position.set(f.w * 0.34, 0.58, 0);
      const head = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.95, f.d)), woodMat);
      head.position.set(f.w * 0.5 - 0.05, 0.48, 0);
      bg.add(frame, mattress, pillow, head);
      group.add(bg);
      continue;
    }
    const fm = f.kind === 'bed'
      ? trackMat(new THREE.MeshStandardMaterial({ color: map.id === 'hospital' ? 0x99aeb0 : 0x5c3e3a, roughness: 0.85 }))
      : f.kind === 'rack'
        ? metalMat
        : woodMat;
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(f.w, f.h, f.d)), fm);
    mesh.position.set(f.x, f.h / 2, f.z);
    mesh.rotation.y = f.rotationY;
    group.add(mesh);
  }

  // Realistic instanced forest trees (bark map/normalMap, varied slender trunks, dry branches, dense leaf clusters)
  if (map.id === 'forest') {
    // Low raking side moonlight so stone brick normal maps and graves show crisp relief
    const moonLight = new THREE.DirectionalLight(0xeef3fb, 1.75);
    moonLight.position.set(-26, 12, 10);
    moonLight.castShadow = false;
    group.add(moonLight);

    const extraTrees: Array<[number, number]> = [
      [-18, -16], [-12, -18], [0, -17], [9, -17], [17, -15],
      [-18, 0], [18, 2], [-18, 15], [18, 15], [-8, 17], [8, 17],
    ];
    for (const [tx, tz] of extraTrees) {
      forestTreeCoords.push({ x: tx, z: tz, baseH: 6.2, baseR: 0.95 });
    }

    const barkLoader = new THREE.TextureLoader();
    const barkColor = barkLoader.load('/textures/bark_color.jpg');
    barkColor.colorSpace = THREE.SRGBColorSpace;
    barkColor.wrapS = THREE.RepeatWrapping;
    barkColor.wrapT = THREE.RepeatWrapping;
    barkColor.repeat.set(1, 3);

    const barkNormal = barkLoader.load('/textures/bark_normal.jpg');
    barkNormal.colorSpace = THREE.NoColorSpace;
    barkNormal.wrapS = THREE.RepeatWrapping;
    barkNormal.wrapT = THREE.RepeatWrapping;
    barkNormal.repeat.set(1, 3);

    const leafTex = createLeafClusterTexture();
    ownTextures.push(barkColor, barkNormal, leafTex);

    const barkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd0c4b4,
        map: barkColor,
        normalMap: barkNormal,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughness: 0.94,
        metalness: 0.02,
      }),
    );

    const leafMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: leafTex,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.88,
        metalness: 0.02,
      }),
    );

    // Deterministic seeded PRNG so trees match identically for every player
    let seed = 42137;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.23, 1, 7));
    trunkGeo.translate(0, 0.5, 0);

    const branchGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.055, 1, 5));
    branchGeo.translate(0, 0.5, 0);

    const leafGeo = trackGeo(new THREE.PlaneGeometry(1, 1));

    const trunkMatrices: THREE.Matrix4[] = [];
    const branchMatrices: THREE.Matrix4[] = [];
    const leafMatrices: THREE.Matrix4[] = [];
    const leafColors: THREE.Color[] = [];
    const palette = [
      new THREE.Color(0x223823),
      new THREE.Color(0x2a4026),
      new THREE.Color(0x1d2e1e),
      new THREE.Color(0x324228),
      new THREE.Color(0x263524),
    ];

    const dummy = new THREE.Object3D();
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpEuler = new THREE.Euler();
    const tmpScale = new THREE.Vector3();
    const upVec = new THREE.Vector3(0, 1, 0);
    const branchDir = new THREE.Vector3();

    for (const tc of forestTreeCoords) {
      const h = tc.baseH + (rand() - 0.35) * 2.6;
      const rScale = tc.baseR * (0.76 + rand() * 0.44);
      const leanX = (rand() - 0.5) * 0.08;
      const leanZ = (rand() - 0.5) * 0.08;
      const rotY = rand() * Math.PI * 2;

      dummy.position.set(tc.x, 0, tc.z);
      dummy.rotation.set(leanX, rotY, leanZ);
      dummy.scale.set(rScale, h, rScale);
      dummy.updateMatrix();
      trunkMatrices.push(dummy.matrix.clone());

      // Dry gnarled branches sprouting along upper trunk (and occasional low dead snags)
      const branchCount = 4 + Math.floor(rand() * 3);
      for (let b = 0; b < branchCount; b++) {
        const isLowSnag = b === 0 && rand() < 0.7;
        const frac = isLowSnag ? 0.34 + rand() * 0.16 : 0.54 + (b / branchCount) * 0.36;
        const by = h * frac;
        const az = rotY + b * (Math.PI * 2 / branchCount) + (rand() - 0.5) * 0.7;
        const tilt = isLowSnag ? 0.95 + rand() * 0.35 : 0.58 + rand() * 0.52;
        const bLen = isLowSnag ? 0.9 + rand() * 0.65 : 1.3 + rand() * 1.15;
        const bThick = (isLowSnag ? 0.7 : 0.85 + rand() * 0.4) * rScale;

        branchDir.set(Math.cos(az) * Math.sin(tilt), Math.cos(tilt), Math.sin(az) * Math.sin(tilt)).normalize();
        const originX = tc.x + leanZ * by * 0.35;
        const originZ = tc.z - leanX * by * 0.35;

        tmpPos.set(originX, by, originZ);
        tmpQuat.setFromUnitVectors(upVec, branchDir);
        tmpScale.set(bThick, bLen, bThick);
        const m = new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale);
        branchMatrices.push(m);

        // Place dense leaf clusters near upper branch tips (skip bare dead snags)
        if (!isLowSnag) {
          const tip = tmpPos.clone().addScaledVector(branchDir, bLen * 0.85);
          const clusterSize = 1.9 + rand() * 1.15;
          const col = palette[Math.floor(rand() * palette.length)];
          // 3 crossed angled cards per cluster for volumetric silhouette from every angle
          const cardAngles: Array<[number, number, number]> = [
            [0.32, az, 0.08],
            [0.24, az + Math.PI / 3, -0.14],
            [-0.45, az + (2 * Math.PI) / 3, 0.12],
          ];
          for (const [rx, ry, rz] of cardAngles) {
            tmpEuler.set(rx + (rand() - 0.5) * 0.25, ry + (rand() - 0.5) * 0.3, rz);
            tmpQuat.setFromEuler(tmpEuler);
            tmpScale.set(clusterSize, clusterSize * (0.82 + rand() * 0.24), 1);
            leafMatrices.push(new THREE.Matrix4().compose(tip, tmpQuat, tmpScale));
            leafColors.push(col);
          }
        }
      }

      // Crown canopy clusters at the top of each tree
      const crownBase = new THREE.Vector3(
        tc.x + leanZ * h * 0.3,
        h * 0.9,
        tc.z - leanX * h * 0.3,
      );
      const crownClusters = lowPerf ? 3 : 4;
      for (let c = 0; c < crownClusters; c++) {
        const ca = rotY + c * (Math.PI * 2 / crownClusters) + (rand() - 0.5) * 0.4;
        const cr = c === 0 ? 0.15 : 0.75 + rand() * 0.55;
        const cy = crownBase.y + (c === 0 ? 0.85 : rand() * 0.75);
        const cx = crownBase.x + Math.cos(ca) * cr;
        const cz = crownBase.z + Math.sin(ca) * cr;
        const size = (c === 0 ? 2.8 : 2.3) + rand() * 0.9;
        const col = palette[Math.floor(rand() * palette.length)];
        const cards: Array<[number, number, number]> = [
          [0.25, ca, 0.05],
          [-0.22, ca + Math.PI / 2, -0.08],
          [Math.PI / 2 - 0.35, ca + 0.6, 0.1],
        ];
        for (const [rx, ry, rz] of cards) {
          tmpPos.set(cx, cy, cz);
          tmpEuler.set(rx + (rand() - 0.5) * 0.2, ry, rz);
          tmpQuat.setFromEuler(tmpEuler);
          tmpScale.set(size, size * (0.84 + rand() * 0.2), 1);
          leafMatrices.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));
          leafColors.push(col);
        }
      }
    }

    const trunksMesh = new THREE.InstancedMesh(trunkGeo, barkMat, trunkMatrices.length);
    for (let i = 0; i < trunkMatrices.length; i++) trunksMesh.setMatrixAt(i, trunkMatrices[i]);
    trunksMesh.instanceMatrix.needsUpdate = true;
    trunksMesh.castShadow = false;
    trunksMesh.receiveShadow = false;
    group.add(trunksMesh);

    const branchesMesh = new THREE.InstancedMesh(branchGeo, barkMat, branchMatrices.length);
    for (let i = 0; i < branchMatrices.length; i++) branchesMesh.setMatrixAt(i, branchMatrices[i]);
    branchesMesh.instanceMatrix.needsUpdate = true;
    branchesMesh.castShadow = false;
    branchesMesh.receiveShadow = false;
    group.add(branchesMesh);

    const foliageMesh = new THREE.InstancedMesh(leafGeo, leafMat, leafMatrices.length);
    for (let i = 0; i < leafMatrices.length; i++) {
      foliageMesh.setMatrixAt(i, leafMatrices[i]);
      foliageMesh.setColorAt(i, leafColors[i]);
    }
    foliageMesh.instanceMatrix.needsUpdate = true;
    if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;
    foliageMesh.castShadow = false;
    foliageMesh.receiveShadow = false;
    group.add(foliageMesh);

    // Cemetery: spiked iron fence, stone arch gate, 20 instanced graves, 2 dead trees, 2 iron lantern posts
    buildForestCemetery(group, barkMat, ownTextures, lowPerf, trackGeo, trackMat);
  }

  // Sconces / lights
  const sconces: SconceRig[] = [];
  for (let i = 0; i < map.sconces.length; i++) {
    const s = map.sconces[i];
    const bulbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: s.color,
        emissive: s.color,
        emissiveIntensity: 1.4,
        roughness: 0.3,
      }),
    );
    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.1, 10, 10)), bulbMat);
    bulb.position.set(s.x, s.y, s.z);
    group.add(bulb);

    const light = new THREE.PointLight(s.color, s.intensity, s.distance, 1.5);
    light.position.set(s.x + s.nx * 0.25, s.y, s.z + s.nz * 0.25);
    group.add(light);
    sconces.push({
      light,
      bulbMat,
      baseIntensity: s.intensity,
      flickerSpeed: s.flickerSpeed,
      phase: i * 1.9,
    });
  }

  // Dust / fireflies points
  const count = lowPerf ? 90 : 180;
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * map.halfW * 1.8;
    pos[i * 3 + 1] = 0.5 + Math.random() * (map.wallHeight - 0.8);
    pos[i * 3 + 2] = (Math.random() - 0.5) * map.halfD * 1.8;
  }
  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dustMat = trackMat(
    new THREE.PointsMaterial({
      color: map.id === 'forest' ? 0xd9f99d : 0xd6d3d1,
      size: map.id === 'forest' ? 0.08 : 0.04,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  return {
    group,
    doors,
    wardrobes,
    sconces,
    dustPoints,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      ownTextures.forEach((t) => t.dispose());
    },
  };
}

function buildWorldExtras(
  map: MapDefinition,
  isSoftwareGl: boolean,
  isMobile: boolean,
): WorldExtras {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const shards: ShardParticle[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Picture frames (`public/images/friend.jpg`)
  const loader = new THREE.TextureLoader();
  const frameWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.65, metalness: 0.1 }));
  for (const pic of map.pictures) {
    const fg = new THREE.Group();
    fg.position.set(pic.x, pic.y, pic.z);
    fg.rotation.y = pic.rotY;
    const frame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(pic.width + 0.16, pic.height + 0.16, 0.07)),
      frameWoodMat,
    );
    fg.add(frame);
    const tex = loader.load(pic.imageUrl);
    tex.colorSpace = THREE.SRGBColorSpace;
    textures.push(tex);
    const artMat = trackMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72 }));
    const art = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(pic.width, pic.height)), artMat);
    art.position.z = 0.04;
    fg.add(art);
    group.add(fg);
  }

  // 2. Real reflective mirrors (Reflector on capable GPUs, metallic fallback on software WebGL)
  const mirrors: Array<{ def: MirrorDef; frame: THREE.Group; refl?: THREE.Object3D }> = [];
  for (const mdef of map.mirrors) {
    const frame = new THREE.Group();
    frame.position.set(mdef.x, mdef.y, mdef.z);
    frame.rotation.y = mdef.rotY;

    const border = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(mdef.width + 0.14, mdef.height + 0.14, 0.06)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x4a3b2a, roughness: 0.55, metalness: 0.45 })),
    );
    border.position.z = -0.025;
    frame.add(border);

    const mirrorGeo = trackGeo(new THREE.PlaneGeometry(mdef.width, mdef.height));
    let reflObj: THREE.Object3D | undefined;
    if (!isSoftwareGl) {
      try {
        const refl = new Reflector(mirrorGeo, {
          clipBias: 0.003,
          textureWidth: isMobile ? 256 : 512,
          textureHeight: isMobile ? 256 : 512,
          color: 0x99a6ad,
        });
        refl.position.z = 0.015;
        frame.add(refl);
        reflObj = refl;
      } catch {
        const fallback = new THREE.Mesh(
          mirrorGeo,
          trackMat(new THREE.MeshStandardMaterial({ color: 0x9aa4ad, roughness: 0.08, metalness: 0.95 })),
        );
        fallback.position.z = 0.015;
        frame.add(fallback);
      }
    } else {
      const fallback = new THREE.Mesh(
        mirrorGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: 0x9aa4ad, roughness: 0.08, metalness: 0.95 })),
      );
      fallback.position.z = 0.015;
      frame.add(fallback);
    }

    group.add(frame);
    mirrors.push({ def: mdef, frame, refl: reflObj });
  }

  // 3. Breakable props (vases, bottles, lamps, mugs, flasks)
  const propMeshes = new Map<string, THREE.Object3D>();
  for (const pr of map.props) {
    const pg = new THREE.Group();
    pg.position.set(pr.x, pr.y, pr.z);
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: pr.material === 'glass' ? 0x7dd3fc : 0xc2956e,
        transparent: pr.material === 'glass',
        opacity: pr.material === 'glass' ? 0.68 : 1,
        roughness: pr.material === 'glass' ? 0.14 : 0.65,
        metalness: pr.material === 'glass' ? 0.15 : 0.05,
      }),
    );
    const mesh =
      pr.kind === 'bottle' || pr.kind === 'flask'
        ? new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.07, 0.1, 0.34, 10)), mat)
        : pr.kind === 'lamp' || pr.kind === 'lantern'
          ? new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.32, 10)), mat)
          : new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.09, 0.3, 10)), mat);
    mesh.position.y = 0.17;
    pg.add(mesh);
    group.add(pg);
    propMeshes.set(pr.id, pg);
  }

  // 4. Scattered story notes (slightly glowing cream paper)
  const noteMeshes = new Map<string, THREE.Object3D>();
  const noteGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.02, 0.36));
  const noteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf5e8c8,
      emissive: 0xd9b36c,
      emissiveIntensity: 0.32,
      roughness: 0.85,
    }),
  );
  for (const n of map.notes) {
    const nm = new THREE.Mesh(noteGeo, noteMat);
    nm.position.set(n.x, n.y + 0.01, n.z);
    nm.rotation.y = (n.x * 0.7 + n.z) % Math.PI;
    if (n.drawerId) {
      nm.visible = false;
    }
    group.add(nm);
    noteMeshes.set(n.id, nm);
  }

  // 5. Collectible Keys (resting flat on tables, shelves, or drawer bottoms)
  const keyMeshes = new Map<string, THREE.Object3D>();
  const keyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.75,
      metalness: 0.85,
      roughness: 0.25,
    }),
  );
  for (const k of map.keySpawns) {
    const kg = new THREE.Group();
    kg.position.set(k.x, k.y + 0.022, k.z);
    kg.rotation.y = (k.x * 0.9 + k.z * 0.6) % (Math.PI * 2);
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.085, 0.022, 8, 16)), keyMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(-0.08, 0, 0);
    const shaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.026, 0.036)), keyMat);
    shaft.position.set(0.07, 0, 0);
    const tooth1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.026, 0.065)), keyMat);
    tooth1.position.set(0.145, 0, 0.032);
    const tooth2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.026, 0.048)), keyMat);
    tooth2.position.set(0.105, 0, 0.025);
    kg.add(ring, shaft, tooth1, tooth2);
    kg.visible = false;
    group.add(kg);
    keyMeshes.set(k.id, kg);
  }

  // 6. Generators
  const genMeshes = new Map<string, { group: THREE.Group; beacon: THREE.Mesh; mat: THREE.MeshStandardMaterial }>();
  const genBodyGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.95, 0.75));
  const genBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3f434a, metalness: 0.65, roughness: 0.45 }));
  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.14, 10, 10));
  for (const g of map.generators) {
    const gg = new THREE.Group();
    gg.position.set(g.x, 0, g.z);
    const body = new THREE.Mesh(genBodyGeo, genBodyMat);
    body.position.y = 0.48;
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 1.4,
      }),
    );
    const beacon = new THREE.Mesh(beaconGeo, mat);
    beacon.position.y = 1.15;
    gg.add(body, beacon);
    gg.visible = false;
    group.add(gg);
    genMeshes.set(g.id, { group: gg, beacon, mat });
  }

  // 7. Defense tool recharge pickups (grounded metal supply boxes instead of glowing crystals)
  const pickupMeshes = new Map<string, THREE.Object3D>();
  const crateBodyGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.24, 0.3));
  const crateLidGeo = trackGeo(new THREE.BoxGeometry(0.49, 0.05, 0.33));
  const crateStrapGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.25, 0.315));
  const crateLatchGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.07, 0.025));
  const crateHandleGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.035, 0.04));
  const crateBatteryGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.13, 8));

  const crateBodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4238, // matte olive-steel
      roughness: 0.78,
      metalness: 0.38,
    }),
  );
  const crateLidMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2f342d,
      roughness: 0.72,
      metalness: 0.48,
    }),
  );
  const crateStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9a7b3f, // subtle muted ochre tape band for flashlight readability
      roughness: 0.88,
      metalness: 0.05,
    }),
  );
  const crateBrassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f7440,
      roughness: 0.48,
      metalness: 0.72,
    }),
  );
  const crateBatteryMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2b2d30,
      roughness: 0.52,
      metalness: 0.58,
    }),
  );

  for (const tp of map.toolPickups) {
    const crate = new THREE.Group();
    crate.position.set(tp.x, tp.y ?? 0, tp.z);
    // Align neatly with furniture when rotY is provided; keep legacy angled feel elsewhere
    crate.rotation.y =
      tp.rotY !== undefined ? tp.rotY : ((tp.x * 1.7 + tp.z * 0.9) % 1) * Math.PI * 0.5;

    const body = new THREE.Mesh(crateBodyGeo, crateBodyMat);
    body.position.y = 0.12;
    const lid = new THREE.Mesh(crateLidGeo, crateLidMat);
    lid.position.y = 0.255;

    const strapL = new THREE.Mesh(crateStrapGeo, crateStripeMat);
    strapL.position.set(-0.14, 0.13, 0);
    const strapR = new THREE.Mesh(crateStrapGeo, crateStripeMat);
    strapR.position.set(0.14, 0.13, 0);

    const latchL = new THREE.Mesh(crateLatchGeo, crateBrassMat);
    latchL.position.set(-0.12, 0.21, 0.162);
    const latchR = new THREE.Mesh(crateLatchGeo, crateBrassMat);
    latchR.position.set(0.12, 0.21, 0.162);

    const handle = new THREE.Mesh(crateHandleGeo, crateLidMat);
    handle.position.set(0, 0.295, 0);

    const bat = new THREE.Mesh(crateBatteryGeo, crateBatteryMat);
    bat.position.set(0.28, 0.065, 0.06);
    const batCap = new THREE.Mesh(crateLatchGeo, crateBrassMat);
    batCap.position.set(0.28, 0.14, 0.06);

    crate.add(body, lid, strapL, strapR, latchL, latchR, handle, bat, batCap);
    group.add(crate);
    pickupMeshes.set(tp.id, crate);
  }

  // 8. Puzzle stations & secondary parts (populated dynamically from snapshot)
  const puzzleMeshes = new Map<string, { group: THREE.Group; mat: THREE.MeshStandardMaterial }>();
  const partMeshes = new Map<string, { puzzleId: string; partId: string; mesh: THREE.Object3D }>();
  const gatePartMeshes = new Map<string, THREE.Object3D>();

  // 9. Banana peels group
  const bananaGroup = new THREE.Group();
  const bananaMeshes = new Map<string, THREE.Object3D>();
  const bananaMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xa16207, emissiveIntensity: 0.25, roughness: 0.6 }));
  const bananaGeo = trackGeo(new THREE.TorusGeometry(0.16, 0.055, 6, 12, Math.PI * 1.4));
  group.add(bananaGroup);

  const addBananaMesh = (id: string, x: number, z: number) => {
    if (bananaMeshes.has(id)) return;
    const m = new THREE.Mesh(bananaGeo, bananaMat);
    m.rotation.x = Math.PI / 2;
    m.position.set(x, 0.06, z);
    bananaGroup.add(m);
    bananaMeshes.set(id, m);
  };

  const removeBananaMesh = (id: string) => {
    const m = bananaMeshes.get(id);
    if (!m) return;
    bananaGroup.remove(m);
    bananaMeshes.delete(id);
  };

  const shardGeo = trackGeo(new THREE.TetrahedronGeometry(0.06));
  const glassShardMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.8, roughness: 0.15 }),
  );
  const ceramicShardMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc2956e, roughness: 0.8 }));

  const spawnShards = (x: number, y: number, z: number, material: 'glass' | 'ceramic') => {
    const mat = material === 'glass' ? glassShardMat : ceramicShardMat;
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(shardGeo, mat);
      m.position.set(x, y + 0.12, z);
      group.add(m);
      shards.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 3.2,
        vy: 1.5 + Math.random() * 2.2,
        vz: (Math.random() - 0.5) * 3.2,
        life: 1.8,
      });
    }
  };

  const updateShards = (dt: number) => {
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      s.life -= dt;
      if (s.life <= 0) {
        group.remove(s.mesh);
        shards.splice(i, 1);
        continue;
      }
      s.vy -= 9.5 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y = Math.max(0.03, s.mesh.position.y + s.vy * dt);
      s.mesh.position.z += s.vz * dt;
      if (s.mesh.position.y <= 0.03) {
        s.vy *= -0.25;
        s.vx *= 0.6;
        s.vz *= 0.6;
      }
      s.mesh.rotation.x += dt * 4;
      s.mesh.rotation.y += dt * 3;
    }
  };

  // 10. Extended forest mission visuals (lanterns, grave note, matches, candle, portraits, safe, window code placard, rocking chair, wolves, bell-man)
  let forestVisuals: ForestMissionVisuals | null = null;
  if (map.id === 'forest') {
    const lanterns = new Map<string, { group: THREE.Group; glassMat: THREE.MeshStandardMaterial; light: THREE.PointLight; flame: THREE.Mesh }>();
    const ironMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x26211e, roughness: 0.65, metalness: 0.7 }));
    const postGeo = trackGeo(new THREE.CylinderGeometry(0.038, 0.055, 1.35, 6));
    const capGeo = trackGeo(new THREE.ConeGeometry(0.18, 0.14, 5));
    const glassGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.24, 0.18));
    const flameGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.14, 6));
    const flameMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffc857 }));

    const ensureLanternMesh = (id: string, x: number, z: number) => {
      const existing = lanterns.get(id);
      if (existing) {
        existing.group.position.set(x, 0, z);
        return existing;
      }
      const lg = new THREE.Group();
      lg.position.set(x, 0, z);
      const post = new THREE.Mesh(postGeo, ironMat);
      post.position.y = 0.68;
      const gMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x55595e, emissive: 0x3b2a10, emissiveIntensity: 0.1, roughness: 0.35 }));
      const glass = new THREE.Mesh(glassGeo, gMat);
      glass.position.y = 1.48;
      const cap = new THREE.Mesh(capGeo, ironMat);
      cap.position.y = 1.66;
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.y = 1.47;
      flame.visible = false;
      const light = new THREE.PointLight(0xffa94d, 0, 9.5, 1.6);
      light.position.y = 1.52;
      lg.add(post, glass, cap, flame, light);
      group.add(lg);
      const entry = { group: lg, glassMat: gMat, light, flame };
      lanterns.set(id, entry);
      return entry;
    };

    // Grave note parchment at cemetery entrance
    const graveNote = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.38, 0.04, 0.48)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xf6e7c1, emissive: 0xeab308, emissiveIntensity: 0.45, roughness: 0.8 })),
    );
    graveNote.position.set(0, 0.08, 10.6);
    graveNote.rotation.y = 0.25;
    group.add(graveNote);

    // 20 subtle markers beside existing graves (highlight target grave subtly once note is read)
    const graveMarkers: THREE.Mesh[] = [];
    const gmGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.06, 0.18));
    for (const gv of CEMETERY_GRAVES) {
      const mMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6c6558, emissive: 0x000000, emissiveIntensity: 0, roughness: 0.9 }));
      const m = new THREE.Mesh(gmGeo, mMat);
      m.position.set(gv.x, 0.05, gv.z + 0.44);
      m.rotation.y = gv.rotY;
      group.add(m);
      graveMarkers.push(m);
    }

    // Matchbox pickup inside cemetery house
    const matches = new THREE.Group();
    const matchBoxBody = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.08, 0.16)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0x92400e, emissiveIntensity: 0.45, roughness: 0.7 })),
    );
    matches.add(matchBoxBody);
    group.add(matches);

    // Candle on the interior table
    const candleGroup = new THREE.Group();
    candleGroup.position.set(CEMETERY_HOUSE_PROPS.candle.x, CEMETERY_HOUSE_PROPS.candle.y, CEMETERY_HOUSE_PROPS.candle.z);
    const wax = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 0.24, 8)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xf5ebd6, roughness: 0.75 })),
    );
    wax.position.y = 0.12;
    const cFlame = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.038, 0.12, 6)), flameMat);
    cFlame.position.y = 0.29;
    cFlame.visible = false;
    const cLight = new THREE.PointLight(0xffb454, 0, 12, 1.4);
    cLight.position.y = 0.42;
    candleGroup.add(wax, cFlame, cLight);
    group.add(candleGroup);

    // Interior ceiling bulb (cuts off when door slams!)
    const cottageLamp = new THREE.PointLight(0xffe0ad, 4.2, 11, 1.4);
    cottageLamp.position.set(8.5, 3.15, 0.5);
    group.add(cottageLamp);

    // 3 Family Portraits framed on West inner wall
    const portraits = new THREE.Group();
    portraits.position.set(CEMETERY_HOUSE_PROPS.portraits.x, CEMETERY_HOUSE_PROPS.portraits.y, CEMETERY_HOUSE_PROPS.portraits.z);
    portraits.rotation.y = Math.PI / 2;
    const pFrameMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.7 }));
    const pSepiaColors = [0x8c7a62, 0x9e8c72, 0xb5a288];
    for (let i = -1; i <= 1; i++) {
      const f = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.62, 0.05)), pFrameMat);
      f.position.x = i * 0.56;
      const art = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(0.36, 0.5)),
        trackMat(new THREE.MeshStandardMaterial({ color: pSepiaColors[i + 1], roughness: 0.85 })),
      );
      art.position.set(i * 0.56, 0, 0.03);
      portraits.add(f, art);
    }
    group.add(portraits);

    // Wall Safe on East inner wall
    const safeGroup = new THREE.Group();
    safeGroup.position.set(CEMETERY_HOUSE_PROPS.safe.x, CEMETERY_HOUSE_PROPS.safe.y, CEMETERY_HOUSE_PROPS.safe.z);
    safeGroup.rotation.y = -Math.PI / 2;
    const safeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2f353d, metalness: 0.72, roughness: 0.38 }));
    const safeBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.56, 0.42)), safeMat);
    const safeDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.5, 0.05)), safeMat);
    safeDoor.position.set(0, 0, 0.22);
    const safeDial = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xd4a44d, metalness: 0.85, roughness: 0.3 })),
    );
    safeDial.rotation.x = Math.PI / 2;
    safeDial.position.set(0.11, 0, 0.26);
    safeGroup.add(safeBody, safeDoor, safeDial);
    group.add(safeGroup);

    // 4-Digit Window Code Placard on North inner wall facing South (+Z) straight out through the window!
    const codeCanvas = document.createElement('canvas');
    codeCanvas.width = 512;
    codeCanvas.height = 192;
    const codeCtx = codeCanvas.getContext('2d');
    const codeTex = new THREE.CanvasTexture(codeCanvas);
    codeTex.colorSpace = THREE.SRGBColorSpace;
    textures.push(codeTex);
    let lastCodeShown = '';
    const updateCodeCanvas = (code: string) => {
      if (!codeCtx || lastCodeShown === code) return;
      lastCodeShown = code;
      codeCtx.fillStyle = '#181410';
      codeCtx.fillRect(0, 0, 512, 192);
      codeCtx.strokeStyle = '#c89d54';
      codeCtx.lineWidth = 8;
      codeCtx.strokeRect(10, 10, 492, 172);
      codeCtx.fillStyle = '#ffdf8e';
      codeCtx.font = 'bold 112px monospace';
      codeCtx.textAlign = 'center';
      codeCtx.textBaseline = 'middle';
      codeCtx.fillText(code, 256, 102);
      codeTex.needsUpdate = true;
    };
    const codeBoard = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(1.45, 0.56)),
      trackMat(new THREE.MeshBasicMaterial({ map: codeTex })),
    );
    codeBoard.position.set(CEMETERY_HOUSE_PROPS.windowCode.x, CEMETERY_HOUSE_PROPS.windowCode.y, CEMETERY_HOUSE_PROPS.windowCode.z);
    group.add(codeBoard);

    // Self-rocking wooden chair inside the cemetery house
    const rocker = new THREE.Group();
    rocker.position.set(CEMETERY_HOUSE_PROPS.rockingChair.x, 0, CEMETERY_HOUSE_PROPS.rockingChair.z);
    rocker.rotation.y = 0.35;
    const rWood = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b2f1d, roughness: 0.78 }));
    const seat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.08, 0.54)), rWood);
    seat.position.y = 0.45;
    const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.62, 0.07)), rWood);
    back.position.set(0, 0.78, -0.24);
    back.rotation.x = -0.14;
    const legGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.44, 0.06));
    for (const lx of [-0.24, 0.24]) {
      for (const lz of [-0.22, 0.22]) {
        const leg = new THREE.Mesh(legGeo, rWood);
        leg.position.set(lx, 0.24, lz);
        rocker.add(leg);
      }
      const runner = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.05, 0.88)), rWood);
      runner.position.set(lx, 0.03, 0);
      rocker.add(runner);
    }
    rocker.add(seat, back);
    group.add(rocker);

    // Escape gate glowing beacon plane above back gate behind ranger cabin
    const escapeGlowMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x166534, emissive: 0x22c55e, emissiveIntensity: 0, transparent: true, opacity: 0.35 }),
    );
    const escapeBeacon = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.6, 0.65)), escapeGlowMat);
    escapeBeacon.position.set(map.exitDoor.x, map.exitDoor.height + 0.42, map.exitDoor.z + 0.32);
    group.add(escapeBeacon);

    // Creature rigs: 2 Wolves + 1 Bell-man (أبو جرس)
    const creatures = new Map<string, { group: THREE.Group; kind: 'wolf' | 'bellman'; legs: THREE.Mesh[]; bell?: THREE.Group }>();
    const wolfFurMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.92 }));
    const eyeMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
    const cloakMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b1921, roughness: 0.95 }));
    const brassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd4a44d, metalness: 0.88, roughness: 0.25 }));

    const buildWolf = (id: string) => {
      const wg = new THREE.Group();
      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.42, 1.05)), wolfFurMat);
      body.position.y = 0.62;
      const head = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.28, 0.38)), wolfFurMat);
      head.position.set(0, 0.84, 0.6);
      const snout = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.24)), wolfFurMat);
      snout.position.set(0, 0.78, 0.84);
      const earGeo = trackGeo(new THREE.ConeGeometry(0.06, 0.16, 4));
      const eL = new THREE.Mesh(earGeo, wolfFurMat);
      eL.position.set(-0.1, 1.03, 0.56);
      const eR = new THREE.Mesh(earGeo, wolfFurMat);
      eR.position.set(0.1, 1.03, 0.56);
      const eyeGeo = trackGeo(new THREE.SphereGeometry(0.032, 6, 6));
      const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
      eyeL.position.set(-0.08, 0.88, 0.79);
      const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
      eyeR.position.set(0.08, 0.88, 0.79);
      const tail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.12, 0.46)), wolfFurMat);
      tail.position.set(0, 0.66, -0.7);
      tail.rotation.x = -0.35;
      const legs: THREE.Mesh[] = [];
      const wLegGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.52, 0.11));
      for (const [lx, lz] of [[-0.16, 0.35], [0.16, 0.35], [-0.16, -0.35], [0.16, -0.35]]) {
        const leg = new THREE.Mesh(wLegGeo, wolfFurMat);
        leg.position.set(lx, 0.26, lz);
        wg.add(leg);
        legs.push(leg);
      }
      wg.add(body, head, snout, eL, eR, eyeL, eyeR, tail);
      wg.visible = false;
      group.add(wg);
      creatures.set(id, { group: wg, kind: 'wolf', legs });
    };

    const buildBellman = (id: string) => {
      const bg = new THREE.Group();
      const robe = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.46, 2.15, 7)), cloakMat);
      robe.position.y = 1.08;
      const hood = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 7, 6)), cloakMat);
      hood.position.y = 2.12;
      const eyeGeo = trackGeo(new THREE.SphereGeometry(0.036, 6, 6));
      const eL = new THREE.Mesh(eyeGeo, eyeMat);
      eL.position.set(-0.08, 2.12, 0.24);
      const eR = new THREE.Mesh(eyeGeo, eyeMat);
      eR.position.set(0.08, 2.12, 0.24);
      const bellArm = new THREE.Group();
      bellArm.position.set(0.44, 1.48, 0.32);
      const bellCone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.16, 0.28, 8)), brassMat);
      bellCone.position.y = -0.18;
      bellArm.add(bellCone);
      bg.add(robe, hood, eL, eR, bellArm);
      bg.visible = false;
      group.add(bg);
      creatures.set(id, { group: bg, kind: 'bellman', legs: [], bell: bellArm });
    };

    buildWolf('wolf-1');
    buildWolf('wolf-2');
    buildBellman('bellman-1');

    const syncMission = (mission: ForestMissionState, elapsed: number, exitUnlocked: boolean) => {
      for (const l of mission.lanterns) {
        const entry = ensureLanternMesh(l.id, l.x, l.z);
        entry.flame.visible = l.lit;
        entry.glassMat.color.setHex(l.lit ? 0xffe49e : 0x55595e);
        entry.glassMat.emissive.setHex(l.lit ? 0xff9f2e : 0x3b2a10);
        entry.glassMat.emissiveIntensity = l.lit ? 1.85 + Math.sin(elapsed * 8 + l.x) * 0.2 : 0.08;
        entry.light.intensity = l.lit ? 4.4 + Math.sin(elapsed * 7 + l.z) * 0.4 : 0;
      }

      graveNote.position.set(mission.graveNotePos.x, mission.graveNotePos.y, mission.graveNotePos.z);
      graveNote.visible = !mission.missingGraveFound;

      for (let i = 0; i < graveMarkers.length; i++) {
        const mMat = graveMarkers[i].material as THREE.MeshStandardMaterial;
        const highlight = mission.stage === 'missing_grave' && mission.graveNoteRead && i === mission.missingGraveIndex;
        mMat.emissive.setHex(highlight ? 0xfbbf24 : 0x000000);
        mMat.emissiveIntensity = highlight ? 0.55 + Math.sin(elapsed * 4) * 0.25 : 0;
      }

      matches.position.set(mission.matchesPos.x, mission.matchesPos.y, mission.matchesPos.z);
      matches.visible = mission.cottageTrapped && !mission.matchesFound;

      cFlame.visible = mission.candleLit;
      cFlame.scale.setScalar(0.92 + Math.sin(elapsed * 14) * 0.14);
      cLight.intensity = mission.candleLit ? 4.6 + Math.sin(elapsed * 11) * 0.45 : 0;

      cottageLamp.intensity = mission.cottageBlackout ? 0 : 4.2;

      updateCodeCanvas(mission.safeCode);
      safeDoor.rotation.y = mission.safeOpened ? 1.65 : 0;
      rocker.rotation.x = Math.sin(elapsed * 2.15) * 0.14;

      escapeGlowMat.emissiveIntensity = exitUnlocked || mission.stage === 'escape' ? 1.8 + Math.sin(elapsed * 5) * 0.4 : 0;

      for (const c of mission.creatures) {
        const rig = creatures.get(c.id);
        if (!rig) continue;
        rig.group.visible = c.active;
        if (!c.active) continue;
        rig.group.position.set(c.x, 0, c.z);
        rig.group.rotation.y = c.yaw;
        if (rig.kind === 'wolf') {
          const swing = c.speed > 0.1 ? Math.sin(elapsed * 11) * 0.48 : 0;
          rig.legs.forEach((leg, i) => {
            leg.rotation.x = i % 2 === 0 ? swing : -swing;
          });
        } else if (rig.bell) {
          rig.bell.rotation.z = Math.sin(elapsed * 5.2) * 0.35;
        }
      }
    };

    forestVisuals = {
      lanterns,
      graveNote,
      graveMarkers,
      matches,
      candle: { group: candleGroup, flame: cFlame, light: cLight },
      portraits,
      safe: { group: safeGroup, door: safeDoor },
      cottageLamp,
      rocker,
      escapeGlowMat,
      creatures,
      syncMission,
    };
  }

  return {
    group,
    propMeshes,
    keyMeshes,
    genMeshes,
    pickupMeshes,
    puzzleMeshes,
    partMeshes,
    gatePartMeshes,
    noteMeshes,
    mirrors,
    bananaGroup,
    bananaMeshes,
    forest: forestVisuals,
    addBananaMesh,
    removeBananaMesh,
    spawnShards,
    updateShards,
    dispose: () => {
      for (const s of shards) group.remove(s.mesh);
      shards.length = 0;
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

function createLeafClusterTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size / 2;

    // Seeded PRNG for deterministic organic leaf cluster
    let s = 9187;
    const r = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    // Thin dark twig skeleton inside cluster
    ctx.strokeStyle = 'rgba(72, 62, 50, 0.95)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    for (let t = 0; t < 7; t++) {
      const a = (t / 7) * Math.PI * 2 + (r() - 0.5) * 0.4;
      const len = 26 + r() * 24;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      ctx.stroke();
    }

    // Dense overlapping pointed leaves tinted by InstancedMesh instanceColor
    const leafCount = 95;
    for (let i = 0; i < leafCount; i++) {
      const ang = r() * Math.PI * 2;
      const dist = Math.pow(r(), 0.62) * (size * 0.42);
      const lx = cx + Math.cos(ang) * dist;
      const ly = cy + Math.sin(ang) * dist;
      const rot = ang + (r() - 0.5) * 1.6;
      const len = 9 + r() * 11;
      const wid = 4 + r() * 5;
      const shade = Math.round(175 + r() * 80);

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = `rgb(${shade}, ${shade}, ${Math.round(shade * 0.96)})`;
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 0);
      ctx.quadraticCurveTo(0, -wid, len * 0.55, 0);
      ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLowMistTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    let s = 5113;
    const r = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < 24; i++) {
      const cx = 18 + r() * (size - 36);
      const cy = 18 + r() * (size - 36);
      const rad = 18 + r() * 32;
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
      g.addColorStop(0, 'rgba(205, 214, 224, 0.24)');
      g.addColorStop(0.55, 'rgba(176, 188, 200, 0.10)');
      g.addColorStop(1, 'rgba(155, 168, 182, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildForestCemetery(
  group: THREE.Group,
  barkMat: THREE.Material,
  ownTextures: THREE.Texture[],
  lowPerf: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
): void {
  const halfWorld = 20;
  const halfGate = CEMETERY_GATE_WIDTH / 2;
  const fenceZ = CEMETERY_FENCE_Z;

  // Deterministic PRNG for varied stones, moss patches, and dry grass tufts
  let seed = 88421;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Load uploaded stone_brick_wall textures by exact original filenames (diff = color, nor_gl = normalMap)
  const loader = new THREE.TextureLoader();
  const stoneDiff = loader.load('/textures/stone_brick_wall_001_diff_1k.jpg');
  stoneDiff.colorSpace = THREE.SRGBColorSpace;
  stoneDiff.wrapS = THREE.RepeatWrapping;
  stoneDiff.wrapT = THREE.RepeatWrapping;
  stoneDiff.repeat.set(1.2, 1.2);
  stoneDiff.anisotropy = lowPerf ? 2 : 4;

  const stoneNor = loader.load('/textures/stone_brick_wall_001_nor_gl_1k.jpg');
  stoneNor.colorSpace = THREE.NoColorSpace;
  stoneNor.wrapS = THREE.RepeatWrapping;
  stoneNor.wrapT = THREE.RepeatWrapping;
  stoneNor.repeat.set(1.2, 1.2);
  stoneNor.anisotropy = lowPerf ? 2 : 4;

  const mistTex = createLowMistTexture();
  ownTextures.push(stoneDiff, stoneNor, mistTex);

  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0ccc2,
      map: stoneDiff,
      normalMap: stoneNor,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughness: 0.92,
      metalness: 0.04,
    }),
  );
  const darkStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b968c,
      map: stoneDiff,
      normalMap: stoneNor,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughness: 0.95,
      metalness: 0.03,
    }),
  );
  // Weathered rusted iron material (used until rusty_metal textures are uploaded)
  const ironMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b2c26,
      roughness: 0.82,
      metalness: 0.56,
    }),
  );
  const dirtMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x382c21, roughness: 0.98, metalness: 0.02 }),
  );
  const mossMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x39472b, roughness: 0.96, metalness: 0.02 }),
  );
  const dryGrassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
  const lanternGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd28a,
      emissive: 0xffa642,
      emissiveIntensity: 0.95,
      roughness: 0.25,
      transparent: true,
      opacity: 0.85,
    }),
  );

  // 1. Stone curb + horizontal rusted iron rails flanking the gate (x = -20..-1.7 and +1.7..+20)
  const segLen = halfWorld - halfGate;
  const curbGeo = trackGeo(new THREE.BoxGeometry(segLen, 0.42, 0.34));
  const curbUv = curbGeo.attributes.uv;
  for (let i = 0; i < curbUv.count; i++) {
    curbUv.setX(i, curbUv.getX(i) * 5.0);
  }
  const railGeo = trackGeo(new THREE.BoxGeometry(segLen, 0.065, 0.065));
  for (const side of [-1, 1] as const) {
    const cx = side * (halfGate + segLen / 2);
    const curb = new THREE.Mesh(curbGeo, darkStoneMat);
    curb.position.set(cx, 0.21, fenceZ);
    group.add(curb);

    for (const ry of [0.68, 2.02, 2.42]) {
      const rail = new THREE.Mesh(railGeo, ironMat);
      rail.position.set(cx, ry, fenceZ);
      group.add(rail);
    }
  }

  // 2. Spiked iron pickets + spear tips (InstancedMesh with subtle weathered rust variation)
  const barXs: number[] = [];
  const step = 0.27;
  for (const side of [-1, 1] as const) {
    for (let dist = halfGate + 0.38; dist < halfWorld - 0.18; dist += step) {
      barXs.push(side * dist);
    }
  }
  const picketGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.025, 2.28, 5));
  const tipGeo = trackGeo(new THREE.ConeGeometry(0.044, 0.19, 4));
  const pickets = new THREE.InstancedMesh(picketGeo, ironMat, barXs.length);
  const tips = new THREE.InstancedMesh(tipGeo, ironMat, barXs.length);
  const tmpM = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpScale = new THREE.Vector3();
  const rustPalette = [
    new THREE.Color(0x8a7b74),
    new THREE.Color(0x6e5043),
    new THREE.Color(0x523f37),
    new THREE.Color(0x9e7d6c),
  ];

  for (let i = 0; i < barXs.length; i++) {
    const rustCol = rustPalette[Math.floor(rand() * rustPalette.length)];
    tmpM.makeTranslation(barXs[i], 1.48, fenceZ);
    pickets.setMatrixAt(i, tmpM);
    pickets.setColorAt(i, rustCol);
    tmpM.makeTranslation(barXs[i], 2.71, fenceZ);
    tips.setMatrixAt(i, tmpM);
    tips.setColorAt(i, rustCol);
  }
  pickets.instanceMatrix.needsUpdate = true;
  tips.instanceMatrix.needsUpdate = true;
  if (pickets.instanceColor) pickets.instanceColor.needsUpdate = true;
  if (tips.instanceColor) tips.instanceColor.needsUpdate = true;
  group.add(pickets, tips);

  // 3. Spaced fence stone pillars (InstancedMesh using stone_brick_wall)
  const pillarXs: number[] = [-18.2, -14.2, -10.2, -6.2, 6.2, 10.2, 14.2, 18.2];
  const fencePillarGeo = trackGeo(new THREE.BoxGeometry(0.48, 2.86, 0.48));
  const fenceCapGeo = trackGeo(new THREE.BoxGeometry(0.6, 0.16, 0.6));
  const fencePillars = new THREE.InstancedMesh(fencePillarGeo, stoneMat, pillarXs.length);
  const fenceCaps = new THREE.InstancedMesh(fenceCapGeo, darkStoneMat, pillarXs.length);
  for (let i = 0; i < pillarXs.length; i++) {
    tmpM.makeTranslation(pillarXs[i], 1.43, fenceZ);
    fencePillars.setMatrixAt(i, tmpM);
    tmpM.makeTranslation(pillarXs[i], 2.91, fenceZ);
    fenceCaps.setMatrixAt(i, tmpM);
  }
  fencePillars.instanceMatrix.needsUpdate = true;
  fenceCaps.instanceMatrix.needsUpdate = true;
  group.add(fencePillars, fenceCaps);

  // 4. Grand stone gate pillars + curved stone arch over the double gate
  const gatePillarX = halfGate + 0.28; // ±1.98
  const gpGeo = trackGeo(new THREE.BoxGeometry(0.64, 3.15, 0.64));
  const gpCapGeo = trackGeo(new THREE.BoxGeometry(0.8, 0.2, 0.8));
  for (const side of [-1, 1] as const) {
    const gp = new THREE.Mesh(gpGeo, stoneMat);
    gp.position.set(side * gatePillarX, 1.575, fenceZ);
    const gc = new THREE.Mesh(gpCapGeo, darkStoneMat);
    gc.position.set(side * gatePillarX, 3.18, fenceZ);
    group.add(gp, gc);
  }

  // Semicircular voussoir stone blocks forming the arch (13 blocks)
  const archCount = 13;
  const archRadius = gatePillarX;
  const archCenterY = 3.05;
  const archBlockGeo = trackGeo(new THREE.BoxGeometry(0.48, 0.52, 0.6));
  const archMesh = new THREE.InstancedMesh(archBlockGeo, stoneMat, archCount);
  const archColLight = new THREE.Color(0xe6e1d7);
  const archColDark = new THREE.Color(0xb8b2a6);
  for (let i = 0; i < archCount; i++) {
    const t = i / (archCount - 1);
    const angle = Math.PI - t * Math.PI;
    const x = Math.cos(angle) * archRadius;
    const y = archCenterY + Math.sin(angle) * (archRadius * 0.72);
    const tangent = angle - Math.PI / 2;
    const isKeystone = i === Math.floor(archCount / 2);
    tmpPos.set(x, y, fenceZ);
    tmpEuler.set(0, 0, tangent);
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(isKeystone ? 1.2 : 1.0, isKeystone ? 1.32 : 1.0, isKeystone ? 1.15 : 1.0);
    tmpM.compose(tmpPos, tmpQuat, tmpScale);
    archMesh.setMatrixAt(i, tmpM);
    archMesh.setColorAt(i, i % 2 === 0 ? archColLight : archColDark);
  }
  archMesh.instanceMatrix.needsUpdate = true;
  if (archMesh.instanceColor) archMesh.instanceColor.needsUpdate = true;
  group.add(archMesh);

  // 5. Twenty irregular weathered graves (stone_brick_wall, varied sizes/tilts, chipped edges, moss)
  const mounds = CEMETERY_GRAVES.filter((g) => g.hasMound);
  const headstones = CEMETERY_GRAVES.filter((g) => g.kind === 'headstone');
  const crosses = CEMETERY_GRAVES.filter((g) => g.kind === 'cross');
  const broken = CEMETERY_GRAVES.filter((g) => g.kind === 'broken');
  const mossMatrices: THREE.Matrix4[] = [];
  const chipMatrices: THREE.Matrix4[] = [];

  if (mounds.length > 0) {
    const moundGeo = trackGeo(new THREE.SphereGeometry(0.46, 7, 5));
    const moundMesh = new THREE.InstancedMesh(moundGeo, dirtMat, mounds.length);
    for (let i = 0; i < mounds.length; i++) {
      const g = mounds[i];
      const ox = -Math.sin(g.rotY) * 0.85;
      const oz = -Math.cos(g.rotY) * 0.85;
      tmpPos.set(g.x + ox, 0.03, g.z + oz);
      tmpEuler.set(0, g.rotY, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(0.95 * g.scale, 0.34, 2.05 * g.scale);
      tmpM.compose(tmpPos, tmpQuat, tmpScale);
      moundMesh.setMatrixAt(i, tmpM);
    }
    moundMesh.instanceMatrix.needsUpdate = true;
    group.add(moundMesh);
  }

  if (headstones.length > 0) {
    const hsBodyGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.92, 0.16));
    const hsCapGeo = trackGeo(new THREE.CylinderGeometry(0.34, 0.34, 0.16, 7, 1, false, 0, Math.PI));
    hsCapGeo.rotateZ(Math.PI / 2);
    hsCapGeo.rotateY(Math.PI / 2);
    const hsMesh = new THREE.InstancedMesh(hsBodyGeo, stoneMat, headstones.length);
    const hsCapMesh = new THREE.InstancedMesh(hsCapGeo, stoneMat, headstones.length);
    const colA = new THREE.Color(0xe6e2d8);
    const colB = new THREE.Color(0xb2ada1);
    const colMoss = new THREE.Color(0x9ca88f);
    for (let i = 0; i < headstones.length; i++) {
      const g = headstones[i];
      const sx = g.scale * (0.86 + rand() * 0.32);
      const sy = g.scale * (0.8 + rand() * 0.42);
      const sz = g.scale * (0.88 + rand() * 0.3);
      tmpEuler.set(g.tiltX + (rand() - 0.5) * 0.08, g.rotY, g.tiltZ + (rand() - 0.5) * 0.1);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(sx, sy, sz);

      tmpPos.set(g.x, 0.43 * sy, g.z);
      tmpM.compose(tmpPos, tmpQuat, tmpScale);
      hsMesh.setMatrixAt(i, tmpM);
      const tint = i % 3 === 0 ? colMoss : i % 2 === 0 ? colA : colB;
      hsMesh.setColorAt(i, tint);

      const capOff = new THREE.Vector3(0, 0.45 * sy, 0).applyQuaternion(tmpQuat);
      tmpPos.set(g.x + capOff.x, 0.43 * sy + capOff.y, g.z + capOff.z);
      tmpM.compose(tmpPos, tmpQuat, tmpScale);
      hsCapMesh.setMatrixAt(i, tmpM);
      hsCapMesh.setColorAt(i, tint);

      // Moss cushion at base & occasional chipped corner rubble
      tmpPos.set(g.x + (rand() - 0.5) * 0.24, 0.06, g.z + (rand() - 0.5) * 0.16 + 0.1);
      tmpEuler.set(0, rand() * Math.PI, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(0.32 + rand() * 0.22, 0.11 + rand() * 0.06, 0.2 + rand() * 0.12);
      mossMatrices.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));

      if (i % 2 === 0) {
        tmpPos.set(g.x + (rand() > 0.5 ? 0.34 : -0.34), 0.055, g.z + (rand() - 0.5) * 0.18);
        tmpEuler.set(rand() * 0.3, rand() * Math.PI, rand() * 0.3);
        tmpQuat.setFromEuler(tmpEuler);
        tmpScale.set(0.16 + rand() * 0.1, 0.09 + rand() * 0.05, 0.13 + rand() * 0.08);
        chipMatrices.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));
      }
    }
    hsMesh.instanceMatrix.needsUpdate = true;
    hsCapMesh.instanceMatrix.needsUpdate = true;
    if (hsMesh.instanceColor) hsMesh.instanceColor.needsUpdate = true;
    if (hsCapMesh.instanceColor) hsCapMesh.instanceColor.needsUpdate = true;
    group.add(hsMesh, hsCapMesh);
  }

  if (crosses.length > 0) {
    const crossPostGeo = trackGeo(new THREE.BoxGeometry(0.15, 1.32, 0.14));
    const crossBarGeo = trackGeo(new THREE.BoxGeometry(0.74, 0.14, 0.14));
    const postMesh = new THREE.InstancedMesh(crossPostGeo, darkStoneMat, crosses.length);
    const barMesh = new THREE.InstancedMesh(crossBarGeo, darkStoneMat, crosses.length);
    for (let i = 0; i < crosses.length; i++) {
      const g = crosses[i];
      const sy = g.scale * (0.85 + rand() * 0.34);
      const sx = g.scale * (0.88 + rand() * 0.24);
      tmpEuler.set(g.tiltX + (rand() - 0.5) * 0.07, g.rotY, g.tiltZ + (rand() - 0.5) * 0.12);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(sx, sy, sx);

      tmpPos.set(g.x, 0.61 * sy, g.z);
      tmpM.compose(tmpPos, tmpQuat, tmpScale);
      postMesh.setMatrixAt(i, tmpM);

      const barOff = new THREE.Vector3(0, 0.24 * sy, 0).applyQuaternion(tmpQuat);
      tmpPos.set(g.x + barOff.x, 0.61 * sy + barOff.y, g.z + barOff.z);
      tmpM.compose(tmpPos, tmpQuat, tmpScale);
      barMesh.setMatrixAt(i, tmpM);

      // Base moss tuft on each stone cross
      tmpPos.set(g.x + (rand() - 0.5) * 0.18, 0.055, g.z + 0.09);
      tmpEuler.set(0, rand() * Math.PI, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(0.26 + rand() * 0.14, 0.1 + rand() * 0.05, 0.18 + rand() * 0.1);
      mossMatrices.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));
    }
    postMesh.instanceMatrix.needsUpdate = true;
    barMesh.instanceMatrix.needsUpdate = true;
    group.add(postMesh, barMesh);
  }

  if (broken.length > 0) {
    const stubGeo = trackGeo(new THREE.BoxGeometry(0.64, 0.58, 0.16));
    const shardGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.14, 0.34));
    const stubMesh = new THREE.InstancedMesh(stubGeo, stoneMat, broken.length);
    const shardMesh = new THREE.InstancedMesh(shardGeo, darkStoneMat, broken.length);
    for (let i = 0; i < broken.length; i++) {
      const g = broken[i];
      const sx = g.scale * (0.86 + rand() * 0.28);
      const sy = g.scale * (0.76 + rand() * 0.38);
      tmpEuler.set(g.tiltX + 0.1, g.rotY, g.tiltZ + (rand() - 0.5) * 0.16);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(sx, sy, g.scale);
      tmpPos.set(g.x, 0.23 * sy, g.z);
      tmpM.compose(tmpPos, tmpQuat, tmpScale);
      stubMesh.setMatrixAt(i, tmpM);

      // Broken jagged top slab resting beside stub
      tmpEuler.set(0.08, g.rotY + 0.55 + (rand() - 0.5) * 0.4, -0.11);
      tmpQuat.setFromEuler(tmpEuler);
      tmpPos.set(g.x + 0.32, 0.065, g.z + 0.28);
      tmpScale.set(sx * 0.9, g.scale, g.scale);
      tmpM.compose(tmpPos, tmpQuat, tmpScale);
      shardMesh.setMatrixAt(i, tmpM);

      // Extra chipped edge pieces & moss
      tmpPos.set(g.x - 0.22, 0.05, g.z + 0.18);
      tmpEuler.set(0.15, rand() * Math.PI, -0.12);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(0.19, 0.08, 0.15);
      chipMatrices.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));

      tmpPos.set(g.x + 0.06, 0.06, g.z - 0.12);
      tmpEuler.set(0, rand() * Math.PI, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(0.32, 0.11, 0.22);
      mossMatrices.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));
    }
    stubMesh.instanceMatrix.needsUpdate = true;
    shardMesh.instanceMatrix.needsUpdate = true;
    group.add(stubMesh, shardMesh);
  }

  // Add moss patches on the two grand gate pillar bases too
  for (const side of [-1, 1] as const) {
    tmpPos.set(side * gatePillarX, 0.08, fenceZ + 0.34);
    tmpEuler.set(0, rand() * Math.PI, 0);
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(0.46, 0.14, 0.24);
    mossMatrices.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));
  }

  if (mossMatrices.length > 0) {
    const mossGeo = trackGeo(new THREE.SphereGeometry(0.5, 6, 4));
    const mossMesh = new THREE.InstancedMesh(mossGeo, mossMat, mossMatrices.length);
    for (let i = 0; i < mossMatrices.length; i++) mossMesh.setMatrixAt(i, mossMatrices[i]);
    mossMesh.instanceMatrix.needsUpdate = true;
    group.add(mossMesh);
  }
  if (chipMatrices.length > 0) {
    const chipGeo = trackGeo(new THREE.DodecahedronGeometry(0.5, 0));
    const chipMesh = new THREE.InstancedMesh(chipGeo, darkStoneMat, chipMatrices.length);
    for (let i = 0; i < chipMatrices.length; i++) chipMesh.setMatrixAt(i, chipMatrices[i]);
    chipMesh.instanceMatrix.needsUpdate = true;
    group.add(chipMesh);
  }

  // 6. Dry grass tufts around graves & fence curb (1 InstancedMesh draw call)
  const grassPerGrave = lowPerf ? 4 : 6;
  const grassMatrices: THREE.Matrix4[] = [];
  const grassColors: THREE.Color[] = [];
  const grassPalette = [
    new THREE.Color(0x5c5337), // dry straw
    new THREE.Color(0x4c4a2e), // dry olive
    new THREE.Color(0x6b5c3d), // dead ochre grass
    new THREE.Color(0x3f3e2a), // dark mossy grass
  ];
  const pushGrassTuft = (x: number, z: number, baseScale: number) => {
    const col = grassPalette[Math.floor(rand() * grassPalette.length)];
    const yaw = rand() * Math.PI;
    // Two crossed thin vertical blades per tuft
    for (const cross of [0, Math.PI / 2]) {
      const h = baseScale * (0.75 + rand() * 0.55);
      tmpPos.set(x, h * 0.42, z);
      tmpEuler.set((rand() - 0.5) * 0.22, yaw + cross, (rand() - 0.5) * 0.22);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(baseScale * 0.9, h, 1);
      grassMatrices.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));
      grassColors.push(col);
    }
  };
  for (const g of CEMETERY_GRAVES) {
    for (let i = 0; i < grassPerGrave; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 0.45 + rand() * 0.85;
      pushGrassTuft(g.x + Math.cos(ang) * dist, g.z + Math.sin(ang) * dist - 0.35, 0.34 + rand() * 0.22);
    }
  }
  // Sparse tufts along the iron fence curb edges
  for (let fx = -16; fx <= 16; fx += 2.2) {
    if (Math.abs(fx) < halfGate + 0.9) continue;
    pushGrassTuft(fx + (rand() - 0.5) * 0.6, fenceZ - 0.36 - rand() * 0.25, 0.36 + rand() * 0.18);
  }
  if (grassMatrices.length > 0) {
    const bladeGeo = trackGeo(new THREE.PlaneGeometry(0.45, 0.52));
    const grassMesh = new THREE.InstancedMesh(bladeGeo, dryGrassMat, grassMatrices.length);
    for (let i = 0; i < grassMatrices.length; i++) {
      grassMesh.setMatrixAt(i, grassMatrices[i]);
      grassMesh.setColorAt(i, grassColors[i]);
    }
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    group.add(grassMesh);
  }

  // 7. Two dead bare trees inside the cemetery (reusing barkMat, zero leaves)
  const deadTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.28, 1, 7));
  deadTrunkGeo.translate(0, 0.5, 0);
  const deadBranchGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.075, 1, 5));
  deadBranchGeo.translate(0, 0.5, 0);
  const deadTrunks = new THREE.InstancedMesh(deadTrunkGeo, barkMat, CEMETERY_DEAD_TREES.length);
  const deadBranchMats: THREE.Matrix4[] = [];
  for (let i = 0; i < CEMETERY_DEAD_TREES.length; i++) {
    const dt = CEMETERY_DEAD_TREES[i];
    const leanZ = i === 0 ? 0.08 : -0.07;
    const leanX = i === 0 ? 0.04 : -0.05;
    tmpPos.set(dt.x, 0, dt.z);
    tmpEuler.set(leanX, i * 1.4, leanZ);
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(dt.r, dt.h, dt.r);
    tmpM.compose(tmpPos, tmpQuat, tmpScale);
    deadTrunks.setMatrixAt(i, tmpM);

    const bCount = 6;
    for (let b = 0; b < bCount; b++) {
      const bf = 0.44 + (b / bCount) * 0.46;
      const yaw = i * 0.9 + b * 1.15;
      const pitch = 0.58 + (b % 3) * 0.24;
      const len = 1.4 + (1 - bf) * 1.9;
      tmpPos.set(dt.x - Math.sin(leanZ) * dt.h * bf, dt.h * bf, dt.z + Math.sin(leanX) * dt.h * bf);
      tmpEuler.set(pitch * Math.cos(yaw), yaw, pitch * Math.sin(yaw));
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(0.85, len, 0.85);
      deadBranchMats.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));
    }
  }
  deadTrunks.instanceMatrix.needsUpdate = true;
  group.add(deadTrunks);

  const deadBranches = new THREE.InstancedMesh(deadBranchGeo, barkMat, deadBranchMats.length);
  for (let i = 0; i < deadBranchMats.length; i++) deadBranches.setMatrixAt(i, deadBranchMats[i]);
  deadBranches.instanceMatrix.needsUpdate = true;
  group.add(deadBranches);

  // 8. Two iron-post lanterns matching the warm flickering sconces at (±2.4, 2.15, 9.4)
  const postBaseGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.22, 0.28));
  const postShaftGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.075, 2.02, 6));
  const lampHousingGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.3, 0.22));
  const lampCapGeo = trackGeo(new THREE.ConeGeometry(0.22, 0.16, 4));
  for (const lx of [-2.4, 2.4]) {
    const lz = 9.4;
    const base = new THREE.Mesh(postBaseGeo, darkStoneMat);
    base.position.set(lx, 0.11, lz);
    const shaft = new THREE.Mesh(postShaftGeo, ironMat);
    shaft.position.set(lx, 1.05, lz);
    const glass = new THREE.Mesh(lampHousingGeo, lanternGlassMat);
    glass.position.set(lx, 2.15, lz);
    const cap = new THREE.Mesh(lampCapGeo, ironMat);
    cap.position.set(lx, 2.38, lz);
    cap.rotation.y = Math.PI / 4;
    group.add(base, shaft, glass, cap);
  }

  // 9. Low creeping ground mist layers inside the cemetery (zero per-frame CPU overhead)
  const mistMatLow = trackMat(
    new THREE.MeshBasicMaterial({
      map: mistTex,
      color: 0xc2ccd6,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const mistMatHigh = trackMat(
    new THREE.MeshBasicMaterial({
      map: mistTex,
      color: 0xb2bec9,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const mistGeo = trackGeo(new THREE.PlaneGeometry(24, 11));
  const mistLow = new THREE.Mesh(mistGeo, mistMatLow);
  mistLow.rotation.x = -Math.PI / 2;
  mistLow.position.set(0, 0.24, 7.6);
  const mistHigh = new THREE.Mesh(mistGeo, mistMatHigh);
  mistHigh.rotation.x = -Math.PI / 2;
  mistHigh.rotation.z = 0.08;
  mistHigh.position.set(0, 0.56, 7.1);
  group.add(mistLow, mistHigh);
}



