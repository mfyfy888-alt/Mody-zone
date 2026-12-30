import * as THREE from 'three';
import { WALL_HEIGHT } from '../shared/houseMap.ts';
import type { MapId } from '../shared/maps/types.ts';

export const ASSET_CHANDELIER = '/assets/aistudio/image_d1d2ec0e.png';
export const ASSET_ELEC_CABINET = '/assets/aistudio/image_d1c1c790.png';
export const ASSET_CEILING_FAN = '/assets/aistudio/image_35b0b1b9.png';
export const ASSET_CIGARETTE_PACK = '/assets/aistudio/image_ac882139.png';

const CHANDELIER_RATIO = 672 / 760;
const ELEC_RATIO = 641 / 760;
const FAN_RATIO = 1523 / 760;
const PACK_RATIO = 431 / 759;

export interface CigarettePackSpot {
  id: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  labelAr: string;
}

interface PlacedProp {
  x: number;
  y: number;
  z: number;
  rotY?: number;
  size: number;
  withLight?: boolean;
  spinSpeed?: number;
}

interface MapDecorConfig {
  chandeliers: PlacedProp[];
  fans: PlacedProp[];
  cabinets: PlacedProp[];
  packs: CigarettePackSpot[];
}

const DECOR_BY_MAP: Record<MapId, MapDecorConfig> = {
  house: {
    chandeliers: [
      { x: 0, y: WALL_HEIGHT, z: 7.2, size: 1.48, withLight: true },
      { x: 10.6, y: WALL_HEIGHT, z: -9.2, size: 1.32, withLight: true },
      { x: -1.2, y: WALL_HEIGHT, z: -8.6, size: 1.3, withLight: true },
    ],
    fans: [
      { x: -11.5, y: WALL_HEIGHT, z: -9.2, size: 0.92, spinSpeed: 0.45 },
      { x: -10.8, y: WALL_HEIGHT, z: 4.0, size: 0.88, spinSpeed: 0.35 },
      { x: 10.8, y: WALL_HEIGHT, z: 4.0, size: 0.92, spinSpeed: 0.55 },
      { x: 11.2, y: WALL_HEIGHT, z: 10.6, size: 0.84, spinSpeed: 0.3 },
    ],
    cabinets: [
      { x: -15.42, y: 0, z: 11.8, rotY: Math.PI / 2, size: 1.32 },
      { x: -15.42, y: 0, z: -2.0, rotY: Math.PI / 2, size: 1.28 },
      { x: 5.42, y: 0, z: 11.5, rotY: -Math.PI / 2, size: 1.32 },
      { x: -15.42, y: 0, z: 0.95, rotY: Math.PI / 2, size: 1.26 },
    ],
    packs: [
      { id: 'cig-liv-ct', x: 11.08, y: 0.48, z: 4.52, rotY: -0.35, labelAr: 'علبة سجائر' },
      { id: 'cig-din-tbl', x: 11.65, y: 0.82, z: -8.85, rotY: 0.42, labelAr: 'علبة سجائر' },
      { id: 'cig-kit-tbl', x: -10.95, y: 0.8, z: 4.35, rotY: -0.2, labelAr: 'علبة سجائر' },
      { id: 'cig-lib-tbl', x: -1.15, y: 0.8, z: -8.25, rotY: 0.65, labelAr: 'علبة سجائر' },
      { id: 'cig-stu-desk', x: 11.75, y: 0.8, z: 11.45, rotY: -0.5, labelAr: 'علبة سجائر' },
      { id: 'cig-foy-con2', x: -4.9, y: 0.9, z: 7.55, rotY: 1.15, labelAr: 'علبة سجائر' },
    ],
  },
  hospital: {
    chandeliers: [{ x: 0, y: 3.55, z: 4.5, size: 1.4, withLight: true }],
    fans: [
      { x: 10.5, y: 3.55, z: -8.0, size: 0.9, spinSpeed: 0.4 },
      { x: -10.5, y: 3.55, z: 9.0, size: 0.9, spinSpeed: 0.35 },
    ],
    cabinets: [
      { x: -15.35, y: 0, z: 2.0, rotY: Math.PI / 2, size: 1.32 },
      { x: 15.35, y: 0, z: 4.0, rotY: -Math.PI / 2, size: 1.32 },
      { x: -4.5, y: 0, z: -13.35, rotY: 0, size: 1.28 },
    ],
    packs: [
      { id: 'hcig-rec', x: 0.55, y: 1.0, z: 6.4, rotY: 0.3, labelAr: 'علبة سجائر' },
      { id: 'hcig-ecg', x: 10.75, y: 0.85, z: 9.45, rotY: -0.45, labelAr: 'علبة سجائر' },
    ],
  },
  school: {
    chandeliers: [],
    fans: [
      { x: -10.0, y: 3.55, z: -8.5, size: 0.92, spinSpeed: 0.4 },
      { x: 10.5, y: 3.55, z: 8.5, size: 0.92, spinSpeed: 0.48 },
    ],
    cabinets: [
      { x: -15.35, y: 0, z: 0, rotY: Math.PI / 2, size: 1.3 },
      { x: 15.35, y: 0, z: -2.0, rotY: -Math.PI / 2, size: 1.3 },
      { x: 1.8, y: 0, z: 13.35, rotY: Math.PI, size: 1.28 },
    ],
    packs: [
      { id: 'scig-pr', x: 10.95, y: 0.85, z: -10.45, rotY: -0.3, labelAr: 'علبة سجائر' },
      { id: 'scig-bt', x: -10.35, y: 0.82, z: 9.55, rotY: 0.55, labelAr: 'علبة سجائر' },
    ],
  },
  forest: {
    chandeliers: [],
    fans: [],
    cabinets: [{ x: 11.4, y: 0, z: -1.8, rotY: -Math.PI / 2, size: 1.28 }],
    packs: [
      { id: 'fcig-cabin', x: 8.85, y: 0.78, z: 0.6, rotY: 0.35, labelAr: 'علبة سجائر' },
      { id: 'fcig-desk', x: -8.25, y: 0.8, z: -12.55, rotY: -0.5, labelAr: 'علبة سجائر' },
    ],
  },
};

export function getCigarettePacksForMap(mapId: MapId): CigarettePackSpot[] {
  return DECOR_BY_MAP[mapId]?.packs ?? [];
}

function makeSoftSmokeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(226, 228, 234, 0.72)');
  grad.addColorStop(0.45, 'rgba(205, 208, 218, 0.38)');
  grad.addColorStop(0.8, 'rgba(180, 184, 196, 0.12)');
  grad.addColorStop(1, 'rgba(180, 184, 196, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface ExtraDecorHandle {
  group: THREE.Group;
  packs: CigarettePackSpot[];
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

export function buildExtraDecorForMap(mapId: MapId, isMobile: boolean): ExtraDecorHandle {
  const cfg = DECOR_BY_MAP[mapId] ?? DECOR_BY_MAP.house;
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const spinFans: Array<{ node: THREE.Object3D; speed: number }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const loader = new THREE.TextureLoader();
  const loadTex = (url: string): THREE.Texture => {
    const t = loader.load(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = isMobile ? 2 : 4;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    texs.push(t);
    return t;
  };

  // 1. Vintage Brass Chandeliers (crossed double-sided cutouts hung flush from ceiling)
  if (cfg.chandeliers.length > 0) {
    const chTex = loadTex(ASSET_CHANDELIER);
    const chMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: chTex,
        alphaTest: 0.32,
        side: THREE.DoubleSide,
        roughness: 0.45,
        metalness: 0.25,
        emissive: new THREE.Color(0xffdca0),
        emissiveMap: chTex,
        emissiveIntensity: 0.32,
      }),
    );

    for (const ch of cfg.chandeliers) {
      const h = ch.size;
      const w = h * CHANDELIER_RATIO;
      const holder = new THREE.Group();
      holder.position.set(ch.x, ch.y - h / 2, ch.z);
      const planeGeo = trackGeo(new THREE.PlaneGeometry(w, h));
      const p1 = new THREE.Mesh(planeGeo, chMat);
      const p2 = new THREE.Mesh(planeGeo, chMat);
      p2.rotation.y = Math.PI / 2;
      holder.add(p1, p2);

      if (ch.withLight) {
        const pt = new THREE.PointLight(0xffdfb0, isMobile ? 1.8 : 2.6, 8.5, 1.8);
        pt.position.set(0, -h * 0.24, 0);
        holder.add(pt);
      }
      group.add(holder);
    }
  }

  // 2. Rotating Ceiling Fans (crossed cutouts hung flush from ceiling)
  if (cfg.fans.length > 0) {
    const fanTex = loadTex(ASSET_CEILING_FAN);
    const fanMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: fanTex,
        alphaTest: 0.28,
        side: THREE.DoubleSide,
        roughness: 0.38,
        metalness: 0.52,
        emissive: new THREE.Color(0xfff1dc),
        emissiveMap: fanTex,
        emissiveIntensity: 0.08,
      }),
    );

    for (const f of cfg.fans) {
      const h = f.size;
      const w = h * FAN_RATIO;
      const holder = new THREE.Group();
      holder.position.set(f.x, f.y - h / 2 + 0.02, f.z);
      const planeGeo = trackGeo(new THREE.PlaneGeometry(w, h));
      const p1 = new THREE.Mesh(planeGeo, fanMat);
      const p2 = new THREE.Mesh(planeGeo, fanMat);
      p2.rotation.y = Math.PI / 2;
      holder.add(p1, p2);
      spinFans.push({ node: holder, speed: f.spinSpeed ?? 0.42 });
      group.add(holder);
    }
  }

  // 3. Green Industrial Electrical Cabinets ("2704") grounded flush on floor against walls
  if (cfg.cabinets.length > 0) {
    const cabTex = loadTex(ASSET_ELEC_CABINET);
    const steelSideMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5c6952,
        roughness: 0.65,
        metalness: 0.45,
      }),
    );
    const cabFaceMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: cabTex,
        alphaTest: 0.25,
        roughness: 0.58,
        metalness: 0.35,
      }),
    );

    for (const c of cfg.cabinets) {
      const h = c.size;
      const w = h * ELEC_RATIO;
      const d = 0.28;
      const holder = new THREE.Group();
      holder.position.set(c.x, c.y, c.z);
      holder.rotation.y = c.rotY ?? 0;

      const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.9, h * 0.93, d)), steelSideMat);
      body.position.set(0, h * 0.465, -d * 0.5);

      const face = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, h)), cabFaceMat);
      face.position.set(0, h / 2, 0.008);

      holder.add(body, face);
      group.add(holder);
    }
  }

  // 4. Open "Kentucky Ace" Cigarette Packs standing squarely on table/desk/counter tops
  if (cfg.packs.length > 0) {
    const packTex = loadTex(ASSET_CIGARETTE_PACK);
    const sideMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6e1f23,
        roughness: 0.72,
        metalness: 0.05,
      }),
    );
    const faceMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: packTex,
        alphaTest: 0.2,
        roughness: 0.58,
        metalness: 0.06,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: packTex,
        emissiveIntensity: 0.12,
      }),
    );

    for (const p of cfg.packs) {
      const h = 0.175;
      const w = h * PACK_RATIO;
      const d = 0.036;
      const holder = new THREE.Group();
      holder.position.set(p.x, p.y, p.z);
      holder.rotation.y = p.rotY;

      // Bottom-center pivot sits exactly on table surface y
      const box = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.92, h * 0.86, d)), sideMat);
      box.position.set(0, h * 0.43, 0);

      const front = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, h)), faceMat);
      front.position.set(0, h * 0.5, d * 0.5 + 0.003);

      const back = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, h)), faceMat);
      back.position.set(0, h * 0.5, -d * 0.5 - 0.003);
      back.rotation.y = Math.PI;

      holder.add(box, front, back);
      group.add(holder);
    }
  }

  return {
    group,
    packs: cfg.packs,
    update(dt: number, elapsed: number) {
      for (let i = 0; i < spinFans.length; i++) {
        const f = spinFans[i];
        f.node.rotation.y = elapsed * f.speed + i * 0.9;
        void dt;
      }
    },
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
    },
  };
}

export interface HeldCigaretteState {
  active: boolean;
  puffsLeft: number;
  maxPuffs: number;
}

export interface HeldCigaretteRig {
  group: THREE.Group;
  pickUp: () => void;
  takePuff: () => { puffed: boolean; finished: boolean; puffsLeft: number };
  drop: () => void;
  getState: () => HeldCigaretteState;
  update: (dt: number, elapsed: number, moving: boolean) => void;
  dispose: () => void;
}

const _tipLocal = new THREE.Vector3();

export function createHeldCigaretteRig(): HeldCigaretteRig {
  const MAX_PUFFS = 5;
  const group = new THREE.Group();
  group.visible = false;

  // Base resting pose in camera space (bottom-right, clear of crosshair)
  const restPos = new THREE.Vector3(0.24, -0.185, -0.36);
  const puffPos = new THREE.Vector3(0.03, -0.105, -0.22);
  const restRot = new THREE.Euler(0.32, -0.58, 0.24);
  const puffRot = new THREE.Euler(0.18, -0.15, 0.08);
  group.position.copy(restPos);
  group.rotation.copy(restRot);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Cork filter
  const filterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc97b36, roughness: 0.86, metalness: 0.02 }),
  );
  const filter = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.044, 12)), filterMat);
  filter.rotation.x = Math.PI / 2;
  filter.position.set(0, 0, 0.022);

  // Decorative gold band
  const bandMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.35, metalness: 0.78 }),
  );
  const band = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0088, 0.0088, 0.004, 12)), bandMat);
  band.rotation.x = Math.PI / 2;
  band.position.set(0, 0, 0);

  // White paper shaft (shortens with each puff)
  const paperMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf1eee6, roughness: 0.88, metalness: 0.0 }),
  );
  const BASE_PAPER_LEN = 0.095;
  const paper = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0082, 0.0082, BASE_PAPER_LEN, 12)), paperMat);
  paper.rotation.x = Math.PI / 2;
  paper.position.set(0, 0, -BASE_PAPER_LEN / 2);

  // Grey ash collar
  const ashMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x525256, roughness: 0.96, metalness: 0.0 }),
  );
  const ash = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0079, 0.0083, 0.012, 12)), ashMat);
  ash.rotation.x = Math.PI / 2;
  ash.position.set(0, 0, -BASE_PAPER_LEN - 0.004);

  // Glowing ember tip
  const emberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff5a18,
      emissive: new THREE.Color(0xff4d0a),
      emissiveIntensity: 2.2,
      roughness: 0.7,
    }),
  );
  const ember = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0081, 10, 8)), emberMat);
  ember.scale.set(1, 1, 0.65);
  ember.position.set(0, 0, -BASE_PAPER_LEN - 0.01);

  // Subtle warm ember point light
  const emberLight = new THREE.PointLight(0xff6b24, 0.55, 1.35, 2.0);
  emberLight.position.set(0, 0.01, -BASE_PAPER_LEN - 0.035);

  group.add(filter, band, paper, ash, ember, emberLight);

  // Pooled smoke puff sprites (attached to group for camera-space curling + exhale plume)
  const smokeTex = makeSoftSmokeTexture();
  interface SmokeParticle {
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    age: number;
    life: number;
    vx: number;
    vy: number;
    vz: number;
    startScale: number;
    endScale: number;
    active: boolean;
  }
  const MAX_SMOKE = 26;
  const smokePool: SmokeParticle[] = [];
  for (let i = 0; i < MAX_SMOKE; i++) {
    const mat = new THREE.SpriteMaterial({
      map: smokeTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      color: 0xe6e8ee,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    group.add(sprite);
    smokePool.push({
      sprite,
      mat,
      age: 0,
      life: 1,
      vx: 0,
      vy: 0,
      vz: 0,
      startScale: 0.03,
      endScale: 0.16,
      active: false,
    });
  }

  let active = false;
  let puffsLeft = 0;
  let puffAnim = 0; // 1 = bringing to mouth, decays back to 0
  let emberFlare = 0;
  let wispTimer = 0;
  let exhalePending = 0;
  let exhaleDelay = 0;

  const spawnSmoke = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    startScale: number,
    endScale: number,
  ) => {
    const p = smokePool.find((it) => !it.active);
    if (!p) return;
    p.active = true;
    p.age = 0;
    p.life = life;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.startScale = startScale;
    p.endScale = endScale;
    p.sprite.position.set(x, y, z);
    p.sprite.scale.set(startScale, startScale, 1);
    p.mat.opacity = 0.55;
    p.sprite.visible = true;
  };

  const applyLength = () => {
    const frac = Math.max(0.28, puffsLeft / MAX_PUFFS);
    const len = BASE_PAPER_LEN * frac;
    paper.scale.set(1, frac, 1);
    paper.position.z = -len / 2;
    ash.position.z = -len - 0.004;
    ember.position.z = -len - 0.01;
    emberLight.position.z = -len - 0.035;
  };

  return {
    group,
    pickUp() {
      active = true;
      puffsLeft = MAX_PUFFS;
      puffAnim = 0.35;
      emberFlare = 1.0;
      exhalePending = 0;
      group.visible = true;
      applyLength();
    },
    takePuff() {
      if (!active || puffsLeft <= 0) {
        return { puffed: false, finished: false, puffsLeft: 0 };
      }
      if (puffAnim > 0.38) {
        return { puffed: false, finished: false, puffsLeft };
      }
      puffsLeft -= 1;
      puffAnim = 1.0;
      emberFlare = 1.5;
      exhaleDelay = 0.36;
      exhalePending = 8;
      applyLength();
      const finished = puffsLeft <= 0;
      return { puffed: true, finished, puffsLeft };
    },
    drop() {
      active = false;
      puffsLeft = 0;
      puffAnim = 0;
      exhalePending = 0;
      group.visible = false;
      for (const s of smokePool) {
        s.active = false;
        s.sprite.visible = false;
      }
    },
    getState() {
      return { active, puffsLeft, maxPuffs: MAX_PUFFS };
    },
    update(dt: number, elapsed: number, moving: boolean) {
      if (!active) return;

      // Bring smoothly closer to mouth during a puff, then glide back to resting hand pose
      puffAnim = Math.max(0, puffAnim - dt * 0.92);
      const tPuff = Math.sin(Math.min(1, puffAnim) * Math.PI);
      const bob = moving ? Math.sin(elapsed * 8.2) * 0.006 : Math.sin(elapsed * 1.9) * 0.0025;

      const targetX = THREE.MathUtils.lerp(restPos.x, puffPos.x, tPuff);
      const targetY = THREE.MathUtils.lerp(restPos.y, puffPos.y, tPuff) + bob;
      const targetZ = THREE.MathUtils.lerp(restPos.z, puffPos.z, tPuff);
      group.position.x = THREE.MathUtils.damp(group.position.x, targetX, 11, dt);
      group.position.y = THREE.MathUtils.damp(group.position.y, targetY, 11, dt);
      group.position.z = THREE.MathUtils.damp(group.position.z, targetZ, 11, dt);

      group.rotation.x = THREE.MathUtils.damp(
        group.rotation.x,
        THREE.MathUtils.lerp(restRot.x, puffRot.x, tPuff),
        11,
        dt,
      );
      group.rotation.y = THREE.MathUtils.damp(
        group.rotation.y,
        THREE.MathUtils.lerp(restRot.y, puffRot.y, tPuff),
        11,
        dt,
      );
      group.rotation.z = THREE.MathUtils.damp(
        group.rotation.z,
        THREE.MathUtils.lerp(restRot.z, puffRot.z, tPuff),
        11,
        dt,
      );

      // Pulsing glowing orange ember tip
      emberFlare = Math.max(0, emberFlare - dt * 1.3);
      const idlePulse = 1.65 + Math.sin(elapsed * 3.8) * 0.45 + Math.sin(elapsed * 9.3) * 0.2;
      const intensity = idlePulse + emberFlare * 3.8;
      emberMat.emissiveIntensity = intensity;
      emberLight.intensity = 0.28 + (intensity - 1.2) * 0.16;

      // Idle rising smoke wisps off the lit tip
      wispTimer -= dt;
      if (wispTimer <= 0) {
        wispTimer = 0.13;
        _tipLocal.copy(ember.position);
        spawnSmoke(
          _tipLocal.x + (Math.random() - 0.5) * 0.008,
          _tipLocal.y + 0.008,
          _tipLocal.z,
          (Math.random() - 0.5) * 0.025,
          0.11 + Math.random() * 0.05,
          (Math.random() - 0.5) * 0.02,
          1.25 + Math.random() * 0.45,
          0.024,
          0.12,
        );
      }

      // Exhale smoke cloud bursts forward across view after inhaling
      if (exhalePending > 0) {
        exhaleDelay -= dt;
        if (exhaleDelay <= 0) {
          exhaleDelay = 0.045;
          exhalePending -= 1;
          spawnSmoke(
            -0.06 + (Math.random() - 0.5) * 0.05,
            0.05 + (Math.random() - 0.5) * 0.03,
            -0.14,
            -0.06 + (Math.random() - 0.5) * 0.08,
            0.14 + Math.random() * 0.06,
            -0.28 - Math.random() * 0.12,
            1.7 + Math.random() * 0.45,
            0.065,
            0.34,
          );
        }
      }

      // Advance smoke sprites
      for (let i = 0; i < smokePool.length; i++) {
        const s = smokePool[i];
        if (!s.active) continue;
        s.age += dt;
        const p = s.age / s.life;
        if (p >= 1) {
          s.active = false;
          s.sprite.visible = false;
          continue;
        }
        s.sprite.position.x += s.vx * dt + Math.sin(elapsed * 2.5 + i) * 0.015 * dt;
        s.sprite.position.y += s.vy * dt;
        s.sprite.position.z += s.vz * dt;
        const sc = THREE.MathUtils.lerp(s.startScale, s.endScale, p);
        s.sprite.scale.set(sc, sc, 1);
        s.mat.opacity = (1 - p) * (1 - p) * 0.48;
      }

      // Auto-hide once last puff's exhale finishes fading
      if (puffsLeft <= 0 && puffAnim <= 0.02 && exhalePending <= 0) {
        active = false;
        group.visible = false;
      }
    },
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const s of smokePool) s.mat.dispose();
      smokeTex.dispose();
    },
  };
}
