import * as THREE from 'three';
import type { TimeOfDay } from './types';

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function valueNoise2D(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2D(xi, yi);
  const b = hash2D(xi + 1, yi);
  const c = hash2D(xi, yi + 1);
  const d = hash2D(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm2D(x: number, y: number): number {
  return (
    valueNoise2D(x, y) * 0.55 +
    valueNoise2D(x * 2.03 + 11.3, y * 2.03 + 7.1) * 0.3 +
    valueNoise2D(x * 4.1 + 3.7, y * 4.1 + 19.4) * 0.15
  );
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface RoadTextureBundle {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

/**
 * Generates high-detail weathered 4-lane highway asphalt albedo, roughness, and tangent-space
 * normal maps with mineral aggregate speckle, rubber tire-track darkening, longitudinal
 * tar-seal seams, and concrete shoulder grime.
 */
export function createHighwayRoadTextures(anisotropy: number): RoadTextureBundle {
  const w = 512;
  const h = 512;

  const albedoCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const normalCanvas = document.createElement('canvas');
  albedoCanvas.width = roughCanvas.width = normalCanvas.width = w;
  albedoCanvas.height = roughCanvas.height = normalCanvas.height = h;

  const aCtx = albedoCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;
  const nCtx = normalCanvas.getContext('2d')!;

  const aImg = aCtx.createImageData(w, h);
  const rImg = rCtx.createImageData(w, h);
  const nImg = nCtx.createImageData(w, h);
  const heights = new Float32Array(w * h);

  // Normalized X centers of the 4 lanes across ROAD_WIDTH = 16
  const laneTrackXs = [0.105, 0.238, 0.324, 0.457, 0.543, 0.676, 0.762, 0.895];
  const laneCenters = [0.172, 0.39, 0.61, 0.828];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h;
      const idx = (y * w + x) * 4;

      // Multi-scale mineral tarmac aggregate
      const micro = hash2D(x * 1.13, y * 1.17);
      const stone = hash2D(Math.floor(x * 0.5) * 3.1, Math.floor(y * 0.5) * 2.7);
      const grain = valueNoise2D(x * 0.26, y * 0.14);
      const macro = fbm2D(u * 5, v * 7);

      const isShoulder = u < 0.062 || u > 0.938;
      const shoulderGrime = Math.max(0, 1 - Math.min(u, 1 - u) / 0.11);

      let tireWear = 0;
      for (let i = 0; i < laneTrackXs.length; i++) {
        const d = Math.abs(u - laneTrackXs[i]);
        if (d < 0.036) tireWear = Math.max(tireWear, 1 - d / 0.036);
      }
      tireWear *= tireWear;

      // Faint oil/exhaust strip down center of each lane
      let oilCenter = 0;
      for (let i = 0; i < laneCenters.length; i++) {
        const d = Math.abs(u - laneCenters[i]);
        if (d < 0.025) oilCenter = Math.max(oilCenter, 1 - d / 0.025);
      }
      oilCenter *= oilCenter * 0.6;

      // Realistic longitudinal rain-damp / polished paving band variation
      const sheenPatch = Math.max(0, valueNoise2D(u * 7 + 3.4, v * 4 + 1.2) - 0.52) * 1.75;

      let r: number;
      let g: number;
      let b: number;
      let rough: number;
      let hVal: number;

      if (isShoulder) {
        const sb = 64 + (grain * 18 + micro * 16 - 16) + shoulderGrime * 10;
        r = sb + 6;
        g = sb + 4;
        b = sb - 2;
        rough = 232 + (micro - 0.5) * 14;
        hVal = 0.52 + grain * 0.25 + micro * 0.23;
      } else {
        const speckle = stone > 0.88 ? 16 : stone < 0.08 ? -9 : 0;
        const base =
          32 +
          grain * 15 +
          micro * 12 +
          speckle * 0.55 +
          (macro - 0.5) * 12 -
          tireWear * 10 -
          oilCenter * 7 +
          shoulderGrime * 14;
        r = base + shoulderGrime * 4;
        g = base + 2 + shoulderGrime * 2;
        b = base + 6;
        rough = 224 - tireWear * 36 - oilCenter * 22 - sheenPatch * 42 + (micro - 0.5) * 18;
        hVal = 0.49 + grain * 0.16 + micro * 0.24 + (speckle > 0 ? 0.1 : 0) - tireWear * 0.04;
      }

      heights[y * w + x] = hVal;

      aImg.data[idx] = Math.max(0, Math.min(255, r));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, g));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, b));
      aImg.data[idx + 3] = 255;

      const rv = Math.max(115, Math.min(252, rough));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }

  // Convert heightfield to subtle tangent-space normal map for realistic fine-grain tarmac
  const strength = 0.85;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hL = heights[y * w + ((x - 1 + w) % w)];
      const hR = heights[y * w + ((x + 1) % w)];
      const hU = heights[((y - 1 + h) % h) * w + x];
      const hD = heights[((y + 1) % h) * w + x];
      const nx = (hL - hR) * strength;
      const ny = (hU - hD) * strength;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      const idx = (y * w + x) * 4;
      nImg.data[idx] = Math.floor(((nx / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 1] = Math.floor(((ny / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 2] = Math.floor(((nz / len) * 0.5 + 0.5) * 255);
      nImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);

  // Subtle wavy tar-seal crack repairs
  aCtx.strokeStyle = 'rgba(14, 16, 20, 0.55)';
  aCtx.lineWidth = 1.5;
  for (let s = 0; s < 3; s++) {
    let px = 80 + s * 150;
    aCtx.beginPath();
    aCtx.moveTo(px, 0);
    for (let py = 0; py <= h; py += 24) {
      px += (hash2D(s * 13, py) - 0.5) * 9;
      aCtx.lineTo(px, py);
    }
    aCtx.stroke();
  }

  // Crisp solid outer highway lines (warm amber-yellow on left, crisp weathered white on right)
  const leftLineX = Math.round(w * 0.064);
  const rightLineX = Math.round(w * 0.936) - 6;

  aCtx.fillStyle = '#e5a92c';
  aCtx.fillRect(leftLineX, 0, 6, h);
  rCtx.fillStyle = '#929292';
  rCtx.fillRect(leftLineX, 0, 6, h);

  aCtx.fillStyle = '#e2e6eb';
  aCtx.fillRect(rightLineX, 0, 6, h);
  rCtx.fillStyle = '#929292';
  rCtx.fillRect(rightLineX, 0, 6, h);

  // Double-yellow inner edge accent
  aCtx.fillStyle = 'rgba(229, 169, 44, 0.65)';
  aCtx.fillRect(leftLineX + 10, 0, 3, h);

  return {
    map: finalizeTexture(albedoCanvas, true, anisotropy, 1, 22),
    roughnessMap: finalizeTexture(roughCanvas, false, anisotropy, 1, 22),
    normalMap: finalizeTexture(normalCanvas, false, anisotropy, 1, 22),
  };
}

/**
 * Generates weathered red & white track-style rumble curb texture.
 */
export function createRumbleCurbTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const stripes = 8;
  const sh = c.height / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#a82222' : '#d5dae0';
    ctx.fillRect(0, i * sh, c.width, sh);
    // Subtle weathering edge
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(0, i * sh, c.width, 2);
  }
  return finalizeTexture(c, true, anisotropy, 1, 56);
}

/**
 * Generates natural coastal hillside grass/earth terrain albedo + bump maps.
 */
export function createTerrainTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  c.width = b.width = size;
  c.height = b.height = size;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const n = fbm2D(x * 0.04, y * 0.04);
      const micro = hash2D(x, y);
      const dryMix = valueNoise2D(x * 0.025 + 8, y * 0.025 + 3);
      // Warm olive coastal meadow mixed with dry ochre earth patches
      const r = 48 + n * 28 + dryMix * 26 + (micro - 0.5) * 14;
      const g = 62 + n * 30 + dryMix * 12 + (micro - 0.5) * 14;
      const bl = 34 + n * 16 + (micro - 0.5) * 10;

      img.data[idx] = Math.max(0, Math.min(255, r));
      img.data[idx + 1] = Math.max(0, Math.min(255, g));
      img.data[idx + 2] = Math.max(0, Math.min(255, bl));
      img.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, 110 + n * 80 + (micro - 0.5) * 40));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  return {
    map: finalizeTexture(c, true, anisotropy, 22, 26),
    bumpMap: finalizeTexture(b, false, anisotropy, 22, 26),
  };
}

/**
 * Generates crisp overhead highway gantry sign textures.
 */
export function createHighwaySignTexture(
  title: string,
  subtitle: string,
  anisotropy: number,
  routeNum = '101'
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, 128);
  bg.addColorStop(0, '#0d513b');
  bg.addColorStop(1, '#083a2a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);

  // Reflective aluminum border
  ctx.strokeStyle = '#edf2ef';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);

  // Route shield badge on left
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.roundRect(24, 24, 72, 78, 12);
  ctx.fill();
  ctx.fillStyle = '#1e3a5f';
  ctx.fillRect(28, 28, 64, 20);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 13px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HWY', 60, 38);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px "Chakra Petch", sans-serif';
  ctx.fillText(routeNum, 60, 74);

  // Highway destination text
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 296, 46);

  ctx.fillStyle = '#d1fae5';
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, 296, 86);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Soft radial contact shadow decal positioned flush underneath every vehicle.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 16, 64, 64, 62);
  grad.addColorStop(0, 'rgba(6, 8, 12, 0.82)');
  grad.addColorStop(0.55, 'rgba(8, 10, 14, 0.52)');
  grad.addColorStop(0.85, 'rgba(10, 12, 16, 0.16)');
  grad.addColorStop(1, 'rgba(10, 12, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft puff texture for tire smoke / exhaust dust.
 */
export function createSmokePuffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(235, 232, 226, 0.9)');
  g.addColorStop(0.45, 'rgba(210, 206, 200, 0.45)');
  g.addColorStop(1, 'rgba(200, 200, 200, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates realistic architectural skyscraper/mid-rise facade albedo + emissive window maps.
 */
export function createCityFacadeTextures(
  anisotropy: number,
  variant: number
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 128;
  const h = 256;
  const dc = document.createElement('canvas');
  const ec = document.createElement('canvas');
  dc.width = ec.width = w;
  dc.height = ec.height = h;
  const dCtx = dc.getContext('2d')!;
  const eCtx = ec.getContext('2d')!;

  const baseColors = ['#3b4454', '#4b5563', '#434b59', '#3f424d'];
  dCtx.fillStyle = baseColors[variant % baseColors.length];
  dCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Horizontal concrete slab lines
  for (let y = 0; y < h; y += 16) {
    dCtx.fillStyle = 'rgba(0,0,0,0.2)';
    dCtx.fillRect(0, y, w, 2);
  }

  const cols = 5;
  const rows = 14;
  const padX = 5;
  const padY = 4;
  const winW = (w - padX * (cols + 1)) / cols;
  const winH = (h - padY * (rows + 1)) / rows;

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const x = padX + col * (winW + padX);
      const y = padY + r * (winH + padY);
      const seed = hash2D(col * 7.3 + variant * 13, r * 3.1 + variant * 5);

      dCtx.fillStyle = '#1d2432';
      dCtx.fillRect(x, y, winW, winH);

      if (seed > 0.62) {
        const warm = seed > 0.8 ? '#ffd6a0' : '#d8e8f8';
        dCtx.fillStyle = warm;
        dCtx.fillRect(x + 1, y + 1, winW - 2, winH - 2);
        eCtx.fillStyle = warm;
        eCtx.fillRect(x + 1, y + 1, winW - 2, winH - 2);
      } else {
        // Subtle sky reflection on dark glass
        dCtx.fillStyle = seed > 0.35 ? '#2b394d' : '#1f2937';
        dCtx.fillRect(x + 1, y + 1, winW - 2, winH - 2);
      }
    }
  }

  return {
    map: finalizeTexture(dc, true, anisotropy, 1, 1),
    emissiveMap: finalizeTexture(ec, true, anisotropy, 1, 1),
  };
}

/**
 * Generates an atmospheric equirectangular sky dome canvas texture matching Golden Hour,
 * Daylight, or Twilight City palettes with soft clouds and realistic horizon solar glow.
 */
export function createSkyDomeTexture(timeOfDay: TimeOfDay): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  let sunX = w * 0.5;
  let sunY = h * 0.56;
  let sunColorInner = 'rgba(255, 250, 224, 1)';
  let sunColorMid = 'rgba(255, 198, 128, 0.55)';
  let sunColorOuter = 'rgba(255, 120, 68, 0)';
  let cloudTint = 'rgba(255, 214, 175, 0.36)';
  let cloudShadow = 'rgba(110, 74, 96, 0.22)';

  if (timeOfDay === 'golden') {
    grad.addColorStop(0.0, '#1e3557');
    grad.addColorStop(0.28, '#3c5d85');
    grad.addColorStop(0.46, '#9e6f68');
    grad.addColorStop(0.55, '#e8955c');
    grad.addColorStop(0.62, '#f7c588');
    grad.addColorStop(0.7, '#70584d');
    grad.addColorStop(1.0, '#2a2625');
    sunX = w * 0.25;
    sunY = h * 0.54;
  } else if (timeOfDay === 'daylight') {
    grad.addColorStop(0.0, '#1e5aa8');
    grad.addColorStop(0.25, '#4b8bd1');
    grad.addColorStop(0.48, '#8ec2ec');
    grad.addColorStop(0.58, '#d4e8f5');
    grad.addColorStop(0.66, '#a7c2d6');
    grad.addColorStop(1.0, '#44545e');
    sunX = w * 0.32;
    sunY = h * 0.34;
    sunColorInner = 'rgba(255, 254, 240, 1)';
    sunColorMid = 'rgba(255, 244, 200, 0.45)';
    sunColorOuter = 'rgba(255, 240, 190, 0)';
    cloudTint = 'rgba(255, 255, 255, 0.55)';
    cloudShadow = 'rgba(120, 152, 185, 0.22)';
  } else {
    grad.addColorStop(0.0, '#0a1020');
    grad.addColorStop(0.32, '#182442');
    grad.addColorStop(0.48, '#3b3759');
    grad.addColorStop(0.57, '#8f5256');
    grad.addColorStop(0.64, '#cc7b5a');
    grad.addColorStop(0.72, '#282636');
    grad.addColorStop(1.0, '#11131a');
    sunX = w * 0.26;
    sunY = h * 0.59;
    sunColorInner = 'rgba(255, 224, 178, 0.9)';
    sunColorMid = 'rgba(235, 118, 72, 0.45)';
    sunColorOuter = 'rgba(160, 62, 68, 0)';
    cloudTint = 'rgba(235, 152, 134, 0.28)';
    cloudShadow = 'rgba(28, 34, 62, 0.35)';
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Faint stars in twilight sky
  if (timeOfDay === 'twilight') {
    for (let i = 0; i < 140; i++) {
      const sx = hash2D(i, 1.7) * w;
      const sy = hash2D(i, 9.3) * h * 0.38;
      const sa = 0.25 + hash2D(i, 4.1) * 0.65;
      ctx.fillStyle = `rgba(240, 245, 255, ${sa})`;
      ctx.fillRect(sx, sy, 1.6, 1.6);
    }
  }

  // Rich FBM backlit volumetric clouds across mid-sky
  for (let i = 0; i < 42; i++) {
    const cx = hash2D(i * 3.1, 2.7) * w;
    const cy = h * (0.18 + hash2D(i, 5.2) * 0.3);
    const rw = 55 + hash2D(i, 8.1) * 145;
    const rh = 11 + hash2D(i, 11.4) * 20;

    // Underlit cloud deck
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, rh / rw);
    const sg = ctx.createRadialGradient(0, rw * 0.08, 4, 0, rw * 0.08, rw);
    sg.addColorStop(0, cloudShadow);
    sg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(0, 0, rw, 0, Math.PI * 2);
    ctx.fill();

    // Warm golden rim-lit cloud top
    const cg = ctx.createRadialGradient(-rw * 0.1, -rw * 0.16, 2, 0, 0, rw * 0.92);
    cg.addColorStop(0, cloudTint);
    cg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rw * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Solar disc & wide Rayleigh scattering glow
  const drawSun = (sx: number) => {
    const wide = ctx.createRadialGradient(sx, sunY, 8, sx, sunY, 260);
    wide.addColorStop(0, sunColorMid);
    wide.addColorStop(0.35, 'rgba(255, 168, 96, 0.22)');
    wide.addColorStop(1, sunColorOuter);
    ctx.fillStyle = wide;
    ctx.fillRect(sx - 270, sunY - 270, 540, 540);

    const disc = ctx.createRadialGradient(sx, sunY, 2, sx, sunY, 16);
    disc.addColorStop(0, 'rgba(255, 255, 250, 1)');
    disc.addColorStop(0.65, sunColorInner);
    disc.addColorStop(1, 'rgba(255, 220, 160, 0)');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(sx, sunY, 16, 0, Math.PI * 2);
    ctx.fill();
  };
  drawSun(sunX);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp diagonal twill carbon-fiber weave texture for splitters, diffusers & GT wings.
 */
export function createCarbonFiberTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, size, size);

  const step = 8;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const diag = ((x + y) / step) % 2 === 0;
      ctx.fillStyle = diag ? '#242932' : '#181c23';
      ctx.fillRect(x, y, step - 1, step - 1);
      ctx.fillStyle = diag ? '#2f3540' : '#111419';
      ctx.fillRect(x + 1, y + 1, 3, 2);
    }
  }
  return finalizeTexture(c, true, anisotropy, 6, 3);
}

/**
 * Generates realistic alpha-cutout coastal pine / cypress silhouette with irregular
 * tiered horizontal boughs, dark interior bark/shadow gaps, and needle tuft edges.
 */
export function createPineFoliageTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;

  // Tapered dark woody trunk visible through open bough gaps
  ctx.fillStyle = '#2d231c';
  ctx.beginPath();
  ctx.moveTo(cx - 8, size);
  ctx.lineTo(cx - 2, 22);
  ctx.lineTo(cx + 2, 22);
  ctx.lineTo(cx + 8, size);
  ctx.closePath();
  ctx.fill();

  // 7 organic tiered bough layers with real sky gaps between tiers
  const tierCount = 7;
  for (let tier = 0; tier < tierCount; tier++) {
    const t = tier / (tierCount - 1); // 0 bottom, 1 crown
    const yBase = size * (0.86 - t * 0.72);
    const widthBias = 0.65 + hash2D(tier * 4.3, 1.9) * 0.55; // irregular branch reach
    const tierSpan = (1 - t * 0.72) * size * 0.4 * widthBias;

    // Draw drooping branches left and right with uneven needle clusters
    const clusters = Math.max(4, Math.round(12 * (1 - t * 0.5)));
    for (let i = 0; i < clusters; i++) {
      const f = i / (clusters - 1 || 1);
      const sideX = (f - 0.5) * 2; // -1 left .. +1 right
      const droop = Math.abs(sideX) * (1 - t * 0.4) * 14 + (hash2D(tier, i) - 0.5) * 10;
      const bx = cx + sideX * tierSpan * (0.3 + hash2D(tier * 2.1, i * 3.7) * 0.75);
      const by = yBase + droop;
      const rw = 12 + (1 - t * 0.35) * 16 + hash2D(i * 5.2, tier) * 10;
      const rh = 7 + (1 - t * 0.4) * 7 + hash2D(tier, i * 2.9) * 5;

      // Dark pine shadow cluster underside
      const shade = Math.round(28 + t * 18 + hash2D(tier, i + 7) * 14);
      ctx.fillStyle = `rgb(${Math.round(shade * 0.68)}, ${shade + 16}, ${Math.round(shade * 0.62)})`;
      ctx.beginPath();
      ctx.ellipse(bx, by + 3, rw, rh, sideX * 0.25, 0, Math.PI * 2);
      ctx.fill();

      // Sunlit upper needle tuft fan
      for (let tuft = 0; tuft < 4; tuft++) {
        const tx = bx + (hash2D(tier * 11 + tuft, i) - 0.5) * rw * 1.1;
        const ty = by - 2 + (hash2D(i * 7, tuft + tier) - 0.5) * rh;
        const tr = 5 + hash2D(tuft, tier * 3 + i) * 7;
        const lit = 38 + t * 28 + (sideX < 0.2 ? 16 : 0) + hash2D(i, tuft) * 14;
        ctx.fillStyle = `rgb(${Math.round(lit * 0.78)}, ${Math.round(lit + 24)}, ${Math.round(lit * 0.65)})`;
        ctx.beginPath();
        ctx.ellipse(tx, ty, tr * 1.25, tr * 0.75, (hash2D(i + tuft, tier) - 0.5) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Organic pointed spire tuft at very top
  for (let i = 0; i < 6; i++) {
    const sy = 14 + i * 7;
    const sr = 5 + i * 2.2;
    ctx.fillStyle = `rgb(${38 + i * 2}, ${64 + i * 3}, ${36 + i})`;
    ctx.beginPath();
    ctx.ellipse(cx + (hash2D(i, 4.4) - 0.5) * 7, sy, sr, sr * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates realistic alpha-cutout broadleaf tree / roadside shrub cluster texture.
 */
export function createLeafClusterTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  for (let i = 0; i < 190; i++) {
    const a = hash2D(i, 1.3) * Math.PI * 2;
    const rad = Math.pow(hash2D(i, 7.1), 0.62) * 98;
    const x = 128 + Math.cos(a) * rad;
    const y = 128 + Math.sin(a) * rad * 0.88;
    const r = 10 + hash2D(i, 4.9) * 14;
    const lit = (128 - y) / 140 + (128 - x) / 260;
    const baseG = Math.round(52 + Math.max(0, lit + 0.5) * 34 + hash2D(i, 2.2) * 18);
    const baseR = Math.round(baseG * 0.78 + Math.max(0, lit) * 16);
    const baseB = Math.round(baseG * 0.5);

    ctx.fillStyle = `rgb(${baseR}, ${baseG}, ${baseB})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.72, hash2D(i, 9.7) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates tileable rocky chaparral hillside texture + bump map for realistic coastal mountains.
 */
export function createMountainTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  c.width = b.width = size;
  c.height = b.height = size;
  const ctx = c.getContext('2d')!;
  const bCtx = b.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const rock = fbm2D(x * 0.055, y * 0.045);
      const strata = Math.sin(y * 0.14 + rock * 4.5) * 0.5 + 0.5;
      const micro = hash2D(x, y);
      const shrubMask = Math.max(0, valueNoise2D(x * 0.032 + 5, y * 0.032 + 9) - 0.45) * 1.4;

      // Blend warm sandstone/granite cliff strata with muted olive coastal scrub
      const rr = (96 + rock * 44 + strata * 22) * (1 - shrubMask * 0.55) + 52 * (shrubMask * 0.55) + (micro - 0.5) * 12;
      const rg = (88 + rock * 38 + strata * 16) * (1 - shrubMask * 0.55) + 64 * (shrubMask * 0.55) + (micro - 0.5) * 12;
      const rb = (76 + rock * 32 + strata * 10) * (1 - shrubMask * 0.55) + 40 * (shrubMask * 0.55) + (micro - 0.5) * 10;

      img.data[idx] = Math.max(0, Math.min(255, rr));
      img.data[idx + 1] = Math.max(0, Math.min(255, rg));
      img.data[idx + 2] = Math.max(0, Math.min(255, rb));
      img.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, 80 + rock * 110 + strata * 45 + (micro - 0.5) * 30));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  return {
    map: finalizeTexture(c, true, anisotropy, 6, 4),
    bumpMap: finalizeTexture(b, false, anisotropy, 6, 4),
  };
}

/**
 * Generates seamless ocean wave ripple normal map for sparkling sunset water reflections.
 */
export function createWaterNormalMap(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n1 = fbm2D(u * 12, v * 12);
      const n2 = fbm2D(u * 26 + 7.4, v * 22 + 3.1);
      const w1 = Math.sin((u * 4 + v * 2 + n1 * 1.8) * Math.PI * 2) * 0.14;
      const w2 = Math.sin((u * 3 - v * 5 + n2 * 1.4) * Math.PI * 2) * 0.11;
      heights[y * size + x] = n1 * 0.68 + n2 * 0.35 + w1 + w2;
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = heights[y * size + ((x - 1 + size) % size)];
      const hR = heights[y * size + ((x + 1) % size)];
      const hU = heights[((y - 1 + size) % size) * size + x];
      const hD = heights[((y + 1) % size) * size + x];
      const nx = (hL - hR) * 1.75;
      const ny = (hU - hD) * 1.75;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.floor(((nx / len) * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.floor(((ny / len) * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.floor(((nz / len) * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(c, false, anisotropy, 9, 14);
}

/**
 * Generates soft radial headlight/taillight glare flare with subtle horizontal anamorphic streak.
 */
export function createHeadlightFlareTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const half = size * 0.5;

  // Soft outer halo
  const halo = ctx.createRadialGradient(half, half, 2, half, half, half);
  halo.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
  halo.addColorStop(0.18, 'rgba(255, 248, 228, 0.72)');
  halo.addColorStop(0.45, 'rgba(255, 232, 190, 0.22)');
  halo.addColorStop(1, 'rgba(255, 220, 160, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal lens flare streak
  ctx.save();
  ctx.translate(half, half);
  ctx.scale(1, 0.13);
  const streak = ctx.createRadialGradient(0, 0, 1, 0, 0, half);
  streak.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  streak.addColorStop(0.45, 'rgba(220, 238, 255, 0.3)');
  streak.addColorStop(1, 'rgba(200, 225, 255, 0)');
  ctx.fillStyle = streak;
  ctx.beginPath();
  ctx.arc(0, 0, half, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates soft tapered forward-projecting ground headlight light cone texture.
 */
export function createHeadlightBeamTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0.0, 'rgba(255, 248, 224, 0)');
  grad.addColorStop(0.09, 'rgba(255, 246, 214, 0.72)');
  grad.addColorStop(0.32, 'rgba(255, 244, 208, 0.34)');
  grad.addColorStop(0.72, 'rgba(230, 238, 255, 0.09)');
  grad.addColorStop(1.0, 'rgba(220, 232, 255, 0)');

  ctx.save();
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(w * 0.4, h);
  ctx.lineTo(w * 0.6, h);
  ctx.lineTo(w * 0.96, 0);
  ctx.lineTo(w * 0.04, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Soften lateral edges with smooth fade mask
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createLinearGradient(0, 0, w, 0);
  mask.addColorStop(0, 'rgba(0,0,0,0)');
  mask.addColorStop(0.28, 'rgba(0,0,0,1)');
  mask.addColorStop(0.72, 'rgba(0,0,0,1)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates soft radial/elongated chassis underglow neon light pool for asphalt projection.
 */
export function createNeonUnderglowTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.scale(0.88, 1.0);
  const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, w * 0.68);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.68)');
  grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.24)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(-w, -h, w * 2, h * 2);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


