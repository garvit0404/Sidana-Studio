import * as THREE from 'three';

export interface MandapTextureSet {
  carpetColor: THREE.CanvasTexture;
  carpetBump: THREE.CanvasTexture;
  carpetRough: THREE.CanvasTexture;
  goldBump: THREE.CanvasTexture;
  goldRough: THREE.CanvasTexture;
  silkNormal: THREE.CanvasTexture;
  silkRough: THREE.CanvasTexture;
  woodColor: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  velvetBump: THREE.CanvasTexture;
  petalBump: THREE.CanvasTexture;
  leafBump: THREE.CanvasTexture;
  stoneColor: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneRough: THREE.CanvasTexture;
  zariBump: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function wrapTex(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// Fast deterministic hash for crisp seamless noise patterns
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

// Converts a grayscale height canvas into a clean tangent-space normal map canvas
function heightToNormal(heightCanvas: HTMLCanvasElement, strength = 2.2): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [out, outCtx] = makeCanvas(w, h);
  const dst = outCtx.createImageData(w, h);

  const sample = (x: number, y: number) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const dz = 1;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const i = (y * w + x) * 4;
      dst.data[i] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst.data[i + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst.data[i + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst.data[i + 3] = 255;
    }
  }
  outCtx.putImageData(dst, 0, 0);
  return out;
}

export function createMandapTextures(maxAnisotropy = 8): MandapTextureSet {
  const all: THREE.Texture[] = [];
  const track = <T extends THREE.CanvasTexture>(t: T): T => {
    all.push(t);
    return t;
  };
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Royal Burgundy Velvet Carpet (1024 x 1024 ornamental damask + woven pile)
  const [cc, cCtx] = makeCanvas(1024, 1024);
  const [cb, cbCtx] = makeCanvas(512, 512);
  const [cr, crCtx] = makeCanvas(512, 512);
  cCtx.fillStyle = '#38090e';
  cCtx.fillRect(0, 0, 1024, 1024);

  // Subtle radial velvet sheen gradient + woven damask lattice
  const cg = cCtx.createRadialGradient(512, 512, 80, 512, 512, 680);
  cg.addColorStop(0, 'rgba(116, 20, 28, 0.55)');
  cg.addColorStop(0.55, 'rgba(66, 10, 16, 0.25)');
  cg.addColorStop(1, 'rgba(26, 4, 7, 0.55)');
  cCtx.fillStyle = cg;
  cCtx.fillRect(0, 0, 1024, 1024);

  // Repeating ornamental Mughal floral motifs in muted antique gold & deep rose
  cCtx.strokeStyle = 'rgba(196, 134, 62, 0.42)';
  cCtx.fillStyle = 'rgba(162, 92, 42, 0.22)';
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      const cx = (gx + 0.5) * 128;
      const cy = (gy + 0.5) * 128;
      cCtx.lineWidth = 2;
      cCtx.beginPath();
      cCtx.moveTo(cx, cy - 42);
      cCtx.quadraticCurveTo(cx + 28, cy - 22, cx + 42, cy);
      cCtx.quadraticCurveTo(cx + 28, cy + 22, cx, cy + 42);
      cCtx.quadraticCurveTo(cx - 28, cy + 22, cx - 42, cy);
      cCtx.quadraticCurveTo(cx - 28, cy - 22, cx, cy - 42);
      cCtx.stroke();
      cCtx.fill();

      cCtx.strokeStyle = 'rgba(220, 164, 92, 0.36)';
      cCtx.beginPath();
      cCtx.arc(cx, cy, 14, 0, Math.PI * 2);
      cCtx.stroke();
      for (let p = 0; p < 8; p++) {
        const a = (p / 8) * Math.PI * 2;
        cCtx.beginPath();
        cCtx.ellipse(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20, 7, 3.2, a, 0, Math.PI * 2);
        cCtx.stroke();
      }
      cCtx.strokeStyle = 'rgba(196, 134, 62, 0.42)';
    }
  }
  // Fine carpet weave threads
  cCtx.fillStyle = 'rgba(255, 224, 185, 0.035)';
  for (let y = 0; y < 1024; y += 4) cCtx.fillRect(0, y, 1024, 1);
  for (let x = 0; x < 1024; x += 6) cCtx.fillRect(x, 0, 1, 1024);

  // Carpet bump & roughness
  const cbImg = cbCtx.createImageData(512, 512);
  const crImg = crCtx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const i = (y * 512 + x) * 4;
      const weave = (Math.sin(x * 1.45) * 0.5 + 0.5) * (Math.cos(y * 1.45) * 0.5 + 0.5);
      const pile = hash2(x, y);
      const bh = Math.round(90 + weave * 85 + pile * 65);
      const rh = Math.round(195 + pile * 50 - weave * 20);
      cbImg.data[i] = cbImg.data[i + 1] = cbImg.data[i + 2] = bh;
      cbImg.data[i + 3] = 255;
      crImg.data[i] = crImg.data[i + 1] = crImg.data[i + 2] = rh;
      crImg.data[i + 3] = 255;
    }
  }
  cbCtx.putImageData(cbImg, 0, 0);
  crCtx.putImageData(crImg, 0, 0);

  // 2. Antique Chased Brass / Gold Carving Bump + Patina Roughness
  const [gb, gbCtx] = makeCanvas(512, 512);
  const [gr, grCtx] = makeCanvas(512, 512);
  gbCtx.fillStyle = '#808080';
  gbCtx.fillRect(0, 0, 512, 512);
  grCtx.fillStyle = '#5c5c5c';
  grCtx.fillRect(0, 0, 512, 512);

  // Fine hammered antique brass engraving
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      const cx = gx * 64 + 32;
      const cy = gy * 64 + 32;
      gbCtx.strokeStyle = 'rgba(235,235,235,0.45)';
      gbCtx.lineWidth = 3;
      gbCtx.beginPath();
      gbCtx.arc(cx, cy, 20, 0, Math.PI * 2);
      gbCtx.stroke();
      gbCtx.strokeStyle = 'rgba(30,30,30,0.42)';
      gbCtx.lineWidth = 1.8;
      gbCtx.beginPath();
      gbCtx.arc(cx, cy, 13, 0, Math.PI * 2);
      gbCtx.stroke();
      gbCtx.beginPath();
      gbCtx.moveTo(cx - 32, cy);
      gbCtx.quadraticCurveTo(cx, cy - 18, cx + 32, cy);
      gbCtx.stroke();
    }
  }
  // Brushed anisotropic metallic micro-scratches & patina
  const grImg = grCtx.getImageData(0, 0, 512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const i = (y * 512 + x) * 4;
      const streak = Math.sin(y * 0.65 + hash2(x * 0.08, y * 0.4) * 2.2) * 18;
      const patina = hash2(Math.floor(x / 8), Math.floor(y / 8)) * 38;
      const v = Math.min(220, Math.max(42, Math.round(74 + streak + patina)));
      grImg.data[i] = grImg.data[i + 1] = grImg.data[i + 2] = v;
      grImg.data[i + 3] = 255;
    }
  }
  grCtx.putImageData(grImg, 0, 0);

  // 3. Champagne Silk Weave Normal + Roughness
  const [sh, shCtx] = makeCanvas(512, 512);
  const [sr, srCtx] = makeCanvas(512, 512);
  const shImg = shCtx.createImageData(512, 512);
  const srImg = srCtx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const i = (y * 512 + x) * 4;
      const warp = Math.sin(x * 1.9) * 18 + Math.sin(y * 0.35 + x * 0.02) * 26;
      const weft = Math.sin(y * 2.4) * 14;
      const hVal = Math.min(255, Math.max(0, Math.round(128 + warp + weft)));
      const rVal = Math.min(180, Math.max(55, Math.round(100 + Math.cos(y * 0.4 + x * 0.05) * 28 + hash2(x, y) * 14)));
      shImg.data[i] = shImg.data[i + 1] = shImg.data[i + 2] = hVal;
      shImg.data[i + 3] = 255;
      srImg.data[i] = srImg.data[i + 1] = srImg.data[i + 2] = rVal;
      srImg.data[i + 3] = 255;
    }
  }
  shCtx.putImageData(shImg, 0, 0);
  srCtx.putImageData(srImg, 0, 0);
  const silkNormalCanvas = heightToNormal(sh, 1.45);

  // 4. Dark Rosewood Grain
  const [wc, wcCtx] = makeCanvas(512, 512);
  const [wb, wbCtx] = makeCanvas(512, 512);
  const wcImg = wcCtx.createImageData(512, 512);
  const wbImg = wbCtx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const i = (y * 512 + x) * 4;
      const g = Math.sin(x * 0.09 + Math.sin(y * 0.025) * 3.2) * 0.5 + 0.5;
      const fine = Math.sin(x * 0.9 + y * 0.04) * 0.12;
      const n = Math.min(1, Math.max(0, g * 0.72 + fine + hash2(x, y) * 0.08));
      wcImg.data[i] = Math.round(38 + n * 44);
      wcImg.data[i + 1] = Math.round(14 + n * 18);
      wcImg.data[i + 2] = Math.round(8 + n * 10);
      wcImg.data[i + 3] = 255;
      const bh = Math.round(80 + n * 140);
      wbImg.data[i] = wbImg.data[i + 1] = wbImg.data[i + 2] = bh;
      wbImg.data[i + 3] = 255;
    }
  }
  wcCtx.putImageData(wcImg, 0, 0);
  wbCtx.putImageData(wbImg, 0, 0);

  // 5. Blush Tufted Velvet Upholstery
  const [vb, vbCtx] = makeCanvas(256, 256);
  vbCtx.fillStyle = '#9a9a9a';
  vbCtx.fillRect(0, 0, 256, 256);
  vbCtx.strokeStyle = 'rgba(40,40,40,0.55)';
  vbCtx.lineWidth = 4;
  for (let k = -256; k < 512; k += 64) {
    vbCtx.beginPath(); vbCtx.moveTo(k, 0); vbCtx.lineTo(k + 256, 256); vbCtx.stroke();
    vbCtx.beginPath(); vbCtx.moveTo(k + 256, 0); vbCtx.lineTo(k, 256); vbCtx.stroke();
  }
  for (let y = 0; y < 256; y += 64) {
    for (let x = 0; x < 256; x += 64) {
      vbCtx.fillStyle = '#242424';
      vbCtx.beginPath(); vbCtx.arc(x, y, 5, 0, Math.PI * 2); vbCtx.fill();
    }
  }

  // 6. Botanical Petal Velvet Cells
  const [pb, pbCtx] = makeCanvas(256, 256);
  const pbImg = pbCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      const vein = Math.sin(x * 0.48 + Math.sin(y * 0.08) * 2) * 22;
      const cell = hash2(x, y) * 28;
      const v = Math.min(255, Math.max(0, Math.round(130 + vein + cell)));
      pbImg.data[i] = pbImg.data[i + 1] = pbImg.data[i + 2] = v;
      pbImg.data[i + 3] = 255;
    }
  }
  pbCtx.putImageData(pbImg, 0, 0);

  // 7. Foliage Leaf Veins
  const [lb, lbCtx] = makeCanvas(256, 256);
  lbCtx.fillStyle = '#808080';
  lbCtx.fillRect(0, 0, 256, 256);
  lbCtx.strokeStyle = 'rgba(220,220,220,0.45)';
  lbCtx.lineWidth = 3;
  lbCtx.beginPath(); lbCtx.moveTo(128, 0); lbCtx.lineTo(128, 256); lbCtx.stroke();
  lbCtx.lineWidth = 1.6;
  for (let y = 16; y < 256; y += 22) {
    lbCtx.beginPath(); lbCtx.moveTo(128, y); lbCtx.lineTo(40, y + 18); lbCtx.stroke();
    lbCtx.beginPath(); lbCtx.moveTo(128, y); lbCtx.lineTo(216, y + 18); lbCtx.stroke();
  }

  // 8. Palace Courtyard Sandstone Ashlar Tiles (1024 x 1024)
  const [sc, scCtx] = makeCanvas(1024, 1024);
  const [sb, sbCtx] = makeCanvas(512, 512);
  const [sr2, sr2Ctx] = makeCanvas(512, 512);
  scCtx.fillStyle = '#241a13';
  scCtx.fillRect(0, 0, 1024, 1024);
  sbCtx.fillStyle = '#b4b4b4';
  sbCtx.fillRect(0, 0, 512, 512);
  sr2Ctx.fillStyle = '#9a9a9a';
  sr2Ctx.fillRect(0, 0, 512, 512);

  const rows = 4;
  const cols = 4;
  const th = 1024 / rows;
  const tw = 1024 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (tw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const tx = c * tw + offset;
      const ty = r * th;
      const tone = Math.round(30 + hash2(c + 10, r + 4) * 20);
      scCtx.fillStyle = `rgb(${tone + 10}, ${tone}, ${Math.round(tone * 0.72)})`;
      scCtx.fillRect(tx + 4, ty + 4, tw - 8, th - 8);
      scCtx.strokeStyle = '#120c08';
      scCtx.lineWidth = 7;
      scCtx.strokeRect(tx, ty, tw, th);

      sbCtx.strokeStyle = '#242424';
      sbCtx.lineWidth = 5;
      sbCtx.strokeRect(tx * 0.5, ty * 0.5, tw * 0.5, th * 0.5);

      const rt = Math.round(125 + hash2(c + 2, r + 9) * 65);
      sr2Ctx.fillStyle = `rgb(${rt},${rt},${rt})`;
      sr2Ctx.fillRect((tx + 4) * 0.5, (ty + 4) * 0.5, (tw - 8) * 0.5, (th - 8) * 0.5);
    }
  }
  // Subtle mineral sandstone grain
  for (let k = 0; k < 2800; k++) {
    const x = Math.floor(hash2(k, 1.3) * 1024);
    const y = Math.floor(hash2(2.7, k) * 1024);
    const a = 0.04 + hash2(k, k) * 0.06;
    scCtx.fillStyle = k % 2 ? `rgba(218,176,128,${a})` : `rgba(10,6,4,${a})`;
    scCtx.fillRect(x, y, 3, 2);
  }

  // 9. Woven Gold Zari Thread Bump
  const [zb, zbCtx] = makeCanvas(256, 256);
  const zbImg = zbCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      const diag = Math.sin((x + y) * 0.9) * 0.5 + 0.5;
      const cross = Math.sin((x - y) * 0.9) * 0.5 + 0.5;
      const v = Math.round(70 + (diag * 0.6 + cross * 0.4) * 165);
      zbImg.data[i] = zbImg.data[i + 1] = zbImg.data[i + 2] = v;
      zbImg.data[i + 3] = 255;
    }
  }
  zbCtx.putImageData(zbImg, 0, 0);

  return {
    carpetColor: track(wrapTex(cc, 2.2, 1.6, true, aniso)),
    carpetBump: track(wrapTex(cb, 4, 3, false, aniso)),
    carpetRough: track(wrapTex(cr, 4, 3, false, aniso)),
    goldBump: track(wrapTex(gb, 3, 3, false, aniso)),
    goldRough: track(wrapTex(gr, 3, 3, false, aniso)),
    silkNormal: track(wrapTex(silkNormalCanvas, 4, 4, false, aniso)),
    silkRough: track(wrapTex(sr, 4, 4, false, aniso)),
    woodColor: track(wrapTex(wc, 2, 2, true, aniso)),
    woodBump: track(wrapTex(wb, 2, 2, false, aniso)),
    velvetBump: track(wrapTex(vb, 2, 2, false, aniso)),
    petalBump: track(wrapTex(pb, 2, 2, false, aniso)),
    leafBump: track(wrapTex(lb, 2, 2, false, aniso)),
    stoneColor: track(wrapTex(sc, 18, 18, true, aniso)),
    stoneBump: track(wrapTex(sb, 18, 18, false, aniso)),
    stoneRough: track(wrapTex(sr2, 18, 18, false, aniso)),
    zariBump: track(wrapTex(zb, 3, 3, false, aniso)),
    dispose: () => {
      for (const tex of all) tex.dispose();
    },
  };
}
