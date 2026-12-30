import * as THREE from 'three';

export type DoorkeeperAnimPhase =
  | 'lurk'
  | 'stalk'
  | 'chase'
  | 'door'
  | 'wardrobe'
  | 'warning'
  | 'strike';

export interface DoorkeeperRig {
  root: THREE.Group;
  setStepCallback: (cb: (() => void) | null) => void;
  update: (
    dt: number,
    elapsed: number,
    phase: DoorkeeperAnimPhase,
    moveSpeed: number,
  ) => void;
  dispose: () => void;
}

/**
 * Procedural cracked pale porcelain mask texture (no blood, no external files).
 * Crisp hairline fractures radiate around dark hollow recessed eye slits.
 */
function createCrackedPorcelainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Aged ivory porcelain base gradient
  const bg = ctx.createRadialGradient(128, 118, 14, 128, 128, 140);
  bg.addColorStop(0, '#f3efe6');
  bg.addColorStop(0.65, '#dfd6c7');
  bg.addColorStop(1, '#afa494');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle porcelain cheek shading & fine craze tint
  ctx.fillStyle = 'rgba(72, 62, 54, 0.08)';
  ctx.beginPath();
  ctx.ellipse(78, 152, 26, 18, 0.2, 0, Math.PI * 2);
  ctx.ellipse(178, 152, 26, 18, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Dark hollow vertical almond eye slits (zero blood)
  ctx.fillStyle = '#0d0c0e';
  ctx.beginPath();
  ctx.ellipse(90, 108, 17, 11, -0.14, 0, Math.PI * 2);
  ctx.ellipse(166, 108, 17, 11, 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Soft smoky socket halo
  for (const [ex, ey] of [
    [90, 108],
    [166, 108],
  ]) {
    const halo = ctx.createRadialGradient(ex, ey, 8, ex, ey, 28);
    halo.addColorStop(0, 'rgba(18, 15, 16, 0.55)');
    halo.addColorStop(1, 'rgba(18, 15, 16, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(ex - 30, ey - 30, 60, 60);
  }

  // Minimal narrow painted porcelain mouth line (solemn, eerie, unsmiling)
  ctx.strokeStyle = 'rgba(32, 26, 24, 0.82)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(106, 178);
  ctx.quadraticCurveTo(128, 172, 150, 178);
  ctx.stroke();

  // Crisp jagged hairline cracks radiating from right forehead & left eye
  const drawCrack = (pts: Array<[number, number]>, width: number, alpha: number) => {
    ctx.strokeStyle = `rgba(26, 22, 22, ${alpha})`;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.stroke();

    // Subtle porcelain specular edge beside main crack
    ctx.strokeStyle = `rgba(255, 252, 244, ${alpha * 0.45})`;
    ctx.lineWidth = Math.max(0.7, width * 0.45);
    ctx.beginPath();
    ctx.moveTo(pts[0][0] + 1.2, pts[0][1] + 0.6);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0] + 1.2, pts[i][1] + 0.6);
    }
    ctx.stroke();
  };

  drawCrack(
    [
      [148, 28],
      [141, 56],
      [154, 78],
      [162, 99],
      [172, 118],
      [160, 146],
      [174, 172],
      [158, 212],
    ],
    2.4,
    0.88,
  );
  drawCrack(
    [
      [154, 78],
      [129, 88],
      [118, 112],
      [124, 134],
    ],
    1.5,
    0.72,
  );
  drawCrack(
    [
      [160, 146],
      [194, 152],
      [212, 166],
    ],
    1.4,
    0.65,
  );
  drawCrack(
    [
      [82, 118],
      [74, 146],
      [86, 171],
      [72, 200],
    ],
    1.7,
    0.75,
  );
  drawCrack(
    [
      [74, 146],
      [52, 142],
      [38, 154],
    ],
    1.1,
    0.58,
  );
  drawCrack(
    [
      [141, 56],
      [118, 48],
      [96, 62],
    ],
    1.1,
    0.55,
  );

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Original lightweight non-bloody procedural monster: "البوّاب" (The Doorkeeper).
 * - Very tall (~2.38 m), gaunt caretaker silhouette in dark wool trench coat
 * - Cracked pale porcelain mask with hollow dark eye slits (no blood)
 * - Tarnished brass belt & swinging keychain ring holding 5 distinct keys
 * - Articulated shoulders, elbows, legs, head, and hip key ring
 * - Bottom-center pivot grounded at y = 0
 */
export function createDoorkeeperMonster(isMobile = false): DoorkeeperRig {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const rad = isMobile ? 5 : 7;
  const maskTex = createCrackedPorcelainTexture();
  textures.push(maskTex);

  // Distinct PBR roughness/metalness contrast across coat, collar, leather, porcelain, brass
  const coatMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x1a1c20,
      roughness: 0.94,
      metalness: 0.04,
    }),
  );
  const trimMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x3b2a24,
      roughness: 0.82,
      metalness: 0.08,
    }),
  );
  const leatherMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x121011,
      roughness: 0.56,
      metalness: 0.12,
    }),
  );
  const maskMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xf4efe6,
      map: maskTex,
      emissive: 0x26211d,
      emissiveIntensity: 0.24,
      roughness: 0.32,
      metalness: 0.06,
    }),
  );
  const brassMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xc9a048,
      emissive: 0x352508,
      emissiveIntensity: 0.25,
      roughness: 0.32,
      metalness: 0.86,
    }),
  );
  const ironKeyMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x7e848c,
      roughness: 0.42,
      metalness: 0.82,
    }),
  );
  const darkHeadMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x0b0b0d,
      roughness: 0.9,
      metalness: 0.05,
    }),
  );

  // Main upper rig pivots at waist/hips for subtle eerie sway
  const bodyRoot = new THREE.Group();
  root.add(bodyRoot);

  // Narrow tall legs hinged at hips (grounded boots at y = 0)
  const legGeo = tg(new THREE.CylinderGeometry(0.065, 0.048, 0.92, rad));
  const bootGeo = tg(new THREE.BoxGeometry(0.11, 0.1, 0.24));

  const legLPivot = new THREE.Group();
  legLPivot.position.set(-0.11, 0.96, 0);
  const legL = new THREE.Mesh(legGeo, coatMat);
  legL.position.y = -0.46;
  const bootL = new THREE.Mesh(bootGeo, leatherMat);
  bootL.position.set(0, -0.91, 0.06);
  legLPivot.add(legL, bootL);

  const legRPivot = new THREE.Group();
  legRPivot.position.set(0.11, 0.96, 0);
  const legR = new THREE.Mesh(legGeo, coatMat);
  legR.position.y = -0.46;
  const bootR = new THREE.Mesh(bootGeo, leatherMat);
  bootR.position.set(0, -0.91, 0.06);
  legRPivot.add(legR, bootR);

  bodyRoot.add(legLPivot, legRPivot);

  // Long thin coat skirt hanging from belt
  const coatSkirt = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.19, 0.3, 0.88, rad, 1, true)),
    coatMat,
  );
  coatSkirt.position.y = 0.78;
  bodyRoot.add(coatSkirt);

  // Upper torso pivot
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 1.18;
  bodyRoot.add(torsoPivot);

  const chest = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.24, 0.175, 0.82, rad)),
    coatMat,
  );
  chest.scale.set(1.05, 1, 0.72);
  chest.position.y = 0.38;
  torsoPivot.add(chest);

  // Caretaker belt + tarnished brass buckle
  const belt = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.19, 0.19, 0.075, rad)),
    leatherMat,
  );
  belt.scale.set(1.04, 1, 0.78);
  belt.position.y = 0.02;
  const buckle = new THREE.Mesh(tg(new THREE.BoxGeometry(0.08, 0.07, 0.03)), brassMat);
  buckle.position.set(0, 0.02, 0.155);
  torsoPivot.add(belt, buckle);

  // Narrow hunched shoulders & high upturned caretaker collar
  const shoulders = new THREE.Mesh(
    tg(new THREE.BoxGeometry(0.56, 0.11, 0.22)),
    coatMat,
  );
  shoulders.position.y = 0.79;
  const collar = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.14, 0.17, 0.16, rad, 1, true)),
    trimMat,
  );
  collar.position.set(0, 0.88, -0.01);
  torsoPivot.add(shoulders, collar);

  // Vertical row of tarnished brass coat buttons
  const btnGeo = tg(new THREE.SphereGeometry(0.018, 6, 5));
  for (let i = 0; i < 4; i++) {
    const btn = new THREE.Mesh(btnGeo, brassMat);
    btn.position.set(0, 0.22 + i * 0.15, 0.148 + i * 0.008);
    torsoPivot.add(btn);
  }

  // Swinging large brass keychain + 5 hanging keys on right hip
  const keyRingPivot = new THREE.Group();
  keyRingPivot.position.set(0.22, -0.01, 0.08);
  const ringLoop = new THREE.Mesh(
    tg(new THREE.TorusGeometry(0.068, 0.011, 6, 14)),
    brassMat,
  );
  ringLoop.position.y = -0.06;
  ringLoop.rotation.y = Math.PI * 0.5;
  keyRingPivot.add(ringLoop);

  const keyShaftGeo = tg(new THREE.CylinderGeometry(0.009, 0.008, 0.19, 4));
  const keyHeadGeo = tg(new THREE.TorusGeometry(0.024, 0.007, 4, 8));
  const keyTeethGeo = tg(new THREE.BoxGeometry(0.036, 0.028, 0.01));
  const keyAngles = [-0.42, -0.2, 0.02, 0.22, 0.42];
  for (let i = 0; i < keyAngles.length; i++) {
    const kGroup = new THREE.Group();
    const mat = i % 2 === 0 ? brassMat : ironKeyMat;
    const lenScale = 0.85 + (i % 3) * 0.16;
    kGroup.position.set((i - 2) * 0.022, -0.11, (i % 2 === 0 ? 1 : -1) * 0.018);
    kGroup.rotation.z = keyAngles[i] * 0.55;
    kGroup.rotation.x = keyAngles[i] * 0.28;

    const kHead = new THREE.Mesh(keyHeadGeo, mat);
    kHead.position.y = -0.015;
    const kShaft = new THREE.Mesh(keyShaftGeo, mat);
    kShaft.scale.y = lenScale;
    kShaft.position.y = -0.11 * lenScale;
    const kTeeth = new THREE.Mesh(keyTeethGeo, mat);
    kTeeth.position.set(0.018, -0.18 * lenScale, 0);
    kGroup.add(kHead, kShaft, kTeeth);
    keyRingPivot.add(kGroup);
  }
  torsoPivot.add(keyRingPivot);

  // Head & cracked porcelain mask
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.94, 0.02);
  const skull = new THREE.Mesh(
    tg(new THREE.SphereGeometry(0.155, isMobile ? 9 : 12, isMobile ? 8 : 10)),
    darkHeadMat,
  );
  skull.scale.set(0.86, 1.12, 0.92);
  skull.position.y = 0.11;

  // Slightly bowed flat-oval porcelain mask facing +Z
  const maskGeo = tg(
    new THREE.SphereGeometry(
      0.165,
      isMobile ? 10 : 14,
      isMobile ? 8 : 12,
      -Math.PI * 0.36,
      Math.PI * 0.72,
      Math.PI * 0.18,
      Math.PI * 0.64,
    ),
  );
  const mask = new THREE.Mesh(maskGeo, maskMat);
  mask.scale.set(0.86, 1.14, 0.66);
  mask.position.set(0, 0.11, 0.068);
  mask.rotation.y = Math.PI * 0.5;

  // Tall peaked caretaker cap brim (silhouettes the mask unmistakably from afar)
  const capCrown = new THREE.Mesh(
    tg(new THREE.CylinderGeometry(0.135, 0.125, 0.09, rad)),
    coatMat,
  );
  capCrown.position.set(0, 0.29, 0.0);
  const capBrim = new THREE.Mesh(
    tg(new THREE.BoxGeometry(0.24, 0.022, 0.16)),
    leatherMat,
  );
  capBrim.position.set(0, 0.255, 0.1);
  capBrim.rotation.x = 0.12;
  headPivot.add(skull, mask, capCrown, capBrim);
  torsoPivot.add(headPivot);

  // Articulated gaunt arms (upper arm + forearm + gloved hand)
  const upperArmGeo = tg(new THREE.CylinderGeometry(0.052, 0.04, 0.52, 5));
  const forearmGeo = tg(new THREE.CylinderGeometry(0.038, 0.03, 0.52, 5));
  const handGeo = tg(new THREE.BoxGeometry(0.055, 0.14, 0.08));

  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.3, 0.76, 0.01);
    const upper = new THREE.Mesh(upperArmGeo, coatMat);
    upper.position.y = -0.25;
    const forearmPivot = new THREE.Group();
    forearmPivot.position.y = -0.5;
    const fore = new THREE.Mesh(forearmGeo, coatMat);
    fore.position.y = -0.25;
    const hand = new THREE.Mesh(handGeo, leatherMat);
    hand.position.y = -0.54;
    forearmPivot.add(fore, hand);
    armPivot.add(upper, forearmPivot);
    torsoPivot.add(armPivot);
    return { armPivot, forearmPivot };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Small brass master key held in right hand when reaching for doors/wardrobes
  const handKey = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.008, 0.007, 0.24, 4)), brassMat);
  handKey.position.set(0, -0.58, 0.1);
  handKey.rotation.x = Math.PI * 0.5;
  rightArm.forearmPivot.add(handKey);

  // Ground shadow blob directly at feet to anchor silhouette on dark floors
  const shadowGeo = tg(new THREE.CircleGeometry(0.42, 12));
  shadowGeo.rotateX(-Math.PI * 0.5);
  const shadowMat = tm(
    new THREE.MeshBasicMaterial({
      color: 0x050507,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  root.visible = false;

  let stridePhase = 0;
  let lastStepSign = 1;
  let stepCb: (() => void) | null = null;

  const update = (
    dt: number,
    elapsed: number,
    phase: DoorkeeperAnimPhase,
    moveSpeed: number,
  ) => {
    const clampedDt = Math.min(0.08, Math.max(0.001, dt));
    const speedFactor = Math.min(2.2, moveSpeed / 2.2);
    const walking = moveSpeed > 0.12 && phase !== 'warning' && phase !== 'door' && phase !== 'wardrobe';

    if (walking) {
      stridePhase += clampedDt * (3.6 + speedFactor * 2.4);
      const s = Math.sin(stridePhase);
      if (s >= 0 && lastStepSign < 0 && stepCb) stepCb();
      lastStepSign = s >= 0 ? 1 : -1;
    } else {
      stridePhase += clampedDt * 1.4;
    }

    const s = Math.sin(stridePhase);
    const c = Math.cos(stridePhase);

    if (phase === 'door' || phase === 'wardrobe') {
      // Lean in slightly, raise right gloved hand forward holding the master key
      torsoPivot.rotation.x = THREE.MathUtils.damp(torsoPivot.rotation.x, 0.18, 8, clampedDt);
      torsoPivot.rotation.z = THREE.MathUtils.damp(torsoPivot.rotation.z, 0.04, 8, clampedDt);
      headPivot.rotation.z = THREE.MathUtils.damp(headPivot.rotation.z, -0.22, 8, clampedDt);
      headPivot.rotation.x = THREE.MathUtils.damp(headPivot.rotation.x, 0.08, 8, clampedDt);
      rightArm.armPivot.rotation.x = THREE.MathUtils.damp(rightArm.armPivot.rotation.x, -1.25, 10, clampedDt);
      rightArm.forearmPivot.rotation.x = THREE.MathUtils.damp(rightArm.forearmPivot.rotation.x, -0.35 + Math.sin(elapsed * 16) * 0.12, 12, clampedDt);
      leftArm.armPivot.rotation.x = THREE.MathUtils.damp(leftArm.armPivot.rotation.x, 0.12, 8, clampedDt);
      leftArm.forearmPivot.rotation.x = THREE.MathUtils.damp(leftArm.forearmPivot.rotation.x, -0.25, 8, clampedDt);
      legLPivot.rotation.x = THREE.MathUtils.damp(legLPivot.rotation.x, 0.05, 8, clampedDt);
      legRPivot.rotation.x = THREE.MathUtils.damp(legRPivot.rotation.x, -0.08, 8, clampedDt);
      keyRingPivot.rotation.z = Math.sin(elapsed * 14) * 0.28;
      keyRingPivot.rotation.x = Math.cos(elapsed * 11) * 0.22;
      bodyRoot.position.y = THREE.MathUtils.damp(bodyRoot.position.y, 0, 10, clampedDt);
      handKey.visible = true;
      return;
    }

    if (phase === 'warning' || phase === 'strike') {
      // Dramatic tall stare with crooked mask tilt & reaching arms
      const twitch = Math.sin(elapsed * 22) * 0.08;
      torsoPivot.rotation.x = THREE.MathUtils.damp(torsoPivot.rotation.x, phase === 'strike' ? 0.34 : 0.14, 12, clampedDt);
      torsoPivot.rotation.z = THREE.MathUtils.damp(torsoPivot.rotation.z, twitch * 0.4, 12, clampedDt);
      headPivot.rotation.z = THREE.MathUtils.damp(headPivot.rotation.z, 0.32 + twitch, 14, clampedDt);
      headPivot.rotation.x = THREE.MathUtils.damp(headPivot.rotation.x, -0.06, 10, clampedDt);
      leftArm.armPivot.rotation.x = THREE.MathUtils.damp(leftArm.armPivot.rotation.x, -1.15, 12, clampedDt);
      rightArm.armPivot.rotation.x = THREE.MathUtils.damp(rightArm.armPivot.rotation.x, -1.32, 12, clampedDt);
      leftArm.forearmPivot.rotation.x = THREE.MathUtils.damp(leftArm.forearmPivot.rotation.x, -0.28, 12, clampedDt);
      rightArm.forearmPivot.rotation.x = THREE.MathUtils.damp(rightArm.forearmPivot.rotation.x, -0.22, 12, clampedDt);
      legLPivot.rotation.x = THREE.MathUtils.damp(legLPivot.rotation.x, 0, 10, clampedDt);
      legRPivot.rotation.x = THREE.MathUtils.damp(legRPivot.rotation.x, 0, 10, clampedDt);
      keyRingPivot.rotation.z = Math.sin(elapsed * 16) * 0.35;
      keyRingPivot.rotation.x = Math.cos(elapsed * 12) * 0.25;
      handKey.visible = true;
      return;
    }

    const isChasing = phase === 'chase';
    const legAmp = walking ? (isChasing ? 0.56 : 0.34) : 0.02;
    const armAmp = walking ? (isChasing ? 0.48 : 0.22) : 0.03;

    legLPivot.rotation.x = THREE.MathUtils.damp(legLPivot.rotation.x, s * legAmp, 12, clampedDt);
    legRPivot.rotation.x = THREE.MathUtils.damp(legRPivot.rotation.x, -s * legAmp, 12, clampedDt);

    leftArm.armPivot.rotation.x = THREE.MathUtils.damp(leftArm.armPivot.rotation.x, -s * armAmp, 10, clampedDt);
    rightArm.armPivot.rotation.x = THREE.MathUtils.damp(rightArm.armPivot.rotation.x, s * armAmp + (isChasing ? -0.32 : 0), 10, clampedDt);
    leftArm.forearmPivot.rotation.x = THREE.MathUtils.damp(leftArm.forearmPivot.rotation.x, isChasing ? -0.45 : -0.18, 10, clampedDt);
    rightArm.forearmPivot.rotation.x = THREE.MathUtils.damp(rightArm.forearmPivot.rotation.x, isChasing ? -0.58 : -0.22, 10, clampedDt);

    torsoPivot.rotation.x = THREE.MathUtils.damp(torsoPivot.rotation.x, isChasing ? 0.22 : 0.06, 8, clampedDt);
    torsoPivot.rotation.z = THREE.MathUtils.damp(torsoPivot.rotation.z, walking ? c * 0.045 : Math.sin(elapsed * 0.9) * 0.02, 8, clampedDt);
    bodyRoot.position.y = walking ? Math.abs(s) * 0.045 : Math.sin(elapsed * 1.4) * 0.015;

    // Slow eerie tilted mask scan while patrolling; cocked intently while chasing
    const targetHeadZ = isChasing
      ? 0.22 + Math.sin(elapsed * 7.2) * 0.06
      : Math.sin(elapsed * 0.85) * 0.16;
    const targetHeadY = isChasing ? 0 : Math.sin(elapsed * 0.55) * 0.26;
    headPivot.rotation.z = THREE.MathUtils.damp(headPivot.rotation.z, targetHeadZ, 6, clampedDt);
    headPivot.rotation.y = THREE.MathUtils.damp(headPivot.rotation.y, targetHeadY, 5, clampedDt);
    headPivot.rotation.x = THREE.MathUtils.damp(headPivot.rotation.x, isChasing ? -0.06 : 0.03, 6, clampedDt);

    // Metallic keychain visibly swings in sync with caretaker stride
    const keySwing = walking ? (isChasing ? 0.42 : 0.22) : 0.04;
    keyRingPivot.rotation.x = THREE.MathUtils.damp(keyRingPivot.rotation.x, s * keySwing, 10, clampedDt);
    keyRingPivot.rotation.z = THREE.MathUtils.damp(keyRingPivot.rotation.z, c * keySwing * 0.65 + Math.sin(elapsed * 2.2) * 0.05, 10, clampedDt);
    handKey.visible = isChasing;
  };

  return {
    root,
    setStepCallback: (cb) => {
      stepCb = cb;
    },
    update,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
