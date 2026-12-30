import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function finalizeLinearTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface HouseTextures {
  woodFloor: THREE.CanvasTexture;
  woodFloorBump: THREE.CanvasTexture;
  tileFloor: THREE.CanvasTexture;
  stoneFloor: THREE.CanvasTexture;
  plasterWall: THREE.CanvasTexture;
  plasterWallBump: THREE.CanvasTexture;
  ceiling: THREE.CanvasTexture;
  doorWood: THREE.CanvasTexture;
  wardrobeWood: THREE.CanvasTexture;
  rug: THREE.CanvasTexture;
  exitSign: THREE.CanvasTexture;
  dispose: () => void;
}

function createScaledCanvas(logicalW: number, logicalH: number, scale: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(16, Math.round(logicalW * scale));
  canvas.height = Math.max(16, Math.round(logicalH * scale));
  const ctx = canvas.getContext('2d')!;
  if (scale !== 1) ctx.scale(scale, scale);
  return { canvas, ctx };
}

export function createHouseTextures(maxAnisotropy: number, lowPerf = false): HouseTextures {
  const aniso = Math.min(lowPerf ? 2 : 4, Math.max(1, maxAnisotropy));
  const texScale = lowPerf ? 0.5 : 1;

  // 1. Weathered dark wood floorboards + bump
  const { canvas: woodCanvas, ctx: wctx } = createScaledCanvas(512, 512, texScale);
  const { canvas: woodBumpCanvas, ctx: wbctx } = createScaledCanvas(512, 512, texScale);
  const wrand = seededRand(101);

  const plankCount = 8;
  const plankH = 512 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const y = i * plankH;
    const tone = 42 + Math.floor(wrand() * 20);
    wctx.fillStyle = `rgb(${tone + 14}, ${tone}, ${Math.max(18, tone - 12)})`;
    wctx.fillRect(0, y, 512, plankH);

    wbctx.fillStyle = `rgb(${155 + Math.floor(wrand() * 25)}, ${155}, ${155})`;
    wbctx.fillRect(0, y, 512, plankH);

    // Subtle grain streaks
    for (let g = 0; g < 26; g++) {
      const gy = y + wrand() * plankH;
      const alpha = 0.08 + wrand() * 0.14;
      wctx.fillStyle = wrand() > 0.5 ? `rgba(20,12,8,${alpha})` : `rgba(110,82,58,${alpha * 0.7})`;
      wctx.fillRect(0, gy, 512, 1 + wrand() * 2);
      wbctx.fillStyle = `rgba(90,90,90,${alpha})`;
      wbctx.fillRect(0, gy, 512, 1);
    }

    // Joint & plank gap
    wctx.fillStyle = '#140e0a';
    wctx.fillRect(0, y, 512, 3);
    wbctx.fillStyle = '#181818';
    wbctx.fillRect(0, y, 512, 4);

    const jointX = Math.floor(((i * 173 + 90) % 440) + 36);
    wctx.fillRect(jointX, y, 3, plankH);
    wbctx.fillRect(jointX, y, 4, plankH);

    // Nails
    wctx.fillStyle = '#1e1915';
    wctx.beginPath();
    wctx.arc(jointX + 10, y + 12, 2.5, 0, Math.PI * 2);
    wctx.arc(jointX + 10, y + plankH - 12, 2.5, 0, Math.PI * 2);
    wctx.fill();
  }
  // Dust/grime blotches
  for (let d = 0; d < 18; d++) {
    const gx = wrand() * 512;
    const gy = wrand() * 512;
    const r = 24 + wrand() * 64;
    const grad = wctx.createRadialGradient(gx, gy, 4, gx, gy, r);
    grad.addColorStop(0, 'rgba(18,16,13,0.28)');
    grad.addColorStop(1, 'rgba(18,16,13,0)');
    wctx.fillStyle = grad;
    wctx.fillRect(gx - r, gy - r, r * 2, r * 2);
  }

  // 2. Old cracked kitchen checkerboard tiles
  const { canvas: tileCanvas, ctx: tctx } = createScaledCanvas(512, 512, texScale);
  const trand = seededRand(202);
  const tSize = 64;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const dark = (row + col) % 2 === 0;
      const base = dark ? 34 + Math.floor(trand() * 10) : 78 + Math.floor(trand() * 16);
      tctx.fillStyle = dark ? `rgb(${base},${base + 2},${base + 1})` : `rgb(${base},${base - 2},${base - 8})`;
      tctx.fillRect(col * tSize, row * tSize, tSize, tSize);
      tctx.strokeStyle = '#181816';
      tctx.lineWidth = 3;
      tctx.strokeRect(col * tSize + 1.5, row * tSize + 1.5, tSize - 3, tSize - 3);
      if (trand() > 0.72) {
        tctx.strokeStyle = 'rgba(15,15,14,0.6)';
        tctx.lineWidth = 1.2;
        tctx.beginPath();
        tctx.moveTo(col * tSize + 8, row * tSize + trand() * 50);
        tctx.lineTo(col * tSize + 28 + trand() * 20, row * tSize + trand() * 54);
        tctx.stroke();
      }
    }
  }

  // 3. Storage concrete/stone floor
  const { canvas: stoneCanvas, ctx: sctx } = createScaledCanvas(256, 256, texScale);
  const srand = seededRand(303);
  sctx.fillStyle = '#2d2d2b';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const x = srand() * 256;
    const y = srand() * 256;
    const sz = 2 + srand() * 8;
    const v = 28 + Math.floor(srand() * 34);
    sctx.fillStyle = `rgba(${v},${v - 1},${v - 3},0.32)`;
    sctx.fillRect(x, y, sz, sz);
  }

  // 4. Damp aged plaster wall with wooden wainscoting
  const { canvas: plasterCanvas, ctx: pctx } = createScaledCanvas(512, 512, texScale);
  const { canvas: plasterBump, ctx: pbctx } = createScaledCanvas(512, 512, texScale);
  const prand = seededRand(404);

  // Base aged slate-olive wallpaper/plaster
  pctx.fillStyle = '#4a4d46';
  pctx.fillRect(0, 0, 512, 512);
  pbctx.fillStyle = '#909090';
  pbctx.fillRect(0, 0, 512, 512);

  // Subtle vertical faded wallpaper stripes
  for (let x = 0; x < 512; x += 32) {
    pctx.fillStyle = 'rgba(30, 32, 28, 0.22)';
    pctx.fillRect(x, 0, 14, 380);
    pctx.fillStyle = 'rgba(98, 102, 90, 0.1)';
    pctx.fillRect(x + 14, 0, 4, 380);
  }

  // Damp stains near ceiling & peeling marks
  for (let i = 0; i < 24; i++) {
    const sx = prand() * 512;
    const sy = prand() < 0.6 ? prand() * 140 : 280 + prand() * 110;
    const r = 20 + prand() * 75;
    const g = pctx.createRadialGradient(sx, sy, 3, sx, sy, r);
    g.addColorStop(0, 'rgba(22, 22, 18, 0.42)');
    g.addColorStop(1, 'rgba(22, 22, 18, 0)');
    pctx.fillStyle = g;
    pctx.fillRect(sx - r, sy - r, r * 2, r * 2);

    const bg = pbctx.createRadialGradient(sx, sy, 3, sx, sy, r * 0.6);
    bg.addColorStop(0, 'rgba(40,40,40,0.4)');
    bg.addColorStop(1, 'rgba(40,40,40,0)');
    pbctx.fillStyle = bg;
    pbctx.fillRect(sx - r, sy - r, r * 2, r * 2);
  }

  // Plaster speckles
  for (let i = 0; i < 900; i++) {
    const x = prand() * 512;
    const y = prand() * 380;
    const c = 45 + Math.floor(prand() * 48);
    pctx.fillStyle = `rgba(${c},${c},${c - 5},0.16)`;
    pctx.fillRect(x, y, 2, 2);
  }

  // Wooden chair rail & lower wainscoting
  pctx.fillStyle = '#241a13';
  pctx.fillRect(0, 355, 512, 18);
  pctx.fillStyle = '#332419';
  pctx.fillRect(0, 373, 512, 139);
  for (let x = 0; x < 512; x += 64) {
    pctx.strokeStyle = '#1b130d';
    pctx.lineWidth = 4;
    pctx.strokeRect(x + 8, 384, 48, 102);
    pbctx.strokeStyle = '#303030';
    pbctx.lineWidth = 5;
    pbctx.strokeRect(x + 8, 384, 48, 102);
  }
  // Baseboard trim
  pctx.fillStyle = '#1a120c';
  pctx.fillRect(0, 492, 512, 20);

  // 5. Ceiling texture
  const { canvas: ceilCanvas, ctx: cctx } = createScaledCanvas(512, 512, texScale);
  const crand = seededRand(505);
  cctx.fillStyle = '#2a2a29';
  cctx.fillRect(0, 0, 512, 512);
  cctx.strokeStyle = 'rgba(12,12,11,0.55)';
  cctx.lineWidth = 3;
  for (let x = 0; x <= 512; x += 128) {
    cctx.beginPath();
    cctx.moveTo(x, 0);
    cctx.lineTo(x, 512);
    cctx.stroke();
  }
  for (let y = 0; y <= 512; y += 128) {
    cctx.beginPath();
    cctx.moveTo(0, y);
    cctx.lineTo(512, y);
    cctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const x = crand() * 512;
    const y = crand() * 512;
    const r = 30 + crand() * 70;
    const g = cctx.createRadialGradient(x, y, 5, x, y, r);
    g.addColorStop(0, 'rgba(14,13,10,0.4)');
    g.addColorStop(1, 'rgba(14,13,10,0)');
    cctx.fillStyle = g;
    cctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // 6. Paneled dark oak door texture
  const { canvas: doorCanvas, ctx: dctx } = createScaledCanvas(256, 512, texScale);
  dctx.fillStyle = '#3f2c1f';
  dctx.fillRect(0, 0, 256, 512);
  for (let g = 0; g < 60; g++) {
    dctx.fillStyle = g % 2 === 0 ? 'rgba(20,12,8,0.18)' : 'rgba(95,68,46,0.1)';
    dctx.fillRect(g * 4.2, 0, 2, 512);
  }
  // Carved panels
  const drawPanel = (x: number, y: number, w: number, h: number) => {
    dctx.fillStyle = '#2d1e15';
    dctx.fillRect(x, y, w, h);
    dctx.strokeStyle = '#5a3f2b';
    dctx.lineWidth = 4;
    dctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
    dctx.strokeStyle = '#1b110b';
    dctx.lineWidth = 3;
    dctx.strokeRect(x, y, w, h);
  };
  drawPanel(28, 36, 200, 190);
  drawPanel(28, 256, 200, 210);

  // 7. Slatted wardrobe doors texture
  const { canvas: wardCanvas, ctx: wrctx } = createScaledCanvas(256, 512, texScale);
  wrctx.fillStyle = '#2c1e15';
  wrctx.fillRect(0, 0, 256, 512);
  wrctx.strokeStyle = '#180f0a';
  wrctx.lineWidth = 6;
  wrctx.strokeRect(3, 3, 250, 506);
  // Center seam
  wrctx.fillStyle = '#0f0906';
  wrctx.fillRect(125, 0, 6, 512);
  // Louver vents (top half of each door)
  for (let y = 55; y < 270; y += 14) {
    wrctx.fillStyle = '#0c0806';
    wrctx.fillRect(26, y, 82, 6);
    wrctx.fillRect(148, y, 82, 6);
    wrctx.fillStyle = '#473223';
    wrctx.fillRect(26, y + 6, 82, 3);
    wrctx.fillRect(148, y + 6, 82, 3);
  }
  // Lower inset panels
  wrctx.strokeStyle = '#1a110b';
  wrctx.lineWidth = 4;
  wrctx.strokeRect(26, 300, 82, 165);
  wrctx.strokeRect(148, 300, 82, 165);

  // 8. Vintage geometric foyer rug
  const { canvas: rugCanvas, ctx: rctx } = createScaledCanvas(512, 512, texScale);
  rctx.fillStyle = '#462221';
  rctx.fillRect(0, 0, 512, 512);
  rctx.strokeStyle = '#75583a';
  rctx.lineWidth = 18;
  rctx.strokeRect(28, 28, 456, 456);
  rctx.strokeStyle = '#251513';
  rctx.lineWidth = 6;
  rctx.strokeRect(54, 54, 404, 404);
  rctx.strokeStyle = '#8b6d47';
  rctx.lineWidth = 4;
  rctx.strokeRect(72, 72, 368, 368);
  // Center medallion
  rctx.save();
  rctx.translate(256, 256);
  rctx.fillStyle = '#2a1816';
  rctx.beginPath();
  rctx.moveTo(0, -110);
  rctx.lineTo(110, 0);
  rctx.lineTo(0, 110);
  rctx.lineTo(-110, 0);
  rctx.closePath();
  rctx.fill();
  rctx.strokeStyle = '#8c6b42';
  rctx.lineWidth = 6;
  rctx.stroke();
  rctx.fillStyle = '#5c332c';
  rctx.beginPath();
  rctx.moveTo(0, -64);
  rctx.lineTo(64, 0);
  rctx.lineTo(0, 64);
  rctx.lineTo(-64, 0);
  rctx.closePath();
  rctx.fill();
  rctx.restore();

  // 9. Arabic Exit Sign texture
  const { canvas: exitCanvas, ctx: ectx } = createScaledCanvas(512, 160, texScale);
  ectx.fillStyle = '#210b0b';
  ectx.fillRect(0, 0, 512, 160);
  ectx.strokeStyle = '#a33535';
  ectx.lineWidth = 8;
  ectx.strokeRect(8, 8, 496, 144);
  ectx.fillStyle = '#f2b8b8';
  ectx.font = 'bold 68px Tajawal, sans-serif';
  ectx.textAlign = 'center';
  ectx.textBaseline = 'middle';
  ectx.fillText('مخرج مغلق', 256, 82);

  const woodFloor = finalizeColorTexture(woodCanvas, 10, 10, aniso);
  const woodFloorBump = finalizeLinearTexture(woodBumpCanvas, 10, 10, aniso);
  const tileFloor = finalizeColorTexture(tileCanvas, 4, 4, aniso);
  const stoneFloor = finalizeColorTexture(stoneCanvas, 4, 4, aniso);
  const plasterWall = finalizeColorTexture(plasterCanvas, 1, 1, aniso);
  const plasterWallBump = finalizeLinearTexture(plasterBump, 1, 1, aniso);
  const ceiling = finalizeColorTexture(ceilCanvas, 8, 8, aniso);
  const doorWood = finalizeColorTexture(doorCanvas, 1, 1, aniso);
  const wardrobeWood = finalizeColorTexture(wardCanvas, 1, 1, aniso);
  const rug = finalizeColorTexture(rugCanvas, 1, 1, aniso);
  const exitSign = finalizeColorTexture(exitCanvas, 1, 1, aniso);
  exitSign.wrapS = THREE.ClampToEdgeWrapping;
  exitSign.wrapT = THREE.ClampToEdgeWrapping;

  return {
    woodFloor,
    woodFloorBump,
    tileFloor,
    stoneFloor,
    plasterWall,
    plasterWallBump,
    ceiling,
    doorWood,
    wardrobeWood,
    rug,
    exitSign,
    dispose() {
      woodFloor.dispose();
      woodFloorBump.dispose();
      tileFloor.dispose();
      stoneFloor.dispose();
      plasterWall.dispose();
      plasterWallBump.dispose();
      ceiling.dispose();
      doorWood.dispose();
      wardrobeWood.dispose();
      rug.dispose();
      exitSign.dispose();
    },
  };
}
