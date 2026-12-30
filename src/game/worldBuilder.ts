import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import type { MapDefinition, MirrorDef } from '../shared/maps/types';
import { DOOR_HEIGHT } from '../shared/houseMap';
import {
  buildAbandonedHouse,
  type BuiltHouse,
  type DoorRig,
  type SconceRig,
  type WardrobeRig,
} from './houseBuilder';
import type { HouseTextures } from './textures';

export interface WorldExtras {
  group: THREE.Group;
  propMeshes: Map<string, THREE.Object3D>;
  keyMeshes: Map<string, THREE.Object3D>;
  genMeshes: Map<string, { group: THREE.Group; beacon: THREE.Mesh; mat: THREE.MeshStandardMaterial }>;
  pickupMeshes: Map<string, THREE.Object3D>;
  puzzleMeshes: Map<string, { group: THREE.Group; mat: THREE.MeshStandardMaterial }>;
  partMeshes: Map<string, { puzzleId: string; partId: string; mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }>;
  noteMeshes: Map<string, THREE.Object3D>;
  mirrors: Array<{ def: MirrorDef; frame: THREE.Group; refl?: THREE.Object3D }>;
  bananaGroup: THREE.Group;
  bananaMeshes: Map<string, THREE.Object3D>;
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

  // Exit door marker
  const exitMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(map.exitDoor.width, map.exitDoor.height, 0.2)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x2c422c, emissive: 0x163816, emissiveIntensity: 0.7, roughness: 0.7 })),
  );
  exitMesh.position.set(map.exitDoor.x, map.exitDoor.height / 2, map.exitDoor.z - 0.14);
  group.add(exitMesh);

  // Doors
  const doors = new Map<string, DoorRig>();
  for (const d of map.doors) {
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
  for (const f of map.furniture) {
    if (map.id === 'forest' && f.id.startsWith('ff-tree')) {
      const trunk = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.32, 0.44, 5.2, 8)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x34241a, roughness: 0.96 })),
      );
      trunk.position.set(f.x, 2.6, f.z);
      group.add(trunk);

      const crown = new THREE.Mesh(
        trackGeo(new THREE.ConeGeometry(2.1, 4.4, 8)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x162618, roughness: 0.95 })),
      );
      crown.position.set(f.x, 6.0, f.z);
      group.add(crown);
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

  // Extra decorative trees around forest perimeter + clear moonlight for normal map relief
  if (map.id === 'forest') {
    const moonLight = new THREE.DirectionalLight(0xedf2fa, 1.35);
    moonLight.position.set(14, 24, 16);
    moonLight.castShadow = false;
    group.add(moonLight);

    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.26, 0.38, 5.5, 7));
    const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x2b1e16, roughness: 0.98 }));
    const crownGeo = trackGeo(new THREE.ConeGeometry(1.9, 4.2, 7));
    const crownMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x132215, roughness: 0.98 }));
    const extraTrees: Array<[number, number]> = [
      [-18, -16], [-12, -18], [0, -17], [9, -17], [17, -15],
      [-18, 0], [18, 2], [-18, 15], [18, 15], [-8, 17], [8, 17],
    ];
    for (const [tx, tz] of extraTrees) {
      const tr = new THREE.Mesh(trunkGeo, trunkMat);
      tr.position.set(tx, 2.75, tz);
      const cr = new THREE.Mesh(crownGeo, crownMat);
      cr.position.set(tx, 6.2, tz);
      group.add(tr, cr);
    }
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
    nm.position.set(n.x, n.y + 0.02, n.z);
    nm.rotation.y = (n.x * 0.7 + n.z) % Math.PI;
    group.add(nm);
    noteMeshes.set(n.id, nm);
  }

  // 5. Collectible Keys
  const keyMeshes = new Map<string, THREE.Object3D>();
  const keyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.9,
      metalness: 0.85,
      roughness: 0.25,
    }),
  );
  for (const k of map.keySpawns) {
    const kg = new THREE.Group();
    kg.position.set(k.x, k.y + 0.22, k.z);
    const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.11, 0.03, 8, 16)), keyMat);
    const shaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.04, 0.04)), keyMat);
    shaft.position.x = 0.2;
    kg.add(ring, shaft);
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
    crate.position.set(tp.x, 0, tp.z);
    // Natural hand-placed floor angle per spawn coordinate
    crate.rotation.y = ((tp.x * 1.7 + tp.z * 0.9) % 1) * Math.PI * 0.5;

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
  const partMeshes = new Map<string, { puzzleId: string; partId: string; mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }>();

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

  return {
    group,
    propMeshes,
    keyMeshes,
    genMeshes,
    pickupMeshes,
    puzzleMeshes,
    partMeshes,
    noteMeshes,
    mirrors,
    bananaGroup,
    bananaMeshes,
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
