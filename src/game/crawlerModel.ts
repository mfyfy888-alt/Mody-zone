import * as THREE from 'three';

export type CrawlerAnimState = 'patrol' | 'alert' | 'chase' | 'catching' | 'stunned';

export interface CrawlerRig {
  root: THREE.Group;
  update: (
    dt: number,
    elapsed: number,
    state: CrawlerAnimState,
    moveSpeed: number,
    forceFaceCamera?: boolean,
  ) => void;
  setLastStrideStep: (cb: (() => void) | null) => void;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Procedural dirty wrapped white bandage/cloth texture (zero blood, zero external assets).
 */
function createDirtyBandageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(707);

  ctx.fillStyle = '#d3cdc7';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle grime clouds
  for (let i = 0; i < 65; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 10 + rand() * 34;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    const shade = rand() > 0.5 ? 'rgba(92,86,80,0.16)' : 'rgba(65,60,56,0.14)';
    g.addColorStop(0, shade);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Diagonal wrapped cloth seams
  for (let y = -40; y < 300; y += 22) {
    ctx.save();
    ctx.translate(128, y);
    ctx.rotate((rand() - 0.5) * 0.36);
    ctx.fillStyle = `rgba(54,48,44,${0.26 + rand() * 0.2})`;
    ctx.fillRect(-180, -2, 360, 3);
    ctx.fillStyle = `rgba(242,238,232,${0.25 + rand() * 0.2})`;
    ctx.fillRect(-180, 1, 360, 5);
    ctx.restore();
  }

  // Fine cloth weave lines
  ctx.strokeStyle = 'rgba(70,65,60,0.08)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 256; i += 4) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds "الزحّاف" (The Crawler) purely with lightweight Three.js procedural geometry:
 * - Very tall, gaunt pale humanoid silhouette wrapped in dirty white cloth
 * - Black cables/wires coiled around neck, torso, arms, wrists, and legs
 * - Completely smooth oval featureless head (no eyes, no mouth)
 * - Long spindly claw-like fingers (no blood)
 * - Articulated shoulder, elbow, wrist, hip, knee, ankle, spine, and neck joints
 */
export function createCrawlerMonster(isMobile = false): CrawlerRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const bandageTex = createDirtyBandageTexture();
  textures.push(bandageTex);

  const radialSeg = isMobile ? 5 : 6;
  const sphereW = isMobile ? 8 : 11;
  const sphereH = isMobile ? 7 : 9;
  const tubeRadSeg = 4;

  // Varied PBR roughness for visual separation: matte cloth vs semi-smooth head vs glossy black wires
  const bandageMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6cfc9,
      map: bandageTex,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const tornClothMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2bab2,
      map: bandageTex,
      roughness: 0.95,
      metalness: 0.01,
      side: THREE.DoubleSide,
    }),
  );
  const headMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe3ddd8,
      roughness: 0.56,
      metalness: 0.04,
    }),
  );
  const wireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0e0f12,
      roughness: 0.28,
      metalness: 0.55,
    }),
  );
  const clawMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbcb3ac,
      roughness: 0.44,
      metalness: 0.08,
    }),
  );

  // Helper to wrap black cables tightly/loosely around any limb or torso
  const addWireCoil = (
    parent: THREE.Object3D,
    points: THREE.Vector3[],
    radius = 0.011,
    tubularSeg = 14,
  ) => {
    const curve = new THREE.CatmullRomCurve3(points);
    const geo = trackGeo(new THREE.TubeGeometry(curve, tubularSeg, radius, tubeRadSeg, false));
    const mesh = new THREE.Mesh(geo, wireMat);
    parent.add(mesh);
  };

  // Helper to add thin frayed cloth strip hanging off joints
  const tornGeo = trackGeo(new THREE.ConeGeometry(0.036, 0.24, 3));
  const addTornStrip = (
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    rx = 0,
    rz = 0,
    scaleY = 1,
  ) => {
    const strip = new THREE.Mesh(tornGeo, tornClothMat);
    strip.position.set(x, y, z);
    strip.rotation.set(Math.PI + rx, 0, rz);
    strip.scale.set(1, scaleY, 0.18);
    parent.add(strip);
  };

  const root = new THREE.Group();
  root.name = 'TheCrawler';

  // Pelvis pivot (world-relative height changes between crawling ~0.62m and standing ~1.28m)
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.62, 0);
  root.add(pelvis);

  const pelvisMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.115, 0.088, 0.19, radialSeg)),
    bandageMat,
  );
  pelvisMesh.scale.set(1.18, 1, 0.72);
  pelvis.add(pelvisMesh);

  // Spine pivot (pitches horizontal when crawling, vertical when standing)
  const spinePivot = new THREE.Group();
  spinePivot.position.set(0, 0.09, 0);
  pelvis.add(spinePivot);

  // Narrow gaunt waist/abdomen
  const waistMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.11, 0.092, 0.32, radialSeg)),
    bandageMat,
  );
  waistMesh.position.set(0, 0.16, 0);
  waistMesh.scale.set(1.1, 1, 0.72);
  spinePivot.add(waistMesh);

  // Chest / ribcage group
  const chest = new THREE.Group();
  chest.position.set(0, 0.34, 0);
  spinePivot.add(chest);

  const torsoMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.175, 0.108, 0.42, radialSeg)),
    bandageMat,
  );
  torsoMesh.position.set(0, 0.2, 0);
  torsoMesh.scale.set(1.18, 1, 0.66);
  chest.add(torsoMesh);

  // Criss-crossing bandage straps across chest for unmistakable silhouette
  const strapGeo = trackGeo(new THREE.TorusGeometry(0.155, 0.022, 3, 10));
  const strap1 = new THREE.Mesh(strapGeo, tornClothMat);
  strap1.position.set(0, 0.22, 0);
  strap1.rotation.set(Math.PI / 2 + 0.35, 0.25, 0.4);
  strap1.scale.set(1.22, 0.78, 1);
  chest.add(strap1);

  const strap2 = new THREE.Mesh(strapGeo, tornClothMat);
  strap2.position.set(0, 0.14, 0);
  strap2.rotation.set(Math.PI / 2 - 0.35, -0.22, -0.35);
  strap2.scale.set(1.05, 0.72, 1);
  chest.add(strap2);

  // Black wires wrapping waist & chest + dangling loops matching reference image
  addWireCoil(
    spinePivot,
    [
      new THREE.Vector3(-0.12, 0.08, 0.09),
      new THREE.Vector3(0.08, 0.22, 0.11),
      new THREE.Vector3(0.16, 0.42, 0.04),
      new THREE.Vector3(0.05, 0.56, -0.11),
      new THREE.Vector3(-0.17, 0.48, -0.05),
      new THREE.Vector3(-0.14, 0.3, 0.11),
      new THREE.Vector3(0.11, 0.12, -0.09),
    ],
    0.012,
    20,
  );
  addWireCoil(
    chest,
    [
      new THREE.Vector3(-0.2, 0.36, 0.02),
      new THREE.Vector3(-0.27, 0.18, 0.08),
      new THREE.Vector3(-0.16, 0.02, 0.12),
      new THREE.Vector3(0.06, -0.06, 0.09),
      new THREE.Vector3(0.22, 0.16, -0.07),
      new THREE.Vector3(0.18, 0.37, -0.04),
    ],
    0.01,
    18,
  );
  // Torn strips hanging from ribs/shoulders
  addTornStrip(chest, -0.19, 0.36, 0.05, 0.1, -0.16, 1.1);
  addTornStrip(chest, 0.2, 0.35, 0.04, -0.08, 0.18, 0.95);
  addTornStrip(pelvis, -0.12, -0.04, 0.06, 0.05, -0.08, 1.15);

  // Neck + Smooth Featureless Oval Head (NO eyes, NO mouth!)
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.41, 0.01);
  chest.add(neckPivot);

  const neckMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.052, 0.064, 0.2, radialSeg)),
    bandageMat,
  );
  neckMesh.position.set(0, 0.1, 0);
  neckPivot.add(neckMesh);

  // Tight coiled black wire rings around neck with trailing back arc
  addWireCoil(
    neckPivot,
    [
      new THREE.Vector3(-0.07, 0.03, 0.02),
      new THREE.Vector3(0.02, 0.06, 0.07),
      new THREE.Vector3(0.07, 0.1, -0.02),
      new THREE.Vector3(-0.02, 0.14, -0.075),
      new THREE.Vector3(-0.075, 0.16, 0.02),
      new THREE.Vector3(0.09, 0.08, -0.11),
      new THREE.Vector3(0.16, -0.08, -0.08),
    ],
    0.011,
    18,
  );

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.22, 0.01);
  neckPivot.add(headGroup);

  // Smooth pale oval head — strictly featureless (no eyes, no mouth)
  const headMesh = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.125, sphereW, sphereH)),
    headMat,
  );
  headMesh.scale.set(0.82, 1.28, 0.92);
  headMesh.position.set(0, 0.11, 0.02);
  headGroup.add(headMesh);

  // Shared limb geometries (thin gaunt proportions matching reference image)
  const upperArmGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.034, 0.48, radialSeg));
  const forearmGeo = trackGeo(new THREE.CylinderGeometry(0.033, 0.026, 0.46, radialSeg));
  const palmGeo = trackGeo(new THREE.BoxGeometry(0.065, 0.1, 0.03));
  const clawGeo = trackGeo(new THREE.ConeGeometry(0.012, 0.27, 4));

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.22, 0.36, 0);
    chest.add(shoulder);

    const jointBall = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.046, 6, 5)),
      bandageMat,
    );
    shoulder.add(jointBall);

    const upperArm = new THREE.Mesh(upperArmGeo, bandageMat);
    upperArm.position.set(0, -0.24, 0);
    shoulder.add(upperArm);

    addWireCoil(
      shoulder,
      [
        new THREE.Vector3(side * 0.04, -0.05, 0.03),
        new THREE.Vector3(-side * 0.045, -0.18, -0.035),
        new THREE.Vector3(side * 0.048, -0.31, 0.03),
        new THREE.Vector3(-side * 0.038, -0.43, -0.02),
      ],
      0.009,
      10,
    );
    addTornStrip(shoulder, side * 0.04, -0.16, 0.02, 0, side * 0.12, 0.72);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.48, 0);
    shoulder.add(elbow);

    const elbowBall = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.034, 5, 4)),
      bandageMat,
    );
    elbow.add(elbowBall);

    const forearm = new THREE.Mesh(forearmGeo, bandageMat);
    forearm.position.set(0, -0.23, 0);
    elbow.add(forearm);

    // Wrist black cable wrap
    addWireCoil(
      elbow,
      [
        new THREE.Vector3(0.034, -0.36, 0),
        new THREE.Vector3(0, -0.4, 0.034),
        new THREE.Vector3(-0.034, -0.42, 0),
        new THREE.Vector3(0, -0.44, -0.034),
      ],
      0.009,
      8,
    );

    const wrist = new THREE.Group();
    wrist.position.set(0, -0.46, 0);
    elbow.add(wrist);

    const palm = new THREE.Mesh(palmGeo, headMat);
    palm.position.set(0, -0.05, 0);
    wrist.add(palm);

    // 5 very long claw-like fingers splayed outward (zero blood)
    for (let f = 0; f < 5; f++) {
      const spread = (f - 2) * 0.17;
      const lenScale = f === 0 ? 0.76 : f === 2 ? 1.15 : f === 1 || f === 3 ? 1.02 : 0.88;
      const finger = new THREE.Mesh(clawGeo, clawMat);
      finger.position.set((f - 2) * 0.014, -0.1 - 0.11 * lenScale, f === 0 ? 0.012 : 0.006);
      finger.rotation.set(Math.PI + 0.18, 0, spread * side);
      finger.scale.set(1, lenScale, 1);
      wrist.add(finger);
    }

    return { shoulder, elbow, wrist };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Shared leg geometries (extra long gaunt limbs)
  const thighGeo = trackGeo(new THREE.CylinderGeometry(0.058, 0.042, 0.56, radialSeg));
  const shinGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.03, 0.58, radialSeg));
  const footGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.055, 0.2));

  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.1, -0.08, 0);
    pelvis.add(hip);

    const thigh = new THREE.Mesh(thighGeo, bandageMat);
    thigh.position.set(0, -0.28, 0);
    hip.add(thigh);

    addWireCoil(
      hip,
      [
        new THREE.Vector3(side * 0.06, -0.08, 0.04),
        new THREE.Vector3(-side * 0.055, -0.24, -0.05),
        new THREE.Vector3(side * 0.052, -0.4, 0.04),
        new THREE.Vector3(-side * 0.045, -0.52, -0.03),
      ],
      0.01,
      10,
    );

    const knee = new THREE.Group();
    knee.position.set(0, -0.56, 0);
    hip.add(knee);

    const kneeBall = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.042, 5, 4)),
      bandageMat,
    );
    knee.add(kneeBall);

    const shin = new THREE.Mesh(shinGeo, bandageMat);
    shin.position.set(0, -0.29, 0);
    knee.add(shin);

    addWireCoil(
      knee,
      [
        new THREE.Vector3(-side * 0.04, -0.1, 0.03),
        new THREE.Vector3(side * 0.042, -0.28, -0.035),
        new THREE.Vector3(-side * 0.036, -0.48, 0.025),
      ],
      0.009,
      9,
    );
    addTornStrip(knee, side * 0.04, -0.18, -0.02, -0.08, side * 0.1, 0.65);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.58, 0);
    knee.add(ankle);

    const foot = new THREE.Mesh(footGeo, headMat);
    foot.position.set(0, -0.025, 0.065);
    ankle.add(foot);

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Animation state
  let gaitPhase = 0;
  let lastHalfCycle = 0;
  let twitchTimer = 0.4;
  let twitchTargetYaw = 0;
  let twitchTargetRoll = 0;
  let twitchTargetPitch = 0;
  let headYaw = 0;
  let headRoll = 0;
  let headPitch = 0;
  let strideCallback: (() => void) | null = null;

  const update = (
    dt: number,
    elapsed: number,
    state: CrawlerAnimState,
    moveSpeed: number,
    forceFaceCamera = false,
  ) => {
    const isStanding = state === 'catching';
    const isAlert = state === 'alert';
    const isChasing = state === 'chase';
    const isStunned = state === 'stunned';

    // Advance crawl cycle smoothly based on speed
    if (state === 'patrol' || state === 'chase') {
      const rate = isChasing ? 10.5 : Math.max(3.6, moveSpeed * 2.5);
      gaitPhase += dt * rate;
      const half = Math.floor(gaitPhase / Math.PI);
      if (half > lastHalfCycle) {
        lastHalfCycle = half;
        strideCallback?.();
      }
    }

    // Sudden erratic head twitches & snaps (faster when alert/chase/catching)
    twitchTimer -= dt;
    if (twitchTimer <= 0) {
      if (isStanding) {
        twitchTimer = 0.09 + Math.random() * 0.14;
        twitchTargetYaw = (Math.random() - 0.5) * 0.5;
        twitchTargetRoll = (Math.random() - 0.5) * 0.58;
        twitchTargetPitch = (Math.random() - 0.5) * 0.3;
      } else if (isAlert || isStunned) {
        twitchTimer = 0.14 + Math.random() * 0.25;
        twitchTargetYaw = (Math.random() - 0.5) * 1.1;
        twitchTargetRoll = (Math.random() - 0.5) * 0.72;
        twitchTargetPitch = -0.15 + (Math.random() - 0.5) * 0.35;
      } else if (isChasing) {
        twitchTimer = 0.18 + Math.random() * 0.28;
        twitchTargetYaw = (Math.random() - 0.5) * 0.65;
        twitchTargetRoll = (Math.random() - 0.5) * 0.5;
        twitchTargetPitch = (Math.random() - 0.5) * 0.22;
      } else {
        twitchTimer = 0.45 + Math.random() * 1.1;
        twitchTargetYaw = (Math.random() - 0.5) * 0.55;
        twitchTargetRoll = (Math.random() - 0.5) * 0.42;
        twitchTargetPitch = (Math.random() - 0.5) * 0.2;
      }
    }
    const headSnapLambda = isStanding || isAlert ? 24 : 16;
    headYaw = THREE.MathUtils.damp(headYaw, twitchTargetYaw, headSnapLambda, dt);
    headRoll = THREE.MathUtils.damp(headRoll, twitchTargetRoll, headSnapLambda, dt);
    headPitch = THREE.MathUtils.damp(headPitch, twitchTargetPitch, headSnapLambda, dt);

    const damp = (cur: number, target: number, lambda: number) =>
      THREE.MathUtils.damp(cur, target, lambda, dt);

    if (isStanding) {
      // STANDS TALL ON TWO LEGS for catching / face jumpscare (no blood!)
      const jitter = Math.sin(elapsed * 42) * 0.03;
      pelvis.position.y = damp(pelvis.position.y, 1.24, 14);
      pelvis.position.x = damp(pelvis.position.x, jitter * 0.5, 22);
      pelvis.rotation.x = damp(pelvis.rotation.x, 0.04, 14);
      pelvis.rotation.z = damp(pelvis.rotation.z, jitter * 0.9, 20);

      spinePivot.rotation.x = damp(spinePivot.rotation.x, forceFaceCamera ? 0.16 : 0.08, 14);
      spinePivot.rotation.y = damp(spinePivot.rotation.y, 0, 14);

      neckPivot.rotation.x = damp(neckPivot.rotation.x, -0.1 + headPitch, 20);
      neckPivot.rotation.y = headYaw;
      neckPivot.rotation.z = headRoll;

      // Arms raised wide and reaching forward with clawed fingers
      leftArm.shoulder.rotation.x = damp(leftArm.shoulder.rotation.x, -1.45 + jitter, 16);
      leftArm.shoulder.rotation.z = damp(leftArm.shoulder.rotation.z, -0.42, 16);
      leftArm.elbow.rotation.x = damp(leftArm.elbow.rotation.x, -0.55, 16);
      leftArm.wrist.rotation.x = damp(leftArm.wrist.rotation.x, 0.28, 16);

      rightArm.shoulder.rotation.x = damp(rightArm.shoulder.rotation.x, -1.48 - jitter, 16);
      rightArm.shoulder.rotation.z = damp(rightArm.shoulder.rotation.z, 0.42, 16);
      rightArm.elbow.rotation.x = damp(rightArm.elbow.rotation.x, -0.52, 16);
      rightArm.wrist.rotation.x = damp(rightArm.wrist.rotation.x, 0.28, 16);

      // Legs straight / slightly bent supporting upright posture
      leftLeg.hip.rotation.x = damp(leftLeg.hip.rotation.x, -0.06, 14);
      leftLeg.knee.rotation.x = damp(leftLeg.knee.rotation.x, 0.12, 14);
      leftLeg.ankle.rotation.x = damp(leftLeg.ankle.rotation.x, -0.06, 14);

      rightLeg.hip.rotation.x = damp(rightLeg.hip.rotation.x, -0.06, 14);
      rightLeg.knee.rotation.x = damp(rightLeg.knee.rotation.x, 0.12, 14);
      rightLeg.ankle.rotation.x = damp(rightLeg.ankle.rotation.x, -0.06, 14);
    } else if (isAlert || isStunned) {
      // Crouched pause on all fours, listening intently (1s pause on sound!) with erratic head snaps
      const tremble = Math.sin(elapsed * 28) * 0.02;
      pelvis.position.y = damp(pelvis.position.y, isStunned ? 0.48 : 0.56, 12);
      pelvis.position.x = damp(pelvis.position.x, tremble, 18);
      pelvis.rotation.x = damp(pelvis.rotation.x, 1.38, 12);
      pelvis.rotation.z = damp(pelvis.rotation.z, 0, 12);

      spinePivot.rotation.x = damp(spinePivot.rotation.x, isAlert ? -0.18 : 0.25, 12);
      spinePivot.rotation.y = damp(spinePivot.rotation.y, 0, 12);

      neckPivot.rotation.x = damp(neckPivot.rotation.x, -1.05 + headPitch, 20);
      neckPivot.rotation.y = headYaw;
      neckPivot.rotation.z = headRoll;

      leftArm.shoulder.rotation.x = damp(leftArm.shoulder.rotation.x, -1.15, 12);
      leftArm.shoulder.rotation.z = damp(leftArm.shoulder.rotation.z, -0.22, 12);
      leftArm.elbow.rotation.x = damp(leftArm.elbow.rotation.x, -0.58, 12);
      leftArm.wrist.rotation.x = damp(leftArm.wrist.rotation.x, -0.8, 12);

      rightArm.shoulder.rotation.x = damp(rightArm.shoulder.rotation.x, -1.15, 12);
      rightArm.shoulder.rotation.z = damp(rightArm.shoulder.rotation.z, 0.22, 12);
      rightArm.elbow.rotation.x = damp(rightArm.elbow.rotation.x, -0.58, 12);
      rightArm.wrist.rotation.x = damp(rightArm.wrist.rotation.x, -0.8, 12);

      leftLeg.hip.rotation.x = damp(leftLeg.hip.rotation.x, -1.65, 12);
      leftLeg.knee.rotation.x = damp(leftLeg.knee.rotation.x, 1.35, 12);
      leftLeg.ankle.rotation.x = damp(leftLeg.ankle.rotation.x, -1.0, 12);

      rightLeg.hip.rotation.x = damp(rightLeg.hip.rotation.x, -1.65, 12);
      rightLeg.knee.rotation.x = damp(rightLeg.knee.rotation.x, 1.35, 12);
      rightLeg.ankle.rotation.x = damp(rightLeg.ankle.rotation.x, -1.0, 12);
    } else {
      // CRAWLING ON ALL FOURS with alternating articulated shoulder, elbow, hip, knee gait
      const strideAmp = isChasing ? 0.56 : 0.36;
      const sL = Math.sin(gaitPhase);
      const sR = Math.sin(gaitPhase + Math.PI);
      const liftL = Math.max(0, Math.cos(gaitPhase));
      const liftR = Math.max(0, Math.cos(gaitPhase + Math.PI));

      const bodyBounce = Math.abs(Math.sin(gaitPhase)) * (isChasing ? 0.08 : 0.035);
      pelvis.position.y = damp(pelvis.position.y, (isChasing ? 0.52 : 0.58) + bodyBounce, 14);
      pelvis.position.x = damp(pelvis.position.x, sL * (isChasing ? 0.05 : 0.025), 14);
      pelvis.rotation.x = damp(pelvis.rotation.x, isChasing ? 1.48 : 1.4, 12);
      pelvis.rotation.z = damp(pelvis.rotation.z, sL * 0.08, 12);

      spinePivot.rotation.x = damp(spinePivot.rotation.x, isChasing ? -0.14 : -0.06, 12);
      spinePivot.rotation.y = damp(spinePivot.rotation.y, -sL * 0.14, 12);

      // Head looks forward along the floor with eerie twitching snaps
      neckPivot.rotation.x = damp(neckPivot.rotation.x, -1.1 + headPitch, 18);
      neckPivot.rotation.y = headYaw;
      neckPivot.rotation.z = headRoll;

      // Diagonal crawl: Left arm pairs with Right leg, Right arm pairs with Left leg
      // Left Arm
      leftArm.shoulder.rotation.x = damp(leftArm.shoulder.rotation.x, -1.25 - sL * strideAmp, 16);
      leftArm.shoulder.rotation.z = damp(leftArm.shoulder.rotation.z, -0.22 - liftL * 0.08, 14);
      leftArm.elbow.rotation.x = damp(leftArm.elbow.rotation.x, -0.45 - liftL * 0.72, 16);
      leftArm.wrist.rotation.x = damp(leftArm.wrist.rotation.x, -0.82 + liftL * 0.45, 16);

      // Right Arm
      rightArm.shoulder.rotation.x = damp(rightArm.shoulder.rotation.x, -1.25 - sR * strideAmp, 16);
      rightArm.shoulder.rotation.z = damp(rightArm.shoulder.rotation.z, 0.22 + liftR * 0.08, 14);
      rightArm.elbow.rotation.x = damp(rightArm.elbow.rotation.x, -0.45 - liftR * 0.72, 16);
      rightArm.wrist.rotation.x = damp(rightArm.wrist.rotation.x, -0.82 + liftR * 0.45, 16);

      // Left Leg (paired opposite left arm = sR)
      leftLeg.hip.rotation.x = damp(leftLeg.hip.rotation.x, -1.55 + sR * strideAmp * 0.9, 16);
      leftLeg.knee.rotation.x = damp(leftLeg.knee.rotation.x, 1.18 + liftR * 0.65, 16);
      leftLeg.ankle.rotation.x = damp(leftLeg.ankle.rotation.x, -0.95 + liftR * 0.3, 14);

      // Right Leg (paired opposite right arm = sL)
      rightLeg.hip.rotation.x = damp(rightLeg.hip.rotation.x, -1.55 + sL * strideAmp * 0.9, 16);
      rightLeg.knee.rotation.x = damp(rightLeg.knee.rotation.x, 1.18 + liftL * 0.65, 16);
      rightLeg.ankle.rotation.x = damp(rightLeg.ankle.rotation.x, -0.95 + liftL * 0.3, 14);
    }
  };

  return {
    root,
    update,
    setLastStrideStep: (cb) => {
      strideCallback = cb;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
