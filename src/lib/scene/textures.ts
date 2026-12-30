import * as THREE from 'three';
import { mulberry32 } from './utils';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  return [canvas, ctx];
}

function finishTexture(canvas: HTMLCanvasElement, anisotropy = 4): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** Sun-baked terracotta barrel tiles, seamless in both directions. */
export function createRoofTileTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const rng = mulberry32(71);
  const cols = 8;
  const rows = 4;
  const cw = 512 / cols;
  const rh = 512 / rows;

  ctx.fillStyle = '#8c3c28';
  ctx.fillRect(0, 0, 512, 512);

  for (let row = rows - 1; row >= 0; row--) {
    const offset = row % 2 === 0 ? 0 : -cw / 2;
    for (let col = -1; col <= cols; col++) {
      const x = col * cw + offset;
      const yTop = row * rh - 20;
      const yBot = row * rh + rh + 6;
      const w = cw - 3;
      const tile = new Path2D();
      tile.moveTo(x + 2, yTop);
      tile.lineTo(x + 2 + w, yTop);
      tile.lineTo(x + 2 + w, yBot - 25);
      tile.quadraticCurveTo(x + 2 + w, yBot, x + 2 + w / 2, yBot);
      tile.quadraticCurveTo(x + 2, yBot, x + 2, yBot - 25);
      tile.closePath();

      // Soft shadow cast onto the row below.
      ctx.save();
      ctx.translate(2, 7);
      ctx.fillStyle = 'rgba(58, 20, 14, 0.38)';
      ctx.fill(tile);
      ctx.restore();

      const tone = (rng() - 0.5) * 22;
      const grad = ctx.createLinearGradient(x, 0, x + cw, 0);
      grad.addColorStop(0, `rgb(${154 + tone}, ${65 + tone * 0.4}, ${42 + tone * 0.2})`);
      grad.addColorStop(0.28, `rgb(${226 + tone}, ${126 + tone * 0.4}, ${76 + tone * 0.3})`);
      grad.addColorStop(0.62, `rgb(${205 + tone}, ${104 + tone * 0.4}, ${62 + tone * 0.3})`);
      grad.addColorStop(1, `rgb(${146 + tone}, ${59 + tone * 0.4}, ${38 + tone * 0.2})`);
      ctx.fillStyle = grad;
      ctx.fill(tile);

      ctx.strokeStyle = 'rgba(92, 35, 24, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke(tile);

      // Warm highlight along the sunlit shoulder.
      ctx.strokeStyle = 'rgba(255, 205, 150, 0.28)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + cw * 0.33, yTop + 6);
      ctx.lineTo(x + cw * 0.33, yBot - 28);
      ctx.stroke();
    }
  }

  // Speckled clay texture to avoid a plastic look.
  for (let i = 0; i < 420; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const r = 0.6 + rng() * 1.8;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255, 215, 170, 0.10)' : 'rgba(70, 25, 18, 0.10)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = finishTexture(canvas, anisotropy);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Teak deck planks running along the V axis. */
export function createDeckTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rng = mulberry32(918);
  const plankW = 32;
  for (let i = 0; i < 8; i++) {
    const x = i * plankW;
    const tone = (rng() - 0.5) * 26;
    const g = ctx.createLinearGradient(x, 0, x + plankW, 0);
    g.addColorStop(0, `rgb(${172 + tone}, ${124 + tone}, ${78 + tone * 0.7})`);
    g.addColorStop(0.5, `rgb(${198 + tone}, ${150 + tone}, ${98 + tone * 0.7})`);
    g.addColorStop(1, `rgb(${170 + tone}, ${122 + tone}, ${76 + tone * 0.7})`);
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, plankW, 256);

    // Dark caulking seam.
    ctx.fillStyle = 'rgba(66, 42, 25, 0.72)';
    ctx.fillRect(x, 0, 2, 256);

    // Fine grain.
    for (let k = 0; k < 8; k++) {
      ctx.strokeStyle = rng() > 0.5 ? 'rgba(92, 57, 30, 0.20)' : 'rgba(255, 224, 176, 0.18)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      const gx = x + 4 + rng() * (plankW - 8);
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(gx + rng() * 4 - 2, 80, gx + rng() * 4 - 2, 170, gx + rng() * 2 - 1, 256);
      ctx.stroke();
    }
  }

  const tex = finishTexture(canvas, anisotropy);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Rustic pale stone pavers for the front terrace. */
export function createFlagstoneTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const rng = mulberry32(442);
  ctx.fillStyle = '#b9a98d';
  ctx.fillRect(0, 0, 512, 512);
  const rows = 4;
  const rh = 512 / rows;
  for (let row = 0; row < rows; row++) {
    const offset = row % 2 === 0 ? 0 : 70;
    let x = -offset;
    while (x < 512) {
      const w = 105 + Math.floor(rng() * 65);
      const pad = 4;
      const tone = (rng() - 0.5) * 22;
      const g = ctx.createLinearGradient(0, row * rh, 0, row * rh + rh);
      g.addColorStop(0, `rgb(${235 + tone}, ${222 + tone}, ${196 + tone})`);
      g.addColorStop(1, `rgb(${216 + tone}, ${200 + tone}, ${170 + tone})`);
      ctx.fillStyle = g;
      const r = 9;
      roundRect(ctx, x + pad, row * rh + pad, w - pad * 2, rh - pad * 2, r);
      ctx.fill();
      // subtle bevel highlight
      ctx.strokeStyle = 'rgba(255, 250, 234, 0.42)';
      ctx.lineWidth = 2;
      roundRect(ctx, x + pad + 2, row * rh + pad + 2, w - pad * 2 - 4, rh - pad * 2 - 4, r);
      ctx.stroke();
      // speckles
      for (let k = 0; k < 12; k++) {
        ctx.fillStyle = rng() > 0.5 ? 'rgba(130, 110, 80, 0.08)' : 'rgba(255, 250, 235, 0.14)';
        ctx.beginPath();
        ctx.arc(x + pad + rng() * (w - pad * 2), row * rh + pad + rng() * (rh - pad * 2), 1 + rng() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      x += w;
    }
  }
  const tex = finishTexture(canvas, anisotropy);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Lettering on the yacht hull: «Мечта» in elegant italic serif. */
export function createYachtNameTexture(text: string, anisotropy = 8): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 256);
  ctx.clearRect(0, 0, 1024, 256);

  const navy = '#0e3c54';
  const gold = '#c4943c';

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 700 226px "Cormorant Garamond", Georgia, "Times New Roman", serif';
  // soft light halo keeps the lettering legible over the curved white hull
  ctx.save();
  ctx.shadowColor = 'rgba(255, 255, 255, 0.85)';
  ctx.shadowBlur = 8;
  ctx.fillStyle = navy;
  ctx.fillText(text, 512, 106);
  ctx.restore();

  ctx.fillStyle = navy;
  ctx.fillText(text, 512, 106);

  // Thin golden flourish under the name.
  const grad = ctx.createLinearGradient(240, 0, 784, 0);
  grad.addColorStop(0, 'rgba(196, 148, 60, 0)');
  grad.addColorStop(0.2, gold);
  grad.addColorStop(0.8, gold);
  grad.addColorStop(1, 'rgba(196, 148, 60, 0)');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(250, 214);
  ctx.quadraticCurveTo(512, 232, 774, 214);
  ctx.stroke();

  // Tiny diamond at the centre of the flourish.
  ctx.fillStyle = gold;
  ctx.save();
  ctx.translate(512, 223);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-6, -6, 12, 12);
  ctx.restore();

  const tex = finishTexture(canvas, anisotropy);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

/** Soft warm radial glow used by lantern, window and mast-light halos at night. */
export function createGlowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 63);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.16, 'rgba(255, 246, 222, 0.85)');
  g.addColorStop(0.42, 'rgba(255, 218, 156, 0.32)');
  g.addColorStop(1, 'rgba(255, 194, 112, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}
