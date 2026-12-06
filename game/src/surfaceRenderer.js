// 2.5D planetary surface renderer: alien horizon with looming ringed gas giant, parallax ridges, and 6-wheel rover

import { getPlanetTexture } from './planetTextures.js';
import { findBodyById } from './sectorGenerator.js';
import { surfaceHeightAt } from './surfaceRover.js';

const BIOME_PALETTES = {
  crystalline: { sky: ['#070a1c', '#182452', '#3c5488'], haze: 'rgba(98,224,255,0.22)', ridges: ['#141d42', '#1d2856', '#27346b'], ground: ['#3e528a', '#222b52', '#10142a'], edge: '#8ae8ff', glow: '#4de2f0', accent: '#f0be64', dust: 'rgba(155,226,255,0.55)' },
  volcanic: { sky: ['#12070a', '#3d1712', '#8a381d'], haze: 'rgba(255,132,54,0.26)', ridges: ['#2b100e', '#3f1713', '#541f18'], ground: ['#4e221b', '#2a110f', '#140808'], edge: '#ff9b42', glow: '#ff7b24', accent: '#ffe07d', dust: 'rgba(255,178,120,0.55)' },
  oceanic_ice: { sky: ['#061326', '#12395c', '#428ea8'], haze: 'rgba(140,240,255,0.24)', ridges: ['#133352', '#1f4b70', '#2d668f'], ground: ['#7cc8de', '#2c5c7a', '#11273b'], edge: '#dffbff', glow: '#5ceeff', accent: '#f0be64', dust: 'rgba(218,250,255,0.6)' },
  sulfuric_rim: { sky: ['#120d08', '#3d2815', '#875a2b'], haze: 'rgba(245,194,108,0.24)', ridges: ['#2c1c10', '#442c18', '#5e3c20'], ground: ['#87552d', '#4c2d17', '#1f120a'], edge: '#f2c179', glow: '#ffd080', accent: '#4de2f0', dust: 'rgba(240,198,132,0.55)' },
};

function drawPoly(ctx, pts, fill, stroke, lw = 2) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function fillGlow(ctx, x, y, r0, r1, stops) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  for (const [p, c] of stops) g.addColorStop(p, c);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r1, 0, Math.PI * 2); ctx.fill();
}

function linGrad(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [p, c] of stops) g.addColorStop(p, c);
  return g;
}

export class SurfaceRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
  }

  resize(width, height, dpr = 1) {
    this.width = Math.max(320, Math.floor(width));
    this.height = Math.max(240, Math.floor(height));
    this.dpr = Math.min(2, Math.max(1, dpr));
  }

  worldToScreenX(surface, wx) { return wx - surface.cameraX + this.width * 0.42; }

  render(state, timeSec) {
    const surface = state.surface;
    if (!surface) return;
    const ctx = this.ctx;
    const pal = BIOME_PALETTES[surface.biome] || BIOME_PALETTES.crystalline;
    const groundBaseY = this.height * 0.64;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    this.drawAlienSky(ctx, state, surface, pal, timeSec, groundBaseY);
    this.drawParallaxMountains(ctx, surface, pal, groundBaseY);
    this.drawSurfaceTerrain(ctx, surface, pal, timeSec, groundBaseY);
    this.drawSurfaceSites(ctx, surface, pal, timeSec, groundBaseY);
    this.drawWheelTracksAndDust(ctx, surface, pal, groundBaseY);
    this.drawSurfaceRover(ctx, surface, pal, timeSec, groundBaseY);
    ctx.restore();
  }

  drawAlienSky(ctx, state, surface, pal, timeSec, groundBaseY) {
    ctx.fillStyle = linGrad(ctx, 0, 0, 0, groundBaseY + 30, [[0, pal.sky[0]], [0.55, pal.sky[1]], [1, pal.sky[2]]]);
    ctx.fillRect(0, 0, this.width, this.height);

    const camShift = surface.cameraX * 0.04;
    for (let i = 0; i < 110; i++) {
      const sx = (((i * 197.3) - camShift) % this.width + this.width) % this.width;
      const sy = (i * 83.7) % (groundBaseY * 0.68);
      ctx.globalAlpha = (1 - sy / (groundBaseY * 0.78)) * 0.85 * (0.55 + 0.45 * Math.sin(timeSec * 1.6 + i));
      ctx.fillStyle = i % 4 === 0 ? '#ffe4b5' : '#e6f2ff';
      ctx.beginPath(); ctx.arc(sx, sy, i % 9 === 0 ? 1.8 : 1.0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Amber Solis Cinder star on upper-right horizon
    const sunX = this.width * 0.82 - surface.cameraX * 0.025, sunY = groundBaseY * 0.42, sunR = 36;
    fillGlow(ctx, sunX, sunY, sunR * 0.3, sunR * 5.2, [[0, 'rgba(255,245,206,0.94)'], [0.24, 'rgba(255,168,66,0.52)'], [0.58, 'rgba(210,82,28,0.16)'], [1, 'rgba(0,0,0,0)']]);
    const starTex = getPlanetTexture(state.sector.star, 160);
    if (starTex) ctx.drawImage(starTex, sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);

    // Huge ringed gas giant Aurelia-V looming cleanly in unobstructed alien sky
    const aurelia = findBodyById(state.sector, 'aurelia-5');
    if (aurelia) {
      const gr = 138;
      ctx.save();
      ctx.translate(this.width * 0.51 - surface.cameraX * 0.05, groundBaseY * 0.52);
      fillGlow(ctx, 0, 0, gr * 0.8, gr * 1.55, [[0, 'rgba(244,198,118,0.28)'], [1, 'rgba(0,0,0,0)']]);
      this.drawHorizonRings(ctx, gr, true);

      const tex = getPlanetTexture(aurelia, 256);
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, gr, 0, Math.PI * 2); ctx.clip();
      ctx.rotate(-0.24);
      if (tex) ctx.drawImage(tex, -gr, -gr, gr * 2, gr * 2);
      ctx.rotate(0.24);
      const sh = ctx.createRadialGradient(-gr * 0.62, gr * 0.14, gr * 0.12, -gr * 0.62, gr * 0.14, gr * 1.48);
      sh.addColorStop(0, 'rgba(6,10,26,0.92)'); sh.addColorStop(0.62, 'rgba(12,20,46,0.56)'); sh.addColorStop(1, 'rgba(12,20,46,0)');
      ctx.fillStyle = sh; ctx.fillRect(-gr, -gr, gr * 2, gr * 2);
      ctx.restore();

      ctx.strokeStyle = 'rgba(255,224,156,0.65)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, gr, -1.1, 1.05); ctx.stroke();
      this.drawHorizonRings(ctx, gr, false);
      ctx.restore();
    }

    ctx.fillStyle = linGrad(ctx, 0, groundBaseY - 110, 0, groundBaseY + 25, [[0, 'rgba(0,0,0,0)'], [1, pal.haze]]);
    ctx.fillRect(0, groundBaseY - 110, this.width, 135);
  }

  drawHorizonRings(ctx, r, isBack) {
    ctx.save(); ctx.rotate(-0.24); ctx.scale(1, 0.29);
    const a0 = isBack ? Math.PI : 0, a1 = isBack ? Math.PI * 2 : Math.PI;
    for (const [col, lw, rad] of [['rgba(244,206,136,0.58)', r * 0.34, r * 1.72], ['rgba(255,244,214,0.48)', 3, r * 1.62], ['rgba(116,218,236,0.42)', r * 0.16, r * 1.38]]) {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(0, 0, rad, a0, a1); ctx.stroke();
    }
    ctx.restore();
  }

  drawParallaxMountains(ctx, surface, pal, groundBaseY) {
    for (const [par, yOff, amp, freq, col, jag] of [[0.16, -92, 52, 0.0028, pal.ridges[0], 16], [0.34, -52, 40, 0.0046, pal.ridges[1], 20], [0.58, -18, 26, 0.0072, pal.ridges[2], 14]]) {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, this.height);
      for (let sx = 0; sx <= this.width + 24; sx += 24) {
        const wx = sx + surface.cameraX * par;
        const ridge = Math.sin(wx * freq) * amp + Math.cos(wx * freq * 2.3 + 1.4) * amp * 0.42 + Math.sin(wx * freq * 5.1) * jag;
        ctx.lineTo(sx, groundBaseY + yOff - Math.abs(ridge));
      }
      ctx.lineTo(this.width, this.height); ctx.closePath(); ctx.fill();
    }
  }

  drawSurfaceTerrain(ctx, surface, pal, timeSec, groundBaseY) {
    ctx.fillStyle = linGrad(ctx, 0, groundBaseY - 60, 0, this.height, [[0, pal.ground[0]], [0.35, pal.ground[1]], [1, pal.ground[2]]]);
    ctx.beginPath(); ctx.moveTo(-10, this.height + 10);
    for (let sx = -10; sx <= this.width + 20; sx += 12) ctx.lineTo(sx, groundBaseY + surfaceHeightAt(surface, sx - this.width * 0.42 + surface.cameraX));
    ctx.lineTo(this.width + 20, this.height + 10); ctx.closePath(); ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 2;
    for (const depth of [26, 62, 108]) {
      ctx.beginPath();
      for (let sx = 0; sx <= this.width + 20; sx += 20) {
        const wx = sx - this.width * 0.42 + surface.cameraX;
        const sy = groundBaseY + surfaceHeightAt(surface, wx) + depth + Math.sin(wx * 0.014 + depth) * 6;
        if (sx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.stroke();
    }

    ctx.strokeStyle = pal.edge; ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let sx = 0; sx <= this.width + 12; sx += 12) {
      const sy = groundBaseY + surfaceHeightAt(surface, sx - this.width * 0.42 + surface.cameraX);
      if (sx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.stroke();

    for (const pl of surface.plumes) {
      const sx = this.worldToScreenX(surface, pl.x);
      if (sx < -60 || sx > this.width + 60) continue;
      const sy = groundBaseY + pl.y, h = 48 + Math.sin(timeSec * 2.8 + pl.phase) * 14;
      const g = linGrad(ctx, sx, sy, sx, sy - h, [[0, surface.biome === 'volcanic' ? 'rgba(255,130,42,0.55)' : 'rgba(92,232,255,0.42)'], [1, 'rgba(0,0,0,0)']]);
      drawPoly(ctx, [[sx - 8, sy], [sx - 22, sy - h], [sx + 22, sy - h], [sx + 8, sy]], g);
    }

    for (const rk of surface.rocks) {
      const sx = this.worldToScreenX(surface, rk.x);
      if (sx < -40 || sx > this.width + 40) continue;
      const sy = groundBaseY + rk.y + 2;
      if (rk.tall && rk.glow) {
        ctx.globalAlpha = 0.72;
        drawPoly(ctx, [[sx - rk.size * 0.35, sy], [sx, sy - rk.size * 2.1], [sx + rk.size * 0.38, sy]], pal.glow);
        ctx.globalAlpha = 1;
      } else {
        drawPoly(ctx, [[sx - rk.size, sy], [sx - rk.size * 0.45, sy - rk.size * 0.65], [sx + rk.size * 0.35, sy - rk.size * 0.52], [sx + rk.size * 0.9, sy]], pal.ridges[2], pal.edge, 1);
      }
    }
  }

  drawSurfaceSites(ctx, surface, pal, timeSec, groundBaseY) {
    for (const site of surface.sites) {
      const sx = this.worldToScreenX(surface, site.x);
      if (sx < -120 || sx > this.width + 120) continue;
      const pulse = 0.7 + 0.3 * Math.sin(timeSec * 3.4 + site.x);
      ctx.save(); ctx.translate(sx, groundBaseY + site.y);
      fillGlow(ctx, 0, -36, 4, 74, [[0, site.collected ? 'rgba(82,227,164,0.28)' : 'rgba(77,226,240,0.48)'], [1, 'rgba(0,0,0,0)']]);

      const primary = site.collected ? '#52e3a4' : pal.glow;
      drawPoly(ctx, [[-16, 4], [-11, -58], [0, -84], [12, -56], [17, 4]], '#182442', primary, 2.5);
      ctx.globalAlpha = 0.68 * pulse;
      drawPoly(ctx, [[-27, 4], [-22, -34], [-13, 4]], primary);
      drawPoly(ctx, [[14, 4], [24, -40], [29, 4]], primary);
      ctx.globalAlpha = 1;
      drawPoly(ctx, [[0, -58], [7, -45], [0, -32], [-7, -45]], site.collected ? '#c9ffe4' : pal.accent);

      if (site.drillProgress > 0 && !site.collected) {
        ctx.strokeStyle = 'rgba(77,226,240,0.28)'; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(0, -45, 42, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = '#f0be64';
        ctx.beginPath(); ctx.arc(0, -45, 42, -Math.PI / 2, -Math.PI / 2 + site.drillProgress * Math.PI * 2); ctx.stroke();
      }

      ctx.textAlign = 'center';
      ctx.fillStyle = site.collected ? '#72f2bc' : '#f7f1e3';
      ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
      ctx.fillText(site.name.toUpperCase(), 0, -100);
      ctx.fillStyle = site.collected ? '#52e3a4' : '#f0be64';
      ctx.font = 'bold 11px ui-monospace, Menlo, monospace';
      ctx.fillText(site.collected ? 'CORE EXTRACTED ✓' : site.drillProgress > 0 ? `DRILLING CORE ${Math.round(site.drillProgress * 100)}%` : 'PRECURSOR CORE • [SPACE] DRILL', 0, -85);
      ctx.restore();
    }
  }

  drawWheelTracksAndDust(ctx, surface, pal, groundBaseY) {
    ctx.fillStyle = 'rgba(8,12,24,0.58)';
    for (const tr of surface.wheelTracks) {
      const sx = this.worldToScreenX(surface, tr.x);
      if (sx >= -20 && sx <= this.width + 20) ctx.fillRect(sx - 5, groundBaseY + tr.y - 1, 10, 4);
    }
    for (const p of surface.dustParticles) {
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = pal.dust;
      ctx.beginPath(); ctx.arc(this.worldToScreenX(surface, p.x), groundBaseY + p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawSurfaceRover(ctx, surface, pal, timeSec, groundBaseY) {
    const r = surface.rover;
    const rx = this.worldToScreenX(surface, r.x), ry = groundBaseY + r.y;

    if (r.drilling && r.drillBeamEnd) {
      const ex = this.worldToScreenX(surface, r.drillBeamEnd.x), ey = groundBaseY + r.drillBeamEnd.y;
      const mx = rx + r.facing * 12, my = ry - 38;
      ctx.save();
      ctx.strokeStyle = 'rgba(77,226,240,0.36)'; ctx.lineWidth = 12;
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.strokeStyle = '#6cf4ff'; ctx.lineWidth = 3.6;
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const t = 1 - ((timeSec * 1.4 + i * 0.25) % 1);
        ctx.fillStyle = '#ffe28a';
        ctx.beginPath(); ctx.arc(mx + (ex - mx) * t, my + (ey - my) * t, 4.4, 0, Math.PI * 2); ctx.fill();
      }
      fillGlow(ctx, ex, ey, 2, 28, [[0, '#fff'], [0.45, '#5ceeff'], [1, 'rgba(77,226,240,0)']]);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(rx, ry); ctx.rotate(r.pitch); ctx.scale(r.facing * 1.08, 1.08);
    drawPoly(ctx, [[26, -24], [245, -54], [245, 26], [26, -12]], linGrad(ctx, 28, -22, 240, 16, [[0, 'rgba(255,234,176,0.46)'], [0.6, 'rgba(240,198,120,0.16)'], [1, 'rgba(240,198,120,0)']]));

    if (r.jumpJet > 0.05) {
      const fLen = (24 + r.jumpJet * 22) * (0.85 + 0.2 * Math.sin(timeSec * 45));
      for (const nx of [-18, 14]) {
        drawPoly(ctx, [[nx - 5, -6], [nx, -6 + fLen], [nx + 5, -6]], linGrad(ctx, nx, -6, nx, -6 + fLen, [[0, '#fff'], [0.35, '#5ceeff'], [0.75, 'rgba(255,164,66,0.82)'], [1, 'rgba(255,100,32,0)']]));
      }
    }

    const b = r.suspensionBounce;
    ctx.strokeStyle = '#9aaec7'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-26, -8); ctx.lineTo(-14, -20 + b); ctx.lineTo(14, -20 + b); ctx.lineTo(26, -8); ctx.moveTo(0, -8); ctx.lineTo(0, -19 + b); ctx.stroke();

    for (const wx of [-26, 0, 26]) {
      ctx.save(); ctx.translate(wx, -8);
      ctx.fillStyle = '#182030'; ctx.strokeStyle = '#d9ae60'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.rotate(r.wheelPhase); ctx.strokeStyle = '#8fa6c2'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(5, 0); ctx.moveTo(0, -5); ctx.lineTo(0, 5); ctx.stroke();
      ctx.restore();
    }

    ctx.translate(0, b);
    drawPoly(ctx, [[-30, -16], [-24, -32], [16, -32], [31, -22], [28, -14], [-28, -14]], '#f2eadb', '#d9ae60', 2);
    drawPoly(ctx, [[8, -30], [16, -30], [27, -22], [10, -21]], '#4de2f0', '#142033', 1.5);
    ctx.fillStyle = '#25354e'; ctx.fillRect(-29, -30, 12, 11);
    ctx.fillStyle = '#ffae42'; ctx.fillRect(-26, -27, 6, 4);
    ctx.strokeStyle = '#e7decb'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(4, -32); ctx.lineTo(10, -43); ctx.stroke();
    ctx.fillStyle = '#5ceeff'; ctx.beginPath(); ctx.arc(12, -43, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff5cf'; ctx.beginPath(); ctx.arc(28, -18, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
