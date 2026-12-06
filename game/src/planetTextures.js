// Procedural offscreen-canvas planetary globe and solar photosphere texture synthesizer

import { createSeededRng } from './sectorGenerator.js';

const textureCache = new Map();

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
  return h;
}

function withClippedDisc(ctx, size, drawFn) {
  const half = size * 0.5, r = half - 2;
  ctx.save();
  ctx.translate(half, half);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
  drawFn(r);
  ctx.restore();
}

function radBase(ctx, x0, y0, r0, x1, y1, r1, stops) {
  const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  for (const [p, c] of stops) g.addColorStop(p, c);
  return g;
}

function paintGasGiant(ctx, size, rng) {
  withClippedDisc(ctx, size, (r) => {
    const g = ctx.createLinearGradient(0, -r, 0, r);
    for (const [p, c] of [[0, '#4f2c1b'], [0.18, '#b66e33'], [0.36, '#f2c77c'], [0.5, '#c97c38'], [0.66, '#58b4c4'], [0.82, '#9e5c2c'], [1, '#2b160e']]) g.addColorStop(p, c);
    ctx.fillStyle = g; ctx.fillRect(-r, -r, r * 2, r * 2);

    const cols = ['#f8d896', '#d8863c', '#72d8e4', '#8e4522', '#ffe6b3', '#4998aa', '#b86a30'];
    for (let i = 0; i < 18; i++) {
      const y = -r * 0.92 + (i / 17) * r * 1.84, th = r * (0.05 + rng() * 0.09), amp = r * (0.025 + rng() * 0.045), ph = rng() * Math.PI * 2;
      ctx.fillStyle = cols[i % cols.length]; ctx.globalAlpha = 0.24 + rng() * 0.34;
      ctx.beginPath(); ctx.moveTo(-r * 1.1, y - th * 0.5);
      for (let x = -r; x <= r * 1.1; x += r * 0.25) ctx.lineTo(x, y - th * 0.5 + Math.sin((x / r) * 3.8 + ph) * amp);
      for (let x = r * 1.1; x >= -r; x -= r * 0.25) ctx.lineTo(x, y + th * 0.5 + Math.sin((x / r) * 3.8 + ph + 0.6) * amp);
      ctx.closePath(); ctx.fill();
    }

    ctx.globalAlpha = 0.92;
    const sx = -r * 0.18, sy = r * 0.24;
    ctx.fillStyle = radBase(ctx, sx, sy, r * 0.03, sx, sy, r * 0.26, [[0, '#fff2cf'], [0.45, '#f29f44'], [0.82, '#a33c1c'], [1, 'rgba(163,60,28,0)']]);
    ctx.beginPath(); ctx.ellipse(sx, sy, r * 0.27, r * 0.145, 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,232,182,0.75)'; ctx.lineWidth = Math.max(1.5, r * 0.02);
    ctx.beginPath(); ctx.ellipse(sx, sy, r * 0.18, r * 0.085, 0.1, 0.4, Math.PI * 1.75); ctx.stroke();

    ctx.fillStyle = 'rgba(130,236,245,0.55)';
    ctx.beginPath(); ctx.ellipse(r * 0.28, -r * 0.26, r * 0.15, r * 0.075, -0.12, 0, Math.PI * 2); ctx.fill();

    ctx.globalAlpha = 0.42; ctx.fillStyle = '#09070d';
    ctx.beginPath();
    ctx.moveTo(-r * 1.1, -r * 0.09); ctx.quadraticCurveTo(0, r * 0.04, r * 1.1, -r * 0.07);
    ctx.lineTo(r * 1.1, r * 0.05); ctx.quadraticCurveTo(0, r * 0.16, -r * 1.1, r * 0.03);
    ctx.closePath(); ctx.fill();
  });
}

function paintVolcanic(ctx, size, rng) {
  withClippedDisc(ctx, size, (r) => {
    ctx.fillStyle = radBase(ctx, -r * 0.2, -r * 0.2, r * 0.1, 0, 0, r * 1.05, [[0, '#6e3424'], [0.55, '#3b1915'], [1, '#16080b']]);
    ctx.fillRect(-r, -r, r * 2, r * 2);
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(20,8,10,0.45)' : 'rgba(128,56,36,0.34)';
      ctx.beginPath(); ctx.arc((rng() * 2 - 1) * r * 0.85, (rng() * 2 - 1) * r * 0.85, r * (0.08 + rng() * 0.17), 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      let x = (rng() * 2 - 1) * r * 0.65, y = (rng() * 2 - 1) * r * 0.65, a = rng() * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) { a += (rng() - 0.5) * 1.1; x += Math.cos(a) * r * 0.19; y += Math.sin(a) * r * 0.19; ctx.lineTo(x, y); }
      ctx.strokeStyle = 'rgba(255,110,32,0.55)'; ctx.lineWidth = Math.max(3, r * 0.075); ctx.stroke();
      ctx.strokeStyle = '#ffdf78'; ctx.lineWidth = Math.max(1.2, r * 0.025); ctx.stroke();
    }
    ctx.fillStyle = radBase(ctx, r * 0.16, -r * 0.12, 1, r * 0.16, -r * 0.12, r * 0.24, [[0, '#fff2b0'], [0.4, '#ff7b24'], [1, 'rgba(255,80,20,0)']]);
    ctx.beginPath(); ctx.arc(r * 0.16, -r * 0.12, r * 0.24, 0, Math.PI * 2); ctx.fill();
  });
}

function paintOceanic(ctx, size, rng) {
  withClippedDisc(ctx, size, (r) => {
    ctx.fillStyle = radBase(ctx, -r * 0.25, -r * 0.25, r * 0.08, 0, 0, r * 1.1, [[0, '#44b8e2'], [0.45, '#19629c'], [1, '#081b36']]);
    ctx.fillRect(-r, -r, r * 2, r * 2);
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i < 4 ? 'rgba(218,248,255,0.78)' : 'rgba(66,214,224,0.42)';
      ctx.beginPath(); ctx.ellipse((rng() * 2 - 1) * r * 0.72, (rng() * 2 - 1) * r * 0.72, r * (0.12 + rng() * 0.16), r * (0.06 + rng() * 0.09), rng() * Math.PI, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(232,250,255,0.85)';
    ctx.beginPath(); ctx.ellipse(0, -r * 0.88, r * 0.58, r * 0.24, 0, 0, Math.PI * 2); ctx.ellipse(0, r * 0.9, r * 0.52, r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(244,252,255,0.64)'; ctx.lineCap = 'round';
    for (let i = 0; i < 11; i++) {
      const y = -r * 0.72 + (i / 10) * r * 1.44;
      ctx.lineWidth = Math.max(1.5, r * (0.03 + rng() * 0.045));
      ctx.beginPath(); ctx.moveTo(-r * 0.85, y); ctx.bezierCurveTo(-r * 0.25, y - r * 0.14, r * 0.3, y + r * 0.14, r * 0.85, y - r * 0.04); ctx.stroke();
    }
    ctx.fillStyle = radBase(ctx, -r * 0.34, -r * 0.3, 1, -r * 0.34, -r * 0.3, r * 0.34, [[0, 'rgba(255,255,255,0.65)'], [1, 'rgba(130,232,255,0)']]);
    ctx.beginPath(); ctx.arc(-r * 0.34, -r * 0.3, r * 0.34, 0, Math.PI * 2); ctx.fill();
  });
}

function paintCrystalline(ctx, size, rng) {
  withClippedDisc(ctx, size, (r) => {
    ctx.fillStyle = radBase(ctx, -r * 0.25, -r * 0.25, r * 0.1, 0, 0, r * 1.1, [[0, '#88c6ff'], [0.5, '#3b428f'], [1, '#10112e']]);
    ctx.fillRect(-r, -r, r * 2, r * 2);
    for (let i = 0; i < 15; i++) {
      const cx = (rng() * 2 - 1) * r * 0.72, cy = (rng() * 2 - 1) * r * 0.72, rad = r * (0.14 + rng() * 0.2);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(146,224,255,0.22)' : 'rgba(22,26,68,0.34)';
      ctx.beginPath();
      for (let s = 0; s < 5; s++) {
        const a = (s / 5) * Math.PI * 2 + rng() * 0.4;
        if (s === 0) ctx.moveTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        else ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      }
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(104,242,255,0.84)'; ctx.lineWidth = Math.max(1.5, r * 0.026);
    for (let i = 0; i < 8; i++) {
      let x = (rng() * 2 - 1) * r * 0.6, y = (rng() * 2 - 1) * r * 0.6;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 4; s++) { x += (rng() * 2 - 1) * r * 0.35; y += (rng() * 2 - 1) * r * 0.35; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
}

function paintRocky(ctx, size, body, rng) {
  withClippedDisc(ctx, size, (r) => {
    ctx.fillStyle = radBase(ctx, -r * 0.22, -r * 0.22, r * 0.1, 0, 0, r * 1.1, [[0, body.palette.light], [0.55, body.palette.base], [1, body.palette.dark]]);
    ctx.fillRect(-r, -r, r * 2, r * 2);
    for (let i = 0; i < 18; i++) {
      const cx = (rng() * 2 - 1) * r * 0.72, cy = (rng() * 2 - 1) * r * 0.72, cr = r * (0.06 + rng() * 0.14);
      ctx.fillStyle = 'rgba(10,10,18,0.32)'; ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,232,198,0.26)'; ctx.lineWidth = Math.max(1, r * 0.018); ctx.beginPath(); ctx.arc(cx, cy, cr, -2.4, 0.5); ctx.stroke();
    }
  });
}

function paintStar(ctx, size, rng) {
  withClippedDisc(ctx, size, (r) => {
    ctx.fillStyle = radBase(ctx, -r * 0.16, -r * 0.16, r * 0.08, 0, 0, r, [[0, '#fffbe6'], [0.38, '#ffd26a'], [0.72, '#ff7d24'], [1, '#a8260e']]);
    ctx.fillRect(-r, -r, r * 2, r * 2);
    for (let i = 0; i < 44; i++) {
      const a = rng() * Math.PI * 2, dist = Math.sqrt(rng()) * r * 0.88;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,250,224,0.28)' : 'rgba(176,44,14,0.22)';
      ctx.beginPath(); ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, r * (0.06 + rng() * 0.13), 0, Math.PI * 2); ctx.fill();
    }
  });
}

export function getPlanetTexture(body, pixelSize = 192) {
  if (!body || typeof document === 'undefined') return null;
  const key = `${body.id}:${body.kind}:${pixelSize}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = pixelSize;
  const ctx = canvas.getContext('2d');
  const rng = createSeededRng(hashString(key));
  const painters = { star: paintStar, gas_giant: paintGasGiant, volcanic: paintVolcanic, oceanic: paintOceanic, relic_moon: paintCrystalline };
  const fn = painters[body.kind];
  if (fn) fn(ctx, pixelSize, rng);
  else paintRocky(ctx, pixelSize, body, rng);

  textureCache.set(key, canvas);
  return canvas;
}
