import * as THREE from 'three';

export interface BehindYouRig {
  root: THREE.Group;
  update: (elapsed: number, watched: boolean, phase: 'lurk' | 'stalk' | 'warning' | 'strike') => void;
  dispose: () => void;
}

/**
 * Original lightweight non-bloody monster: "الواقف وراك".
 * Tall thin dark figure with a completely blank smooth pale-grey faceless oval head.
 * Dead still like a statue when watched; subtly twitches and glides when unseen.
 */
export function createBehindYouMonster(): BehindYouRig {
  const root = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const tg = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const tm = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const coatMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0x101114,
      roughness: 0.96,
      metalness: 0.04,
    }),
  );
  const faceMat = tm(
    new THREE.MeshStandardMaterial({
      color: 0xc2c6cc,
      emissive: 0x262930,
      emissiveIntensity: 0.25,
      roughness: 0.72,
      metalness: 0.02,
    }),
  );

  // Elongated narrow legs & tall coat torso
  const torso = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.16, 0.28, 1.85, 7)), coatMat);
  torso.position.y = 1.02;

  const shoulders = new THREE.Mesh(tg(new THREE.BoxGeometry(0.56, 0.16, 0.24)), coatMat);
  shoulders.position.y = 1.88;

  const neck = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.055, 0.07, 0.22, 6)), faceMat);
  neck.position.y = 2.02;

  // Smooth completely blank oval head (zero eyes, zero mouth)
  const head = new THREE.Mesh(tg(new THREE.SphereGeometry(0.18, 12, 10)), faceMat);
  head.scale.set(0.84, 1.18, 0.88);
  head.position.y = 2.24;

  const armGeo = tg(new THREE.CylinderGeometry(0.042, 0.028, 1.15, 5));
  const armL = new THREE.Mesh(armGeo, coatMat);
  armL.position.set(-0.29, 1.32, 0.04);
  armL.rotation.z = 0.07;

  const armR = new THREE.Mesh(armGeo, coatMat);
  armR.position.set(0.29, 1.32, 0.04);
  armR.rotation.z = -0.07;

  // Ground contact shadow disc to anchor silhouette on dark wood and tile floors
  const shadowGeo = tg(new THREE.CircleGeometry(0.38, 12));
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

  root.add(torso, shoulders, neck, head, armL, armR, contactShadow);
  root.visible = false;

  const update = (
    elapsed: number,
    watched: boolean,
    phase: 'lurk' | 'stalk' | 'warning' | 'strike',
  ) => {
    if (watched) {
      // Freeze completely like a haunting statue whenever anyone looks at it
      head.rotation.z = 0.08;
      armL.rotation.x = 0;
      armR.rotation.x = 0;
      return;
    }
    const tremor = phase === 'warning' ? 0.18 : 0.04;
    head.rotation.z = Math.sin(elapsed * (phase === 'warning' ? 18 : 3.2)) * tremor;
    armL.rotation.x = Math.sin(elapsed * 4.1) * 0.12 - (phase === 'warning' ? 0.35 : 0);
    armR.rotation.x = -Math.sin(elapsed * 4.1) * 0.12 - (phase === 'warning' ? 0.35 : 0);
  };

  return {
    root,
    update,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
