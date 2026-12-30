import * as THREE from 'three';

export interface GameToolCatalogItem {
  id:
    | 'alarm'
    | 'pan'
    | 'water_gun'
    | 'supply_crate'
    | 'flashlight'
    | 'banana'
    | 'key'
    | 'gate_key'
    | 'lantern'
    | 'matches'
    | 'candle';
  nameAr: string;
  usageAr: string;
  mapsAr: string;
}

/**
 * Only items, keys, and tools that genuinely exist in Mody zone right now.
 * Zero invented items.
 */
export const GAME_TOOLS_CATALOG: GameToolCatalogItem[] = [
  {
    id: 'alarm',
    nameAr: 'منبه',
    usageAr: 'يشد انتباه الوحش بموجة صوت قوية بعيد عنك (شحنتين).',
    mapsAr: 'كل المابات',
  },
  {
    id: 'pan',
    nameAr: 'مقلاية',
    usageAr: 'ضربة صوتية مضحكة تدوّخ الوحش ثانيتين (شحنتين).',
    mapsAr: 'كل المابات',
  },
  {
    id: 'water_gun',
    nameAr: 'مسدس مية',
    usageAr: 'يرش مية تبطّأ الوحش ٤ ثواني من غير دم (٣ شحنات).',
    mapsAr: 'كل المابات',
  },
  {
    id: 'supply_crate',
    nameAr: 'صندوق الشحن',
    usageAr: 'صندوق معدني متوزع في الماب بيزود شحنة لأداتك الدفاعية.',
    mapsAr: 'كل المابات',
  },
  {
    id: 'flashlight',
    nameAr: 'كشاف يدوي',
    usageAr: 'بينوّر الضلمة عشان تشوف طريقك، وبطاريته بتشحن لما تقفله.',
    mapsAr: 'كل المابات',
  },
  {
    id: 'banana',
    nameAr: 'قشر موز',
    usageAr: 'بترميه على الأرض كمقلب عشان أصحابك يتزحلقوا عليه.',
    mapsAr: 'كل المابات',
  },
  {
    id: 'key',
    nameAr: 'مفتاح الخروج',
    usageAr: 'بتجمعه مع أصحابك لفتح باب الخروج والهروب.',
    mapsAr: 'البيت · المستشفى · المدرسة · الغابة',
  },
  {
    id: 'gate_key',
    nameAr: 'جزء مفتاح البوابة',
    usageAr: 'جزئين متخبيين برّا سور المقابر عشان تفتح البوابة الرئيسية.',
    mapsAr: 'الغابة',
  },
  {
    id: 'lantern',
    nameAr: 'فانوس المقابر',
    usageAr: '٤ فوانيس بين القبور لازم تولعوها عشان تفتح المرحلة اللي بعدها.',
    mapsAr: 'الغابة',
  },
  {
    id: 'matches',
    nameAr: 'علبة الكبريت',
    usageAr: 'متخبية جوه البيت الصغير في المقابر عشان تولّع الشمعة.',
    mapsAr: 'الغابة',
  },
  {
    id: 'candle',
    nameAr: 'شمعة',
    usageAr: 'بتنور البيت الصغير بعد ما الباب يتقفل والنور يقطع.',
    mapsAr: 'الغابة',
  },
];

/**
 * Builds the exact same procedural 3D geometry/material silhouette used inside the game.
 */
export function buildToolPreviewGroup(id: GameToolCatalogItem['id']): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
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

  switch (id) {
    case 'supply_crate': {
      // Exact match to worldBuilder.ts pickup crate
      const bodyMat = tm(new THREE.MeshStandardMaterial({ color: 0x3b4238, roughness: 0.72, metalness: 0.42 }));
      const lidMat = tm(new THREE.MeshStandardMaterial({ color: 0x2f342d, roughness: 0.68, metalness: 0.5 }));
      const stripeMat = tm(new THREE.MeshStandardMaterial({ color: 0x9a7b3f, roughness: 0.85 }));
      const brassMat = tm(new THREE.MeshStandardMaterial({ color: 0xb08c48, roughness: 0.4, metalness: 0.78 }));
      const batMat = tm(new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.48, metalness: 0.62 }));

      const body = new THREE.Mesh(tg(new THREE.BoxGeometry(0.92, 0.48, 0.6)), bodyMat);
      body.position.y = -0.05;
      const lid = new THREE.Mesh(tg(new THREE.BoxGeometry(0.98, 0.1, 0.66)), lidMat);
      lid.position.y = 0.22;
      const strapGeo = tg(new THREE.BoxGeometry(0.12, 0.5, 0.63));
      const strapL = new THREE.Mesh(strapGeo, stripeMat);
      strapL.position.set(-0.28, -0.03, 0);
      const strapR = new THREE.Mesh(strapGeo, stripeMat);
      strapR.position.set(0.28, -0.03, 0);
      const latchGeo = tg(new THREE.BoxGeometry(0.09, 0.14, 0.05));
      const latchL = new THREE.Mesh(latchGeo, brassMat);
      latchL.position.set(-0.24, 0.14, 0.33);
      const latchR = new THREE.Mesh(latchGeo, brassMat);
      latchR.position.set(0.24, 0.14, 0.33);
      const handle = new THREE.Mesh(tg(new THREE.BoxGeometry(0.36, 0.07, 0.08)), lidMat);
      handle.position.set(0, 0.3, 0);
      const bat = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.09, 0.09, 0.26, 10)), batMat);
      bat.position.set(0.58, -0.16, 0.1);
      const cap = new THREE.Mesh(tg(new THREE.BoxGeometry(0.08, 0.05, 0.08)), brassMat);
      cap.position.set(0.58, 0, 0.1);
      group.add(body, lid, strapL, strapR, latchL, latchR, handle, bat, cap);
      group.scale.setScalar(1.05);
      break;
    }

    case 'key': {
      // Exact match to worldBuilder.ts collectible golden key
      const keyMat = tm(
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xb45309,
          emissiveIntensity: 0.45,
          metalness: 0.88,
          roughness: 0.22,
        }),
      );
      const ring = new THREE.Mesh(tg(new THREE.TorusGeometry(0.26, 0.068, 10, 20)), keyMat);
      ring.position.x = -0.26;
      const shaft = new THREE.Mesh(tg(new THREE.BoxGeometry(0.62, 0.095, 0.09)), keyMat);
      shaft.position.x = 0.22;
      const tooth1 = new THREE.Mesh(tg(new THREE.BoxGeometry(0.09, 0.16, 0.09)), keyMat);
      tooth1.position.set(0.42, -0.11, 0);
      const tooth2 = new THREE.Mesh(tg(new THREE.BoxGeometry(0.08, 0.12, 0.09)), keyMat);
      tooth2.position.set(0.28, -0.09, 0);
      group.add(ring, shaft, tooth1, tooth2);
      group.rotation.z = 0.35;
      group.scale.setScalar(1.15);
      break;
    }

    case 'gate_key': {
      // Exact match to HorrorViewport.tsx broken aged-brass gate key half on cloth rag
      const metalMat = tm(
        new THREE.MeshStandardMaterial({
          color: 0xb68d40,
          emissive: 0x3b2a0c,
          emissiveIntensity: 0.38,
          roughness: 0.36,
          metalness: 0.84,
        }),
      );
      const clothMat = tm(new THREE.MeshStandardMaterial({ color: 0x6b655c, roughness: 0.95 }));
      const rag = new THREE.Mesh(tg(new THREE.BoxGeometry(1.05, 0.05, 0.72)), clothMat);
      rag.position.y = -0.12;
      const ring = new THREE.Mesh(tg(new THREE.TorusGeometry(0.24, 0.06, 8, 18)), metalMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(-0.2, -0.02, 0);
      const shaft = new THREE.Mesh(tg(new THREE.BoxGeometry(0.56, 0.075, 0.13)), metalMat);
      shaft.position.set(0.2, -0.02, 0);
      const tooth = new THREE.Mesh(tg(new THREE.BoxGeometry(0.14, 0.075, 0.22)), metalMat);
      tooth.position.set(0.36, -0.02, 0.11);
      group.add(rag, ring, shaft, tooth);
      group.rotation.x = 0.42;
      break;
    }

    case 'banana': {
      // Exact match to worldBuilder.ts banana peel torus
      const bananaMat = tm(
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xa16207,
          emissiveIntensity: 0.22,
          roughness: 0.55,
        }),
      );
      const stemMat = tm(new THREE.MeshStandardMaterial({ color: 0x5c3d1e, roughness: 0.9 }));
      const peel = new THREE.Mesh(tg(new THREE.TorusGeometry(0.38, 0.125, 8, 18, Math.PI * 1.4)), bananaMat);
      peel.rotation.x = Math.PI * 0.4;
      const tip = new THREE.Mesh(tg(new THREE.BoxGeometry(0.11, 0.16, 0.11)), stemMat);
      tip.position.set(0.34, 0.14, -0.12);
      group.add(peel, tip);
      group.scale.setScalar(1.1);
      break;
    }

    case 'lantern': {
      // Exact match to worldBuilder.ts cemetery interactive lantern
      const ironMat = tm(new THREE.MeshStandardMaterial({ color: 0x2f2925, roughness: 0.6, metalness: 0.72 }));
      const gMat = tm(
        new THREE.MeshStandardMaterial({
          color: 0xffe49e,
          emissive: 0xff9f2e,
          emissiveIntensity: 1.35,
          roughness: 0.3,
        }),
      );
      const base = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.24, 0.3, 0.12, 8)), ironMat);
      base.position.y = -0.34;
      const glass = new THREE.Mesh(tg(new THREE.BoxGeometry(0.38, 0.52, 0.38)), gMat);
      glass.position.y = -0.02;
      const cap = new THREE.Mesh(tg(new THREE.ConeGeometry(0.36, 0.28, 6)), ironMat);
      cap.position.y = 0.38;
      const handle = new THREE.Mesh(tg(new THREE.TorusGeometry(0.14, 0.028, 6, 12, Math.PI)), ironMat);
      handle.position.y = 0.5;
      group.add(base, glass, cap, handle);
      group.scale.setScalar(1.05);
      break;
    }

    case 'matches': {
      const boxMat = tm(
        new THREE.MeshStandardMaterial({
          color: 0xd97706,
          emissive: 0x78350f,
          emissiveIntensity: 0.35,
          roughness: 0.68,
        }),
      );
      const stripMat = tm(new THREE.MeshStandardMaterial({ color: 0x5c2b1e, roughness: 0.9 }));
      const stickMat = tm(new THREE.MeshStandardMaterial({ color: 0xe6cfa8, roughness: 0.85 }));
      const tipMat = tm(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 }));

      const body = new THREE.Mesh(tg(new THREE.BoxGeometry(0.95, 0.3, 0.6)), boxMat);
      const strip = new THREE.Mesh(tg(new THREE.BoxGeometry(0.96, 0.16, 0.04)), stripMat);
      strip.position.z = 0.31;
      const stick = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.032, 0.032, 0.72, 6)), stickMat);
      stick.rotation.z = Math.PI / 2 - 0.18;
      stick.position.set(0.28, 0.26, 0.04);
      const head = new THREE.Mesh(tg(new THREE.SphereGeometry(0.068, 8, 8)), tipMat);
      head.position.set(0.62, 0.32, 0.04);
      group.add(body, strip, stick, head);
      group.rotation.x = 0.35;
      break;
    }

    case 'candle': {
      const waxMat = tm(new THREE.MeshStandardMaterial({ color: 0xf5ebd6, roughness: 0.7 }));
      const holderMat = tm(new THREE.MeshStandardMaterial({ color: 0x7d6538, metalness: 0.82, roughness: 0.34 }));
      const flameMat = tm(new THREE.MeshBasicMaterial({ color: 0xffd166 }));

      const plate = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.38, 0.3, 0.08, 14)), holderMat);
      plate.position.y = -0.36;
      const wax = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.16, 0.19, 0.66, 12)), waxMat);
      wax.position.y = 0.01;
      const flame = new THREE.Mesh(tg(new THREE.ConeGeometry(0.095, 0.28, 8)), flameMat);
      flame.position.y = 0.46;
      group.add(plate, wax, flame);
      break;
    }

    case 'flashlight': {
      const bodyMat = tm(new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.72, roughness: 0.36 }));
      const gripMat = tm(new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.85 }));
      const lensMat = tm(
        new THREE.MeshStandardMaterial({
          color: 0xfff4c4,
          emissive: 0xffd275,
          emissiveIntensity: 1.5,
          roughness: 0.15,
        }),
      );
      const handle = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.12, 0.13, 0.85, 12)), gripMat);
      handle.rotation.z = Math.PI / 2;
      const head = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.24, 0.14, 0.3, 14)), bodyMat);
      head.rotation.z = Math.PI / 2;
      head.position.x = 0.5;
      const lens = new THREE.Mesh(tg(new THREE.CircleGeometry(0.21, 14)), lensMat);
      lens.rotation.y = Math.PI / 2;
      lens.position.x = 0.66;
      const btn = new THREE.Mesh(tg(new THREE.BoxGeometry(0.16, 0.06, 0.08)), tm(new THREE.MeshStandardMaterial({ color: 0xd97706 })));
      btn.position.set(0.12, 0.13, 0);
      group.add(handle, head, lens, btn);
      group.rotation.z = 0.28;
      group.scale.setScalar(1.05);
      break;
    }

    case 'alarm': {
      const bodyMat = tm(new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.35, roughness: 0.42 }));
      const brassMat = tm(new THREE.MeshStandardMaterial({ color: 0xd4a44d, metalness: 0.85, roughness: 0.28 }));
      const faceMat = tm(new THREE.MeshStandardMaterial({ color: 0xfaf6ec, roughness: 0.8 }));
      const handMat = tm(new THREE.MeshStandardMaterial({ color: 0x18181b }));

      const body = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 16)), bodyMat);
      body.rotation.x = Math.PI / 2;
      const face = new THREE.Mesh(tg(new THREE.CircleGeometry(0.35, 16)), faceMat);
      face.position.z = 0.15;
      const handA = new THREE.Mesh(tg(new THREE.BoxGeometry(0.04, 0.24, 0.02)), handMat);
      handA.position.set(0, 0.08, 0.16);
      const handB = new THREE.Mesh(tg(new THREE.BoxGeometry(0.19, 0.035, 0.02)), handMat);
      handB.position.set(0.08, 0, 0.16);
      const bellGeo = tg(new THREE.SphereGeometry(0.17, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2));
      const bellL = new THREE.Mesh(bellGeo, brassMat);
      bellL.position.set(-0.34, 0.38, 0);
      bellL.rotation.z = 0.55;
      const bellR = new THREE.Mesh(bellGeo, brassMat);
      bellR.position.set(0.34, 0.38, 0);
      bellR.rotation.z = -0.55;
      const legGeo = tg(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 6));
      const legL = new THREE.Mesh(legGeo, brassMat);
      legL.position.set(-0.26, -0.44, 0);
      legL.rotation.z = -0.35;
      const legR = new THREE.Mesh(legGeo, brassMat);
      legR.position.set(0.26, -0.44, 0);
      legR.rotation.z = 0.35;
      group.add(body, face, handA, handB, bellL, bellR, legL, legR);
      break;
    }

    case 'pan': {
      const ironMat = tm(new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.78, roughness: 0.38 }));
      const rimMat = tm(new THREE.MeshStandardMaterial({ color: 0x8f7440, metalness: 0.72, roughness: 0.42 }));
      const dish = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.46, 0.4, 0.14, 18)), ironMat);
      dish.position.x = -0.18;
      const handle = new THREE.Mesh(tg(new THREE.BoxGeometry(0.68, 0.075, 0.12)), rimMat);
      handle.position.set(0.54, 0.05, 0);
      handle.rotation.z = 0.18;
      group.add(dish, handle);
      group.rotation.x = 0.65;
      group.scale.setScalar(1.02);
      break;
    }

    case 'water_gun': {
      const bodyMat = tm(new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35, metalness: 0.18 }));
      const accentMat = tm(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42 }));
      const barrel = new THREE.Mesh(tg(new THREE.BoxGeometry(0.86, 0.22, 0.16)), bodyMat);
      barrel.position.set(0.1, 0.08, 0);
      const tank = new THREE.Mesh(tg(new THREE.CylinderGeometry(0.14, 0.14, 0.48, 12)), accentMat);
      tank.rotation.z = Math.PI / 2;
      tank.position.set(-0.08, 0.28, 0);
      const grip = new THREE.Mesh(tg(new THREE.BoxGeometry(0.16, 0.42, 0.14)), bodyMat);
      grip.position.set(-0.16, -0.18, 0);
      grip.rotation.z = 0.22;
      const nozzle = new THREE.Mesh(tg(new THREE.ConeGeometry(0.08, 0.18, 10)), accentMat);
      nozzle.rotation.z = -Math.PI / 2;
      nozzle.position.set(0.6, 0.08, 0);
      group.add(barrel, tank, grip, nozzle);
      group.scale.setScalar(1.05);
      break;
    }
  }

  return {
    group,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
