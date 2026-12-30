import * as THREE from 'three';
import {
  DOOR_HEADERS,
  DOOR_HEIGHT,
  DOORS,
  EXIT_DOOR,
  FURNITURE,
  HOUSE_HALF_D,
  HOUSE_HALF_W,
  ROOMS,
  WALL_HEIGHT,
  WALL_SCONCES,
  WALLS,
  WARDROBES,
  type DoorDef,
  type FurnitureDef,
  type WardrobeDef,
} from '../shared/houseMap';
import {
  HOUSE_FLOOR_HEIGHT,
  HOUSE_FLOOR_LABELS_AR,
  HOUSE_NUM_FLOORS,
  HOUSE_STAIRS,
  UPPER_DOOR_HEADERS,
  UPPER_DOOR_HEIGHT,
  UPPER_DOORS,
  UPPER_FURNITURE,
  UPPER_SCONCES,
  UPPER_WALL_HEIGHT,
  UPPER_WALLS,
  UPPER_WARDROBES,
  getHouseFloorY,
  getStairCutoutForFloor,
  type StairFlightDef,
} from '../shared/houseFloors';
import type { HouseTextures } from './textures';

export interface DoorRig {
  def: DoorDef;
  pivot: THREE.Group;
  secondPivot?: THREE.Group;
  targetAngle: number;
  currentAngle: number;
}

export interface WardrobeRig {
  def: WardrobeDef;
  group: THREE.Group;
  leftDoor: THREE.Object3D;
  rightDoor: THREE.Object3D;
  occupied: boolean;
  doorAngle: number;
  swingTimer: number;
}

export interface SconceRig {
  light: THREE.PointLight;
  bulbMat: THREE.MeshStandardMaterial;
  baseIntensity: number;
  flickerSpeed: number;
  phase: number;
}

export interface BuiltHouse {
  group: THREE.Group;
  floorGroups?: THREE.Group[];
  doors: Map<string, DoorRig>;
  wardrobes: Map<string, WardrobeRig>;
  sconces: SconceRig[];
  dustPoints: THREE.Points;
  dispose: () => void;
}

export function buildAbandonedHouse(
  textures: HouseTextures,
  isSoftwareGl: boolean,
  isMobile = false,
): BuiltHouse {
  const lowPerf = isSoftwareGl || isMobile;
  const group = new THREE.Group();
  const floorGroups: THREE.Group[] = [];
  for (let i = 0; i < HOUSE_NUM_FLOORS; i++) {
    const fg = new THREE.Group();
    floorGroups.push(fg);
    group.add(fg);
  }
  const g0 = floorGroups[0];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Shared PBR materials
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e1510, roughness: 0.78, metalness: 0.05 }),
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x352418, roughness: 0.72, metalness: 0.04 }),
  );
  const agedWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4b3526, roughness: 0.85, metalness: 0.02 }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xb08b4f, roughness: 0.32, metalness: 0.85 }),
  );
  const rustedIronMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x302e2c, roughness: 0.62, metalness: 0.78 }),
  );
  const fabricMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b2b29, roughness: 0.96, metalness: 0.0 }),
  );
  const mattressMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x6e6a61, roughness: 0.98, metalness: 0.0 }),
  );
  const doorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.doorWood,
      roughness: 0.76,
      metalness: 0.06,
    }),
  );
  const wardrobeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.wardrobeWood,
      roughness: 0.72,
      metalness: 0.05,
    }),
  );

  // 1. Floors per room (distinct textures: wood, cracked tile, stone)
  const woodFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.woodFloor,
      bumpMap: textures.woodFloorBump,
      bumpScale: 0.035,
      roughness: 0.78,
      metalness: 0.04,
    }),
  );
  const tileFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.tileFloor,
      roughness: 0.62,
      metalness: 0.08,
    }),
  );
  const stoneFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.stoneFloor,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );

  for (const r of ROOMS) {
    const rw = r.maxX - r.minX;
    const rd = r.maxZ - r.minZ;
    const floorGeo = trackGeo(new THREE.PlaneGeometry(rw, rd));
    // Scale UVs cleanly so tile density matches real meters
    const uv = floorGeo.attributes.uv;
    const scale = r.floorType === 'wood' ? 0.1 : 0.25;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * rw * scale, uv.getY(i) * rd * scale);
    }
    const mat =
      r.floorType === 'tile'
        ? tileFloorMat
        : r.floorType === 'stone'
          ? stoneFloorMat
          : woodFloorMat;
    const mesh = new THREE.Mesh(floorGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set((r.minX + r.maxX) / 2, 0, (r.minZ + r.maxZ) / 2);
    mesh.receiveShadow = !lowPerf;
    g0.add(mesh);
  }

  // Foyer vintage rug (slightly offset above floor to prevent Z-fighting)
  const rugGeo = trackGeo(new THREE.PlaneGeometry(4.4, 6.2));
  const rugMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.rug,
      roughness: 0.95,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const rugMesh = new THREE.Mesh(rugGeo, rugMat);
  rugMesh.rotation.x = -Math.PI / 2;
  rugMesh.position.set(0, 0.022, 6.8);
  rugMesh.receiveShadow = !lowPerf;
  g0.add(rugMesh);

  // 2. Ceiling
  const ceilGeo = trackGeo(new THREE.PlaneGeometry(HOUSE_HALF_W * 2 + 1, HOUSE_HALF_D * 2 + 1));
  const ceilMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.ceiling,
      roughness: 0.94,
      metalness: 0.0,
    }),
  );
  const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
  ceilMesh.rotation.x = Math.PI / 2;
  ceilMesh.position.set(0, WALL_HEIGHT, 0);
  g0.add(ceilMesh);

  // Exposed wooden ceiling beams across central corridor & foyer (InstancedMesh)
  const beamGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.26, 4.0));
  const centralBeamXs: number[] = [];
  for (let bx = -14; bx <= 14; bx += 4) centralBeamXs.push(bx);
  const centralBeams = new THREE.InstancedMesh(beamGeo, trimMat, centralBeamXs.length);
  const tmpM = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpScale = new THREE.Vector3();
  for (let i = 0; i < centralBeamXs.length; i++) {
    tmpM.makeTranslation(centralBeamXs[i], WALL_HEIGHT - 0.13, -2);
    centralBeams.setMatrixAt(i, tmpM);
  }
  centralBeams.instanceMatrix.needsUpdate = true;
  g0.add(centralBeams);

  const foyerBeamGeo = trackGeo(new THREE.BoxGeometry(12.0, 0.24, 0.26));
  const foyerBeamZs: number[] = [];
  for (let bz = 2; bz <= 12; bz += 3.5) foyerBeamZs.push(bz);
  const foyerBeams = new THREE.InstancedMesh(foyerBeamGeo, trimMat, foyerBeamZs.length);
  for (let i = 0; i < foyerBeamZs.length; i++) {
    tmpM.makeTranslation(0, WALL_HEIGHT - 0.12, foyerBeamZs[i]);
    foyerBeams.setMatrixAt(i, tmpM);
  }
  foyerBeams.instanceMatrix.needsUpdate = true;
  g0.add(foyerBeams);

  // 3. Walls sharing a single plaster material & texture pair (UVs scaled per segment)
  const sharedWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.plasterWall,
      bumpMap: textures.plasterWallBump,
      bumpScale: 0.025,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  const crownMatrices: THREE.Matrix4[] = [];
  for (const w of WALLS) {
    const dx = w.x2 - w.x1;
    const dz = w.z2 - w.z1;
    const len = Math.hypot(dx, dz);
    const cx = (w.x1 + w.x2) / 2;
    const cz = (w.z1 + w.z2) / 2;
    const vertical = Math.abs(dz) > Math.abs(dx);
    const repeatX = Math.max(1, len / 3.2);

    const geo = trackGeo(new THREE.BoxGeometry(len, w.height, w.thickness));
    const uv = geo.attributes.uv;
    const norm = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(norm.getZ(i)) > 0.5) {
        uv.setX(i, uv.getX(i) * repeatX);
      }
    }
    const mesh = new THREE.Mesh(geo, sharedWallMat);
    mesh.position.set(cx, w.height / 2, cz);
    if (vertical) mesh.rotation.y = Math.PI / 2;
    mesh.receiveShadow = !lowPerf;
    mesh.castShadow = false;
    g0.add(mesh);

    // Queue upper crown molding trim for single InstancedMesh draw call
    tmpPos.set(cx, w.height - 0.07, cz);
    tmpEuler.set(0, vertical ? Math.PI / 2 : 0, 0);
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(len, 0.14, w.thickness + 0.08);
    crownMatrices.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));
  }
  if (crownMatrices.length > 0) {
    const crownMesh = new THREE.InstancedMesh(
      trackGeo(new THREE.BoxGeometry(1, 1, 1)),
      trimMat,
      crownMatrices.length,
    );
    for (let i = 0; i < crownMatrices.length; i++) crownMesh.setMatrixAt(i, crownMatrices[i]);
    crownMesh.instanceMatrix.needsUpdate = true;
    g0.add(crownMesh);
  }

  // Door headers & archway lintels
  const headerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b3d37,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  for (const h of DOOR_HEADERS) {
    const dx = h.x2 - h.x1;
    const dz = h.z2 - h.z1;
    const len = Math.hypot(dx, dz) + 0.04;
    const ht = h.topY - h.bottomY;
    const geo = trackGeo(new THREE.BoxGeometry(len, ht, h.thickness));
    const mesh = new THREE.Mesh(geo, headerMat);
    mesh.position.set((h.x1 + h.x2) / 2, h.bottomY + ht / 2, (h.z1 + h.z2) / 2);
    if (Math.abs(dz) > Math.abs(dx)) {
      mesh.rotation.y = Math.PI / 2;
    }
    g0.add(mesh);
  }

  // Wide Foyer-to-Corridor archway wooden pillars
  const archPostGeo = trackGeo(new THREE.BoxGeometry(0.24, 2.75, 0.46));
  const archLintelGeo = trackGeo(new THREE.BoxGeometry(3.48, 0.22, 0.48));
  for (const px of [-1.5, 1.5]) {
    const post = new THREE.Mesh(archPostGeo, trimMat);
    post.position.set(px, 2.75 / 2, 0);
    g0.add(post);
  }
  const archLintel = new THREE.Mesh(archLintelGeo, trimMat);
  archLintel.position.set(0, 2.75, 0);
  g0.add(archLintel);

  // 4. Interactive Hinged Wooden Doors
  const doors = new Map<string, DoorRig>();
  const leafGeo = trackGeo(new THREE.BoxGeometry(1.54, DOOR_HEIGHT - 0.06, 0.09));
  const knobGeo = trackGeo(new THREE.SphereGeometry(0.045, 10, 8));
  const backplateGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.2, 0.018));
  const framePostGeo = trackGeo(new THREE.BoxGeometry(0.11, DOOR_HEIGHT, 0.44));
  const frameTopGeo = trackGeo(new THREE.BoxGeometry(1.74, 0.12, 0.44));

  for (const d of DOORS) {
    const frameGroup = new THREE.Group();
    frameGroup.position.set(d.x, 0, d.z);
    if (d.axis === 'z') {
      frameGroup.rotation.y = Math.PI / 2;
    }

    // Door casing
    const postL = new THREE.Mesh(framePostGeo, trimMat);
    postL.position.set(-d.width / 2, DOOR_HEIGHT / 2, 0);
    const postR = new THREE.Mesh(framePostGeo, trimMat);
    postR.position.set(d.width / 2, DOOR_HEIGHT / 2, 0);
    const topBar = new THREE.Mesh(frameTopGeo, trimMat);
    topBar.position.set(0, DOOR_HEIGHT, 0);
    frameGroup.add(postL, postR, topBar);

    // Hinge pivot at left or right side of frame
    const pivot = new THREE.Group();
    const hingeOffset = (d.width / 2 - 0.03) * d.hingeSide;
    pivot.position.set(hingeOffset, 0, 0);

    const leaf = new THREE.Mesh(leafGeo, doorMat);
    const dir = -d.hingeSide;
    leaf.position.set(dir * (1.54 / 2), (DOOR_HEIGHT - 0.06) / 2 + 0.02, 0);
    leaf.castShadow = !lowPerf;
    leaf.receiveShadow = !lowPerf;

    // Brass handles both sides
    const handleX = dir * 1.32;
    const plateF = new THREE.Mesh(backplateGeo, brassMat);
    plateF.position.set(handleX, 1.02, 0.052);
    const knobF = new THREE.Mesh(knobGeo, brassMat);
    knobF.position.set(handleX, 1.02, 0.095);
    const plateB = new THREE.Mesh(backplateGeo, brassMat);
    plateB.position.set(handleX, 1.02, -0.052);
    const knobB = new THREE.Mesh(knobGeo, brassMat);
    knobB.position.set(handleX, 1.02, -0.095);

    pivot.add(leaf, plateF, knobF, plateB, knobB);
    frameGroup.add(pivot);
    g0.add(frameGroup);

    doors.set(d.id, {
      def: d,
      pivot,
      targetAngle: 0,
      currentAngle: 0,
    });
  }

  // 5. Locked Exit Door (South Wall of Main Foyer)
  const exitGroup = new THREE.Group();
  exitGroup.position.set(EXIT_DOOR.x, 0, EXIT_DOOR.z - 0.22);
  const exitFramePostGeo = trackGeo(new THREE.BoxGeometry(0.18, EXIT_DOOR.height + 0.1, 0.26));
  const exitFrameTopGeo = trackGeo(new THREE.BoxGeometry(EXIT_DOOR.width + 0.36, 0.2, 0.28));
  const exitPostL = new THREE.Mesh(exitFramePostGeo, rustedIronMat);
  exitPostL.position.set(-EXIT_DOOR.width / 2 - 0.06, EXIT_DOOR.height / 2, 0);
  const exitPostR = new THREE.Mesh(exitFramePostGeo, rustedIronMat);
  exitPostR.position.set(EXIT_DOOR.width / 2 + 0.06, EXIT_DOOR.height / 2, 0);
  const exitTop = new THREE.Mesh(exitFrameTopGeo, rustedIronMat);
  exitTop.position.set(0, EXIT_DOOR.height + 0.05, 0);

  const exitLeafGeo = trackGeo(new THREE.BoxGeometry(EXIT_DOOR.width / 2 - 0.03, EXIT_DOOR.height, 0.14));
  const exitLeafL = new THREE.Mesh(exitLeafGeo, darkWoodMat);
  exitLeafL.position.set(-EXIT_DOOR.width / 4, EXIT_DOOR.height / 2, 0);
  const exitLeafR = new THREE.Mesh(exitLeafGeo, darkWoodMat);
  exitLeafR.position.set(EXIT_DOOR.width / 4, EXIT_DOOR.height / 2, 0);

  // Heavy iron locking bar & padlock
  const barGeo = trackGeo(new THREE.BoxGeometry(EXIT_DOOR.width - 0.15, 0.12, 0.08));
  const bar = new THREE.Mesh(barGeo, rustedIronMat);
  bar.position.set(0, 1.18, -0.11);
  const lockBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.28, 0.1)), brassMat);
  lockBody.position.set(0, 1.06, -0.15);
  const lockShackle = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.08, 0.025, 8, 16, Math.PI)),
    rustedIronMat,
  );
  lockShackle.position.set(0, 1.2, -0.15);

  // Glowing red Exit Sign above door
  const signGeo = trackGeo(new THREE.BoxGeometry(1.45, 0.44, 0.12));
  const signMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.exitSign,
      emissive: new THREE.Color(0x9b2222),
      emissiveMap: textures.exitSign,
      emissiveIntensity: 1.45,
      roughness: 0.4,
    }),
  );
  const signMesh = new THREE.Mesh(signGeo, signMat);
  signMesh.position.set(0, EXIT_DOOR.height + 0.48, -0.05);
  // Rotate so the Arabic text faces -Z (into the foyer)
  signMesh.rotation.y = Math.PI;

  const exitLight = new THREE.PointLight(0xb83030, 3.8, 9, 1.8);
  exitLight.position.set(0, EXIT_DOOR.height + 0.35, -0.65);

  exitGroup.add(
    exitPostL,
    exitPostR,
    exitTop,
    exitLeafL,
    exitLeafR,
    bar,
    lockBody,
    lockShackle,
    signMesh,
    exitLight,
  );
  g0.add(exitGroup);

  // 6. Hiding Wardrobes (7 interactive slatted cabinets)
  const wardrobes = new Map<string, WardrobeRig>();
  for (const w of WARDROBES) {
    const wg = new THREE.Group();
    wg.position.set(w.x, 0, w.z);
    // Align local -Z as front opening direction (matching facingYaw camera convention)
    wg.rotation.y = w.facingYaw;

    const h = 2.38;
    const panelThick = 0.08;
    const backGeo = trackGeo(new THREE.BoxGeometry(w.width, h, panelThick));
    const sideGeo = trackGeo(new THREE.BoxGeometry(panelThick, h, w.depth));
    const topGeo = trackGeo(new THREE.BoxGeometry(w.width + 0.16, 0.14, w.depth + 0.12));
    const baseGeo = trackGeo(new THREE.BoxGeometry(w.width + 0.1, 0.14, w.depth + 0.08));

    const back = new THREE.Mesh(backGeo, darkWoodMat);
    back.position.set(0, h / 2, w.depth / 2 - panelThick / 2);

    const sideL = new THREE.Mesh(sideGeo, darkWoodMat);
    sideL.position.set(-w.width / 2 + panelThick / 2, h / 2, 0);
    const sideR = new THREE.Mesh(sideGeo, darkWoodMat);
    sideR.position.set(w.width / 2 - panelThick / 2, h / 2, 0);

    const top = new THREE.Mesh(topGeo, trimMat);
    top.position.set(0, h + 0.05, 0);
    const base = new THREE.Mesh(baseGeo, trimMat);
    base.position.set(0, 0.07, 0);

    // Hinged slatted double doors on local -Z face
    const doorW = (w.width - panelThick * 2) / 2 - 0.01;
    const doorH = h - 0.18;
    const wDoorGeo = trackGeo(new THREE.BoxGeometry(doorW, doorH, 0.06));
    const wKnobGeo = trackGeo(new THREE.SphereGeometry(0.032, 8, 8));

    const leftPivot = new THREE.Group();
    leftPivot.position.set(-w.width / 2 + panelThick, 0.14, -w.depth / 2 + 0.03);
    const leftMesh = new THREE.Mesh(wDoorGeo, wardrobeMat);
    leftMesh.position.set(doorW / 2, doorH / 2, 0);
    const leftKnob = new THREE.Mesh(wKnobGeo, brassMat);
    leftKnob.position.set(doorW - 0.1, doorH * 0.48, -0.055);
    leftPivot.add(leftMesh, leftKnob);

    const rightPivot = new THREE.Group();
    rightPivot.position.set(w.width / 2 - panelThick, 0.14, -w.depth / 2 + 0.03);
    const rightMesh = new THREE.Mesh(wDoorGeo, wardrobeMat);
    rightMesh.position.set(-doorW / 2, doorH / 2, 0);
    const rightKnob = new THREE.Mesh(wKnobGeo, brassMat);
    rightKnob.position.set(-doorW + 0.1, doorH * 0.48, -0.055);
    rightPivot.add(rightMesh, rightKnob);

    wg.add(back, sideL, sideR, top, base, leftPivot, rightPivot);
    g0.add(wg);

    wardrobes.set(w.id, {
      def: w,
      group: wg,
      leftDoor: leftPivot,
      rightDoor: rightPivot,
      occupied: false,
      doorAngle: 0,
      swingTimer: 0,
    });
  }

  // 7. Composite Procedural Furniture (books batched into a single InstancedMesh)
  const bookPalette = [0x4a2926, 0x2a3b33, 0x3b3525, 0x293242, 0x524234];
  const bookMatrices: THREE.Matrix4[] = [];
  const bookColors: THREE.Color[] = [];

  const addFurniture = (
    f: FurnitureDef,
    targetGroup: THREE.Group,
    baseY: number,
    outBookMatrices: THREE.Matrix4[],
    outBookColors: THREE.Color[],
  ) => {
    const fg = new THREE.Group();
    fg.position.set(f.x, baseY, f.z);
    fg.rotation.y = f.rotationY;

    switch (f.kind) {
      case 'bed': {
        const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(f.w, 0.28, f.d)), darkWoodMat);
        frame.position.y = 0.28;
        const head = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(f.w + 0.08, 1.15, 0.14)), trimMat);
        head.position.set(0, 0.58, -f.d / 2 + 0.07);
        const foot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(f.w + 0.06, 0.65, 0.12)), trimMat);
        foot.position.set(0, 0.32, f.d / 2 - 0.06);
        const mattress = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(f.w - 0.16, 0.24, f.d - 0.26)),
          mattressMat,
        );
        mattress.position.y = 0.52;
        const blanket = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(f.w - 0.12, 0.2, f.d * 0.58)),
          fabricMat,
        );
        blanket.position.set(0, 0.56, 0.34);
        const pillow = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.85, 0.14, 0.45)),
          mattressMat,
        );
        pillow.position.set(-0.35, 0.69, -f.d / 2 + 0.45);
        pillow.rotation.y = 0.08;
        fg.add(frame, head, foot, mattress, blanket, pillow);
        break;
      }

      case 'bookshelf': {
        const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(f.w, f.h, 0.06)), trimMat);
        back.position.set(0, f.h / 2, -f.d / 2 + 0.03);
        const sideL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, f.h, f.d)), darkWoodMat);
        sideL.position.set(-f.w / 2 + 0.04, f.h / 2, 0);
        const sideR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, f.h, f.d)), darkWoodMat);
        sideR.position.set(f.w / 2 - 0.04, f.h / 2, 0);
        fg.add(back, sideL, sideR);

        const shelfGeo = trackGeo(new THREE.BoxGeometry(f.w - 0.12, 0.06, f.d - 0.05));
        const fQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, f.rotationY, 0));
        const localPos = new THREE.Vector3();
        const localQuat = new THREE.Quaternion();
        const localEuler = new THREE.Euler();
        for (let s = 0; s < 5; s++) {
          const sy = 0.14 + s * 0.55;
          const shelf = new THREE.Mesh(shelfGeo, agedWoodMat);
          shelf.position.y = sy;
          fg.add(shelf);
          if (s < 4) {
            for (let b = 0; b < 5; b++) {
              const bh = 0.28 + ((s * 7 + b * 3) % 4) * 0.04;
              const bw = 0.08 + ((b + s) % 3) * 0.025;
              localPos.set(-f.w / 2 + 0.25 + b * 0.34, sy + 0.03 + bh / 2, 0.05);
              localPos.applyQuaternion(fQuat);
              localPos.x += f.x;
              localPos.y += baseY;
              localPos.z += f.z;
              localEuler.set(0, 0, b === 3 && s === 1 ? 0.22 : 0);
              localQuat.copy(fQuat).multiply(tmpQuat.setFromEuler(localEuler));
              tmpScale.set(bw, bh, 0.28);
              outBookMatrices.push(new THREE.Matrix4().compose(localPos, localQuat, tmpScale));
              outBookColors.push(new THREE.Color(bookPalette[(s + b) % bookPalette.length]));
            }
          }
        }
        break;
      }

      case 'diningTable':
      case 'table':
      case 'desk':
      case 'consoleTable':
      case 'coffeeTable': {
        const topThick = 0.08;
        const top = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(f.w, topThick, f.d)),
          f.kind === 'coffeeTable' ? agedWoodMat : darkWoodMat,
        );
        top.position.y = f.h - topThick / 2;
        fg.add(top);

        const lh = f.h - topThick;
        const scaledLeg = trackGeo(new THREE.BoxGeometry(0.08, lh, 0.08));
        const ox = f.w / 2 - 0.12;
        const oz = f.d / 2 - 0.12;
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const leg = new THREE.Mesh(scaledLeg, trimMat);
            leg.position.set(sx * ox, lh / 2, sz * oz);
            fg.add(leg);
          }
        }
        if (f.kind === 'diningTable') {
          // Brass candlesticks on table
          for (const cx of [-0.65, 0.65]) {
            const base = new THREE.Mesh(
              trackGeo(new THREE.CylinderGeometry(0.04, 0.08, 0.24, 10)),
              brassMat,
            );
            base.position.set(cx, f.h + 0.12, 0);
            const wax = new THREE.Mesh(
              trackGeo(new THREE.CylinderGeometry(0.02, 0.022, 0.16, 8)),
              mattressMat,
            );
            wax.position.set(cx, f.h + 0.3, 0);
            fg.add(base, wax);
          }
        }
        break;
      }

      case 'chair': {
        const seat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.06, 0.48)), agedWoodMat);
        seat.position.y = 0.45;
        const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.46, 0.06)), darkWoodMat);
        back.position.set(0, 0.71, -0.21);
        const cLeg = trackGeo(new THREE.BoxGeometry(0.055, 0.45, 0.055));
        for (const sx of [-0.19, 0.19]) {
          for (const sz of [-0.19, 0.19]) {
            const l = new THREE.Mesh(cLeg, trimMat);
            l.position.set(sx, 0.225, sz);
            fg.add(l);
          }
        }
        fg.add(seat, back);
        break;
      }

      case 'counter': {
        const body = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(f.w, f.h - 0.08, f.d)),
          darkWoodMat,
        );
        body.position.y = (f.h - 0.08) / 2;
        const slab = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(f.w + 0.06, 0.08, f.d + 0.06)),
          trackMat(new THREE.MeshStandardMaterial({ color: 0x52524e, roughness: 0.58 })),
        );
        slab.position.y = f.h - 0.04;
        fg.add(body, slab);
        break;
      }

      case 'stove': {
        const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(f.w, f.h, f.d)), rustedIronMat);
        body.position.y = f.h / 2;
        const burnerGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.12, 0.04, 12));
        for (const sx of [-0.2, 0.2]) {
          for (const sz of [-0.22, 0.22]) {
            const b = new THREE.Mesh(burnerGeo, trimMat);
            b.position.set(sx, f.h + 0.02, sz);
            fg.add(b);
          }
        }
        const backPlate = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.08, 0.35, f.d)),
          rustedIronMat,
        );
        backPlate.position.set(-f.w / 2 + 0.04, f.h + 0.17, 0);
        fg.add(body, backPlate);
        break;
      }

      case 'crates': {
        const c1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.85, 0.78, 0.85)), agedWoodMat);
        c1.position.set(-0.22, 0.39, 0.05);
        const c2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.62, 0.68)), darkWoodMat);
        c2.position.set(0.28, 0.31, -0.15);
        c2.rotation.y = 0.25;
        const c3 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.54, 0.56)), agedWoodMat);
        c3.position.set(-0.18, 0.78 + 0.27, 0.02);
        c3.rotation.y = -0.3;
        fg.add(c1, c2, c3);
        break;
      }

      case 'rack': {
        for (const sx of [-f.w / 2 + 0.05, f.w / 2 - 0.05]) {
          for (const sz of [-f.d / 2 + 0.05, f.d / 2 - 0.05]) {
            const post = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(0.07, f.h, 0.07)),
              rustedIronMat,
            );
            post.position.set(sx, f.h / 2, sz);
            fg.add(post);
          }
        }
        const shelfGeo = trackGeo(new THREE.BoxGeometry(f.w, 0.05, f.d));
        for (let i = 0; i < 4; i++) {
          const s = new THREE.Mesh(shelfGeo, agedWoodMat);
          s.position.y = 0.3 + i * 0.6;
          fg.add(s);
        }
        break;
      }

      case 'sofa': {
        const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(f.w, 0.42, f.d)), fabricMat);
        base.position.y = 0.21;
        const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(f.w, 0.55, 0.22)), fabricMat);
        back.position.set(0, 0.66, -f.d / 2 + 0.11);
        const armL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.35, f.d)), fabricMat);
        armL.position.set(-f.w / 2 + 0.11, 0.54, 0);
        const armR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.35, f.d)), fabricMat);
        armR.position.set(f.w / 2 - 0.11, 0.54, 0);
        fg.add(base, back, armL, armR);
        break;
      }

      case 'grandfatherClock': {
        const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.45, 0.62)), trimMat);
        base.position.y = 0.225;
        const trunk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 1.35, 0.46)), darkWoodMat);
        trunk.position.y = 0.45 + 0.675;
        const head = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.64, 0.65, 0.56)), trimMat);
        head.position.y = 1.8 + 0.325;
        const dial = new THREE.Mesh(
          trackGeo(new THREE.CircleGeometry(0.21, 20)),
          trackMat(new THREE.MeshStandardMaterial({ color: 0xbfb499, roughness: 0.7 })),
        );
        dial.position.set(0, 2.13, 0.29);
        const pendRod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.02, 0.75, 0.02)), brassMat);
        pendRod.position.set(0, 1.15, 0.24);
        const pendBob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 14)), brassMat);
        pendBob.rotation.x = Math.PI / 2;
        pendBob.position.set(0, 0.78, 0.24);
        fg.add(base, trunk, head, dial, pendRod, pendBob);
        break;
      }

      case 'cabinet':
      case 'nightstand': {
        const body = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(f.w, f.h - 0.14, f.d)),
          darkWoodMat,
        );
        body.position.y = (f.h - 0.14) / 2 + 0.1;
        const top = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(f.w + 0.08, 0.06, f.d + 0.08)),
          trimMat,
        );
        top.position.y = f.h - 0.03;
        const knob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.028, 8, 8)), brassMat);
        knob.position.set(0, f.h * 0.55, f.d / 2 + 0.03);
        fg.add(body, top, knob);
        break;
      }
    }

    targetGroup.add(fg);
  };

  for (const f of FURNITURE) {
    addFurniture(f, g0, 0, bookMatrices, bookColors);
  }

  if (bookMatrices.length > 0) {
    const bookGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const bookMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
    const booksMesh = new THREE.InstancedMesh(bookGeo, bookMat, bookMatrices.length);
    for (let i = 0; i < bookMatrices.length; i++) {
      booksMesh.setMatrixAt(i, bookMatrices[i]);
      booksMesh.setColorAt(i, bookColors[i]);
    }
    booksMesh.instanceMatrix.needsUpdate = true;
    if (booksMesh.instanceColor) booksMesh.instanceColor.needsUpdate = true;
    g0.add(booksMesh);
  }

  // Subtle decorative framed paintings on key walls
  const frameOuterGeo = trackGeo(new THREE.BoxGeometry(1.18, 0.88, 0.06));
  const canvasInnerGeo = trackGeo(new THREE.PlaneGeometry(1.0, 0.7));
  const paintingPositions: Array<{ x: number; y: number; z: number; ry: number; color: number }> = [
    { x: -3.2, y: 1.9, z: 13.78, ry: Math.PI, color: 0x262120 },
    { x: 3.2, y: 1.9, z: 13.78, ry: Math.PI, color: 0x1d2326 },
    { x: -4.5, y: 1.95, z: -3.78, ry: 0, color: 0x241f1b },
    { x: 4.5, y: 1.95, z: -3.78, ry: 0, color: 0x212420 },
  ];
  for (const p of paintingPositions) {
    const pg = new THREE.Group();
    pg.position.set(p.x, p.y, p.z);
    pg.rotation.y = p.ry;
    const frame = new THREE.Mesh(frameOuterGeo, trimMat);
    const art = new THREE.Mesh(
      canvasInnerGeo,
      trackMat(new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.9 })),
    );
    art.position.z = 0.035;
    pg.add(frame, art);
    pg.rotation.z = p.x < 0 ? -0.04 : 0.03; // Slightly crooked abandoned look
    g0.add(pg);
  }

  // 7b. Framed Portrait of Friend on North Foyer Wall (eye level, exact cropped aspect ratio)
  const friendTex = new THREE.TextureLoader().load('/images/friend.jpg');
  friendTex.colorSpace = THREE.SRGBColorSpace;
  friendTex.anisotropy = isMobile ? 2 : 4;
  friendTex.minFilter = THREE.LinearMipmapLinearFilter;
  friendTex.magFilter = THREE.LinearFilter;
  ownedTextures.push(friendTex);

  const portraitGroup = new THREE.Group();
  // Mounted flush on south face of wall h-c-3 (x=1.5..10.2, z=0, thick=0.36 -> inner face z=0.18)
  portraitGroup.position.set(3.1, 1.62, 0.215);

  const photoH = 1.12;
  const photoW = photoH * (672 / 1455); // Exact aspect ratio of cropped friend.jpg (~0.517m x 1.12m)
  const innerLip = 0.022;
  const barW = 0.072;
  const barD = 0.068;

  // Solid wooden backing
  const backing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(photoW + innerLip * 2 + barW, photoH + innerLip * 2 + barW, 0.024)),
    trimMat,
  );
  backing.position.z = -0.012;

  // Portrait canvas (soft matte response so flashlight & lamp never wash out facial features)
  const portraitMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: friendTex,
      roughness: 0.78,
      metalness: 0.02,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: friendTex,
      emissiveIntensity: 0.08,
    }),
  );
  const portraitMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(photoW, photoH)), portraitMat);
  portraitMesh.position.z = 0.008;

  // 4 thin inner antique brass liner strips around the photo edge
  const linerTopGeo = trackGeo(new THREE.BoxGeometry(photoW + innerLip * 2, innerLip, 0.026));
  const linerSideGeo = trackGeo(new THREE.BoxGeometry(innerLip, photoH, 0.026));
  const linerTop = new THREE.Mesh(linerTopGeo, brassMat);
  linerTop.position.set(0, photoH / 2 + innerLip / 2, 0.018);
  const linerBot = new THREE.Mesh(linerTopGeo, brassMat);
  linerBot.position.set(0, -photoH / 2 - innerLip / 2, 0.018);
  const linerL = new THREE.Mesh(linerSideGeo, brassMat);
  linerL.position.set(-photoW / 2 - innerLip / 2, 0, 0.018);
  const linerR = new THREE.Mesh(linerSideGeo, brassMat);
  linerR.position.set(photoW / 2 + innerLip / 2, 0, 0.018);

  // 4 layered old aged wood outer frame bars
  const outerW = photoW + innerLip * 2 + barW * 2;
  const outerH = photoH + innerLip * 2;
  const picFrameTopGeo = trackGeo(new THREE.BoxGeometry(outerW, barW, barD));
  const picFrameSideGeo = trackGeo(new THREE.BoxGeometry(barW, outerH, barD));
  const fTop = new THREE.Mesh(picFrameTopGeo, darkWoodMat);
  fTop.position.set(0, outerH / 2 + barW / 2, 0.028);
  const fBot = new THREE.Mesh(picFrameTopGeo, darkWoodMat);
  fBot.position.set(0, -outerH / 2 - barW / 2, 0.028);
  const fLeft = new THREE.Mesh(picFrameSideGeo, agedWoodMat);
  fLeft.position.set(-outerW / 2 + barW / 2, 0, 0.028);
  const fRight = new THREE.Mesh(picFrameSideGeo, agedWoodMat);
  fRight.position.set(outerW / 2 - barW / 2, 0, 0.028);

  // Classic brass picture lamp mounted above frame with soft warm glow
  const lampY = outerH / 2 + barW + 0.095;
  const shadeGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.036, 0.34, 12, 1, false));
  const shade = new THREE.Mesh(shadeGeo, brassMat);
  shade.rotation.z = Math.PI / 2;
  shade.position.set(0, lampY, 0.16);

  const armPipeGeo = trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.18, 8));
  const armL = new THREE.Mesh(armPipeGeo, brassMat);
  armL.rotation.x = Math.PI / 2;
  armL.position.set(-0.11, lampY, 0.07);
  const armR = new THREE.Mesh(armPipeGeo, brassMat);
  armR.rotation.x = Math.PI / 2;
  armR.position.set(0.11, lampY, 0.07);

  const lampBulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffdfad,
      emissive: new THREE.Color(0xffc778),
      emissiveIntensity: 1.5,
      roughness: 0.25,
    }),
  );
  const lampStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 0.012, 0.022)), lampBulbMat);
  lampStrip.position.set(0, lampY - 0.022, 0.155);

  const pictureLight = new THREE.PointLight(0xffd7a0, 1.9, 4.4, 1.9);
  pictureLight.position.set(0, lampY - 0.1, 0.38);

  portraitGroup.add(
    backing,
    portraitMesh,
    linerTop,
    linerBot,
    linerL,
    linerR,
    fTop,
    fBot,
    fLeft,
    fRight,
    shade,
    armL,
    armR,
    lampStrip,
    pictureLight,
  );
  g0.add(portraitGroup);

  // 8. Dim Flickering Wall Sconces
  const sconces: SconceRig[] = [];
  const plateGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 10));
  const armGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 8));
  const bulbGeo = trackGeo(new THREE.SphereGeometry(0.065, 10, 8));

  WALL_SCONCES.forEach((sc, idx) => {
    const sg = new THREE.Group();
    sg.position.set(sc.x, sc.y, sc.z);
    const yaw = Math.atan2(sc.nx, sc.nz);
    sg.rotation.y = yaw;

    const plate = new THREE.Mesh(plateGeo, brassMat);
    plate.rotation.x = Math.PI / 2;
    const arm = new THREE.Mesh(armGeo, brassMat);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(0, -0.02, 0.12);

    const bulbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: sc.color,
        emissive: new THREE.Color(sc.color),
        emissiveIntensity: 1.8,
        roughness: 0.25,
      }),
    );
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.set(0, 0.06, 0.2);

    const light = new THREE.PointLight(sc.color, sc.intensity, sc.distance, 1.85);
    light.position.set(0, 0.08, 0.42);
    sg.add(plate, arm, bulb, light);
    g0.add(sg);

    sconces.push({
      light,
      bulbMat,
      baseIntensity: sc.intensity,
      flickerSpeed: sc.flickerSpeed,
      phase: idx * 2.17,
    });
  });

  // ============================================================
  // 9b. Multi-floor Stair Flights (InstancedMesh treads) & Upper Floors 1..3
  // ============================================================
  const makeFloorPlaque = (label: string): THREE.Mesh => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#1b1410';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#a68249';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 56);
    ctx.fillStyle = '#f3e7cf';
    ctx.font = 'bold 26px Tajawal, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 33);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    ownedTextures.push(tex);
    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: tex,
        emissive: new THREE.Color(0x3a2a14),
        emissiveMap: tex,
        emissiveIntensity: 0.45,
        roughness: 0.65,
      }),
    );
    return new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.3, 0.05)), mat);
  };

  const addStairFlight = (parent: THREE.Group, f: StairFlightDef) => {
    const stairGroup = new THREE.Group();
    const width = f.maxX - f.minX;
    const cx = (f.minX + f.maxX) / 2;
    const run = f.zBottom - f.zTop;
    const rise = f.yTop - f.yBottom;
    const steps = 16;
    const treadD = run / steps;
    const stepH = rise / steps;

    // 16 instanced wooden steps
    const stepGeo = trackGeo(new THREE.BoxGeometry(width, stepH, treadD + 0.04));
    const stepMesh = new THREE.InstancedMesh(stepGeo, agedWoodMat, steps);
    for (let i = 0; i < steps; i++) {
      const sy = f.yBottom + (i + 0.5) * stepH;
      const sz = f.zBottom - (i + 0.5) * treadD;
      tmpM.makeTranslation(cx, sy, sz);
      stepMesh.setMatrixAt(i, tmpM);
    }
    stepMesh.instanceMatrix.needsUpdate = true;
    stepMesh.receiveShadow = !lowPerf;
    stairGroup.add(stepMesh);

    // Side sloped stringer beams + handrails
    const slopeLen = Math.hypot(run, rise);
    const slopeAngle = Math.atan2(rise, run);
    const stringerGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.28, slopeLen + 0.2));
    const railGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.07, slopeLen + 0.2));
    const postGeo = trackGeo(new THREE.BoxGeometry(0.09, 1.05, 0.09));

    for (const sx of [f.minX - 0.04, f.maxX + 0.04]) {
      const str = new THREE.Mesh(stringerGeo, darkWoodMat);
      str.position.set(sx, (f.yBottom + f.yTop) / 2 - 0.08, (f.zBottom + f.zTop) / 2);
      str.rotation.x = slopeAngle;
      stairGroup.add(str);

      const rail = new THREE.Mesh(railGeo, trimMat);
      rail.position.set(sx, (f.yBottom + f.yTop) / 2 + 0.95, (f.zBottom + f.zTop) / 2);
      rail.rotation.x = slopeAngle;
      stairGroup.add(rail);

      for (let p = 0; p <= 4; p++) {
        const t = p / 4;
        const post = new THREE.Mesh(postGeo, trimMat);
        post.position.set(
          sx,
          f.yBottom + t * rise + 0.48,
          f.zBottom - t * run,
        );
        stairGroup.add(post);
      }
    }

    // Subtle brass threshold strip at entry & exit so players spot stairs in dim light
    const stripGeo = trackGeo(new THREE.BoxGeometry(width * 0.9, 0.025, 0.14));
    const entryStrip = new THREE.Mesh(stripGeo, brassMat);
    entryStrip.position.set(cx, f.yBottom + 0.015, f.zBottom + 0.08);
    const exitStrip = new THREE.Mesh(stripGeo, brassMat);
    exitStrip.position.set(cx, f.yTop + 0.015, f.zTop - 0.08);
    stairGroup.add(entryStrip, exitStrip);

    // North-end under-stair spandrel rail marker on fromFloor
    const spandrel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(width + 0.16, 1.0, 0.12)),
      darkWoodMat,
    );
    spandrel.position.set(cx, f.yBottom + 0.5, f.zTop - 0.06);
    stairGroup.add(spandrel);

    parent.add(stairGroup);
  };

  // Attach ascending flight 0 -> 1 onto Ground Floor group
  const flight01 = HOUSE_STAIRS.find((f) => f.fromFloor === 0);
  if (flight01) addStairFlight(g0, flight01);

  const plaque0 = makeFloorPlaque(HOUSE_FLOOR_LABELS_AR[0]);
  plaque0.position.set(5.79, 2.2, 8.6);
  plaque0.rotation.y = -Math.PI / 2;
  g0.add(plaque0);

  const addFloorSlabRect = (
    parent: THREE.Group,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    y: number,
    mat: THREE.Material,
  ) => {
    const rw = maxX - minX;
    const rd = maxZ - minZ;
    if (rw <= 0.05 || rd <= 0.05) return;
    const geo = trackGeo(new THREE.BoxGeometry(rw, 0.2, rd));
    const uv = geo.attributes.uv;
    const norm = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(norm.getY(i)) > 0.5) {
        uv.setXY(i, uv.getX(i) * rw * 0.12, uv.getY(i) * rd * 0.12);
      }
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set((minX + maxX) / 2, y - 0.1, (minZ + maxZ) / 2);
    mesh.receiveShadow = !lowPerf;
    parent.add(mesh);
  };

  const railMat = trimMat;
  for (let floorIdx = 1; floorIdx < HOUSE_NUM_FLOORS; floorIdx++) {
    const fg = floorGroups[floorIdx];
    const baseY = getHouseFloorY(floorIdx);
    const slabMat = floorIdx === 3 ? agedWoodMat : woodFloorMat;
    const cutout = getStairCutoutForFloor(floorIdx);

    if (cutout) {
      addFloorSlabRect(fg, -HOUSE_HALF_W, cutout.minX, -HOUSE_HALF_D, HOUSE_HALF_D, baseY, slabMat);
      addFloorSlabRect(fg, cutout.maxX, HOUSE_HALF_W, -HOUSE_HALF_D, HOUSE_HALF_D, baseY, slabMat);
      addFloorSlabRect(fg, cutout.minX, cutout.maxX, -HOUSE_HALF_D, cutout.minZ, baseY, slabMat);
      addFloorSlabRect(fg, cutout.minX, cutout.maxX, cutout.maxZ, HOUSE_HALF_D, baseY, slabMat);

      // Guardrails around stairwell cutout on E, W, and S (North edge open to walk down)
      const cutW = cutout.maxX - cutout.minX;
      const cutD = cutout.maxZ - cutout.minZ;
      const railH = 1.0;
      const sideRailGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.08, cutD + 0.12));
      const southRailGeo = trackGeo(new THREE.BoxGeometry(cutW + 0.2, 0.08, 0.1));
      const postGeo = trackGeo(new THREE.BoxGeometry(0.09, railH, 0.09));

      for (const sx of [cutout.minX - 0.04, cutout.maxX + 0.04]) {
        const sr = new THREE.Mesh(sideRailGeo, railMat);
        sr.position.set(sx, baseY + railH, (cutout.minZ + cutout.maxZ) / 2);
        fg.add(sr);
        for (const pz of [cutout.minZ, (cutout.minZ + cutout.maxZ) / 2, cutout.maxZ]) {
          const p = new THREE.Mesh(postGeo, railMat);
          p.position.set(sx, baseY + railH / 2, pz);
          fg.add(p);
        }
      }
      const southR = new THREE.Mesh(southRailGeo, railMat);
      southR.position.set((cutout.minX + cutout.maxX) / 2, baseY + railH, cutout.maxZ + 0.04);
      fg.add(southR);
      const southPost = new THREE.Mesh(postGeo, railMat);
      southPost.position.set((cutout.minX + cutout.maxX) / 2, baseY + railH / 2, cutout.maxZ + 0.04);
      fg.add(southPost);
    } else {
      addFloorSlabRect(fg, -HOUSE_HALF_W, HOUSE_HALF_W, -HOUSE_HALF_D, HOUSE_HALF_D, baseY, slabMat);
    }

    // Ceiling: full indoor ceiling on floors 1 & 2, storage-room roof only on floor 3 (open wooden rooftop!)
    if (floorIdx < 3) {
      const uCeil = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(HOUSE_HALF_W * 2, HOUSE_HALF_D * 2)),
        ceilMat,
      );
      uCeil.rotation.x = Math.PI / 2;
      uCeil.position.set(0, baseY + UPPER_WALL_HEIGHT, 0);
      fg.add(uCeil);
    } else {
      // Enclosed storage roof slab (x: -8..8, z: -14..-4)
      const stoRoof = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(16.4, 0.24, 10.4)),
        trimMat,
      );
      stoRoof.position.set(0, baseY + UPPER_WALL_HEIGHT + 0.12, -9);
      fg.add(stoRoof);
    }

    // Upper floor walls + batched crown molding
    const fWalls = UPPER_WALLS.filter((w) => w.floor === floorIdx);
    const fCrowns: THREE.Matrix4[] = [];
    for (const w of fWalls) {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const len = Math.hypot(dx, dz);
      const cx = (w.x1 + w.x2) / 2;
      const cz = (w.z1 + w.z2) / 2;
      const vertical = Math.abs(dz) > Math.abs(dx);
      const repeatX = Math.max(1, len / 3.2);
      const isParapet = w.height < 2.0;

      const geo = trackGeo(new THREE.BoxGeometry(len, w.height, w.thickness));
      const uv = geo.attributes.uv;
      const norm = geo.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        if (Math.abs(norm.getZ(i)) > 0.5) {
          uv.setX(i, uv.getX(i) * repeatX);
        }
      }
      const mesh = new THREE.Mesh(geo, isParapet ? agedWoodMat : sharedWallMat);
      mesh.position.set(cx, baseY + w.height / 2, cz);
      if (vertical) mesh.rotation.y = Math.PI / 2;
      mesh.receiveShadow = !lowPerf;
      fg.add(mesh);

      tmpPos.set(cx, baseY + w.height - (isParapet ? -0.04 : 0.07), cz);
      tmpEuler.set(0, vertical ? Math.PI / 2 : 0, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(len + (isParapet ? 0.1 : 0), isParapet ? 0.1 : 0.14, w.thickness + 0.08);
      fCrowns.push(new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale));
    }
    if (fCrowns.length > 0) {
      const crownInst = new THREE.InstancedMesh(
        trackGeo(new THREE.BoxGeometry(1, 1, 1)),
        trimMat,
        fCrowns.length,
      );
      for (let i = 0; i < fCrowns.length; i++) crownInst.setMatrixAt(i, fCrowns[i]);
      crownInst.instanceMatrix.needsUpdate = true;
      fg.add(crownInst);
    }

    // Upper floor door headers
    for (const h of UPPER_DOOR_HEADERS.filter((it) => it.floor === floorIdx)) {
      const dx = h.x2 - h.x1;
      const dz = h.z2 - h.z1;
      const len = Math.hypot(dx, dz) + 0.04;
      const ht = h.topY - h.bottomY;
      const mesh = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(len, ht, h.thickness)),
        headerMat,
      );
      mesh.position.set((h.x1 + h.x2) / 2, baseY + h.bottomY + ht / 2, (h.z1 + h.z2) / 2);
      if (Math.abs(dz) > Math.abs(dx)) mesh.rotation.y = Math.PI / 2;
      fg.add(mesh);
    }

    // Upper floor interactive hinged doors
    for (const d of UPPER_DOORS.filter((it) => it.floor === floorIdx)) {
      const frameGroup = new THREE.Group();
      frameGroup.position.set(d.x, baseY, d.z);
      if (d.axis === 'z') frameGroup.rotation.y = Math.PI / 2;

      const postL = new THREE.Mesh(framePostGeo, trimMat);
      postL.position.set(-d.width / 2, UPPER_DOOR_HEIGHT / 2, 0);
      const postR = new THREE.Mesh(framePostGeo, trimMat);
      postR.position.set(d.width / 2, UPPER_DOOR_HEIGHT / 2, 0);
      const topBar = new THREE.Mesh(frameTopGeo, trimMat);
      topBar.position.set(0, UPPER_DOOR_HEIGHT, 0);
      frameGroup.add(postL, postR, topBar);

      const pivot = new THREE.Group();
      pivot.position.set((d.width / 2 - 0.03) * d.hingeSide, 0, 0);
      const leaf = new THREE.Mesh(leafGeo, doorMat);
      const dir = -d.hingeSide;
      leaf.position.set(dir * (1.54 / 2), (UPPER_DOOR_HEIGHT - 0.06) / 2 + 0.02, 0);
      const handleX = dir * 1.32;
      const plateF = new THREE.Mesh(backplateGeo, brassMat);
      plateF.position.set(handleX, 1.02, 0.052);
      const knobF = new THREE.Mesh(knobGeo, brassMat);
      knobF.position.set(handleX, 1.02, 0.095);
      const plateB = new THREE.Mesh(backplateGeo, brassMat);
      plateB.position.set(handleX, 1.02, -0.052);
      const knobB = new THREE.Mesh(knobGeo, brassMat);
      knobB.position.set(handleX, 1.02, -0.095);
      pivot.add(leaf, plateF, knobF, plateB, knobB);
      frameGroup.add(pivot);
      fg.add(frameGroup);

      doors.set(d.id, { def: d, pivot, targetAngle: 0, currentAngle: 0 });
    }

    // Upper floor hiding wardrobes
    for (const w of UPPER_WARDROBES.filter((it) => it.floor === floorIdx)) {
      const wg = new THREE.Group();
      wg.position.set(w.x, baseY, w.z);
      wg.rotation.y = w.facingYaw;

      const h = 2.38;
      const panelThick = 0.08;
      const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.width, h, panelThick)), darkWoodMat);
      back.position.set(0, h / 2, w.depth / 2 - panelThick / 2);
      const sideL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(panelThick, h, w.depth)), darkWoodMat);
      sideL.position.set(-w.width / 2 + panelThick / 2, h / 2, 0);
      const sideR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(panelThick, h, w.depth)), darkWoodMat);
      sideR.position.set(w.width / 2 - panelThick / 2, h / 2, 0);
      const top = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.width + 0.16, 0.14, w.depth + 0.12)), trimMat);
      top.position.set(0, h + 0.05, 0);
      const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w.width + 0.1, 0.14, w.depth + 0.08)), trimMat);
      base.position.set(0, 0.07, 0);

      const doorW = (w.width - panelThick * 2) / 2 - 0.01;
      const doorH = h - 0.18;
      const wDoorGeo = trackGeo(new THREE.BoxGeometry(doorW, doorH, 0.06));
      const wKnobGeo = trackGeo(new THREE.SphereGeometry(0.032, 8, 8));

      const leftPivot = new THREE.Group();
      leftPivot.position.set(-w.width / 2 + panelThick, 0.14, -w.depth / 2 + 0.03);
      const leftMesh = new THREE.Mesh(wDoorGeo, wardrobeMat);
      leftMesh.position.set(doorW / 2, doorH / 2, 0);
      const leftKnob = new THREE.Mesh(wKnobGeo, brassMat);
      leftKnob.position.set(doorW - 0.1, doorH * 0.48, -0.055);
      leftPivot.add(leftMesh, leftKnob);

      const rightPivot = new THREE.Group();
      rightPivot.position.set(w.width / 2 - panelThick, 0.14, -w.depth / 2 + 0.03);
      const rightMesh = new THREE.Mesh(wDoorGeo, wardrobeMat);
      rightMesh.position.set(-doorW / 2, doorH / 2, 0);
      const rightKnob = new THREE.Mesh(wKnobGeo, brassMat);
      rightKnob.position.set(-doorW + 0.1, doorH * 0.48, -0.055);
      rightPivot.add(rightMesh, rightKnob);

      wg.add(back, sideL, sideR, top, base, leftPivot, rightPivot);
      fg.add(wg);

      wardrobes.set(w.id, {
        def: w,
        group: wg,
        leftDoor: leftPivot,
        rightDoor: rightPivot,
        occupied: false,
        doorAngle: 0,
        swingTimer: 0,
      });
    }

    // Upper floor furniture + per-floor InstancedMesh bookshelf books
    const fBookMatrices: THREE.Matrix4[] = [];
    const fBookColors: THREE.Color[] = [];
    for (const f of UPPER_FURNITURE.filter((it) => it.floor === floorIdx)) {
      addFurniture(f, fg, baseY, fBookMatrices, fBookColors);
    }
    if (fBookMatrices.length > 0) {
      const fBooks = new THREE.InstancedMesh(
        trackGeo(new THREE.BoxGeometry(1, 1, 1)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 })),
        fBookMatrices.length,
      );
      for (let i = 0; i < fBookMatrices.length; i++) {
        fBooks.setMatrixAt(i, fBookMatrices[i]);
        fBooks.setColorAt(i, fBookColors[i]);
      }
      fBooks.instanceMatrix.needsUpdate = true;
      if (fBooks.instanceColor) fBooks.instanceColor.needsUpdate = true;
      fg.add(fBooks);
    }

    // Upper floor sconces
    UPPER_SCONCES.filter((sc) => sc.floor === floorIdx).forEach((sc, idx) => {
      const sg = new THREE.Group();
      sg.position.set(sc.x, sc.y, sc.z);
      sg.rotation.y = Math.atan2(sc.nx, sc.nz);
      const plate = new THREE.Mesh(plateGeo, brassMat);
      plate.rotation.x = Math.PI / 2;
      const arm = new THREE.Mesh(armGeo, brassMat);
      arm.rotation.x = Math.PI / 2;
      arm.position.set(0, -0.02, 0.12);
      const bulbMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: sc.color,
          emissive: new THREE.Color(sc.color),
          emissiveIntensity: 1.8,
          roughness: 0.25,
        }),
      );
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(0, 0.06, 0.2);
      const light = new THREE.PointLight(sc.color, sc.intensity, sc.distance, 1.85);
      light.position.set(0, 0.08, 0.42);
      sg.add(plate, arm, bulb, light);
      fg.add(sg);
      sconces.push({
        light,
        bulbMat,
        baseIntensity: sc.intensity,
        flickerSpeed: sc.flickerSpeed,
        phase: (floorIdx * 7 + idx) * 2.17,
      });
    });

    // Ascending stair flight departing this floor
    const nextFlight = HOUSE_STAIRS.find((f) => f.fromFloor === floorIdx);
    if (nextFlight) addStairFlight(fg, nextFlight);

    // Floor label plaque near the foyer wall
    const plaque = makeFloorPlaque(HOUSE_FLOOR_LABELS_AR[floorIdx]);
    plaque.position.set(0, baseY + 2.35, -3.72);
    fg.add(plaque);
  }

  // 9. Floating atmospheric dust particles (reduced on mobile for smooth FPS)
  const dustCount = isMobile ? 75 : 220;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 30;
    dustPositions[i * 3 + 1] = 0.25 + Math.random() * (WALL_HEIGHT - 0.45);
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 26;
  }
  const dustGeo = trackGeo(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xbcb3a3,
      size: 0.045,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  group.add(dustPoints);

  return {
    group,
    floorGroups,
    doors,
    wardrobes,
    sconces,
    dustPoints,
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of ownedTextures) t.dispose();
    },
  };
}

export interface RemotePlayerRig {
  group: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Group;
  beamMesh: THREE.Mesh;
  beamLight: THREE.PointLight | null;
  labelSprite: THREE.Sprite;
  dispose: () => void;
}

function makeNameSprite(name: string, accent: string): { sprite: THREE.Sprite; texture: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);

  ctx.fillStyle = 'rgba(10, 10, 12, 0.72)';
  ctx.beginPath();
  ctx.roundRect(24, 12, 208, 40, 8);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#f5f5f4';
  ctx.font = 'bold 26px Tajawal, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 14), 128, 33);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.35, 0.34, 1);
  sprite.position.set(0, 2.08, 0);
  return { sprite, texture };
}

export function createPlayerAvatar(name: string, colorHex: string, isMobile = false): RemotePlayerRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const g = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const m = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  const coatMat = m(new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.85 }));
  const scarfMat = m(new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.75 }));
  const pantsMat = m(new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.9 }));
  const skinMat = m(new THREE.MeshStandardMaterial({ color: 0xb09480, roughness: 0.7 }));
  const metalMat = m(
    new THREE.MeshStandardMaterial({ color: 0x3a3d40, metalness: 0.8, roughness: 0.3 }),
  );

  // Legs
  const legGeo = g(new THREE.BoxGeometry(0.18, 0.76, 0.2));
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.12, 0.38, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.12, 0.38, 0);
  body.add(leftLeg, rightLeg);

  // Torso coat + player color collar/scarf
  const torso = new THREE.Mesh(g(new THREE.BoxGeometry(0.46, 0.66, 0.26)), coatMat);
  torso.position.set(0, 1.09, 0);
  const scarf = new THREE.Mesh(g(new THREE.CylinderGeometry(0.16, 0.19, 0.12, 12)), scarfMat);
  scarf.position.set(0, 1.43, 0);
  body.add(torso, scarf);

  // Head + hair cap
  const head = new THREE.Mesh(g(new THREE.SphereGeometry(0.165, 14, 12)), skinMat);
  head.position.set(0, 1.62, 0);
  const hair = new THREE.Mesh(
    g(new THREE.SphereGeometry(0.172, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    m(new THREE.MeshStandardMaterial({ color: 0x181310, roughness: 0.92 })),
  );
  hair.position.set(0, 1.64, 0.01);
  body.add(head, hair);

  // Left resting arm (swings in walk/run crossFade)
  const leftArm = new THREE.Mesh(g(new THREE.BoxGeometry(0.13, 0.52, 0.14)), coatMat);
  leftArm.position.set(-0.3, 1.12, 0);
  body.add(leftArm);

  // Right arm holding flashlight forward (-Z)
  const rightArm = new THREE.Group();
  rightArm.position.set(0.28, 1.32, 0);
  const rArmMesh = new THREE.Mesh(g(new THREE.BoxGeometry(0.13, 0.13, 0.44)), coatMat);
  rArmMesh.position.set(0, -0.02, -0.2);
  const torch = new THREE.Mesh(g(new THREE.CylinderGeometry(0.032, 0.028, 0.2, 10)), metalMat);
  torch.rotation.x = Math.PI / 2;
  torch.position.set(0, -0.01, -0.44);
  const lens = new THREE.Mesh(
    g(new THREE.CircleGeometry(0.03, 10)),
    m(
      new THREE.MeshBasicMaterial({
        color: 0xfff3d1,
      }),
    ),
  );
  lens.rotation.y = Math.PI;
  lens.position.set(0, -0.01, -0.542);

  // Soft volumetric flashlight cone
  const coneGeo = g(new THREE.ConeGeometry(1.1, 4.2, 14, 1, true));
  coneGeo.translate(0, -2.1, 0);
  coneGeo.rotateX(Math.PI / 2);
  const coneMat = m(
    new THREE.MeshBasicMaterial({
      color: 0xffe4b8,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const beamMesh = new THREE.Mesh(coneGeo, coneMat);
  beamMesh.position.set(0, -0.01, -0.55);

  const beamLight = isMobile ? null : new THREE.PointLight(0xffdfad, 2.0, 6, 2);
  if (beamLight) {
    beamLight.position.set(0, 0, -1.0);
    rightArm.add(beamLight);
  }

  rightArm.add(rArmMesh, torch, lens, beamMesh);
  body.add(rightArm);

  const { sprite: labelSprite, texture: labelTex } = makeNameSprite(name, colorHex);
  group.add(labelSprite);

  return {
    group,
    body,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    beamMesh,
    beamLight,
    labelSprite,
    dispose() {
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
      labelTex.dispose();
      labelSprite.material.dispose();
    },
  };
}
