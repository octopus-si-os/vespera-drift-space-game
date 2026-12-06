// Procedural Canvas 2D orbital renderer for Solis Cinder: textured globes, twin-boom cutter, VFX, and Astrolabe Chart

import { computeFuelRangeRadius, predictTrajectory } from './shipPhysics.js';
import { findBodyById } from './sectorGenerator.js';
import { getPlanetTexture } from './planetTextures.js';

const MONO = 'ui-monospace, Menlo, monospace';
const SANS = '"Trebuchet MS", sans-serif';

function fillCircle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function strokeCircle(ctx, x, y, r, color, width, dash = []) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

function radialGlow(ctx, x, y, r0, r1, stops) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  for (const [pos, col] of stops) g.addColorStop(pos, col);
  fillCircle(ctx, x, y, r1, g);
}

function linGrad(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [pos, col] of stops) g.addColorStop(pos, col);
  return g;
}

function drawPoly(ctx, pts, fill, stroke, lw = 1.2) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function drawText(ctx, text, x, y, color, font, align = 'center') {
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function drawBadge(ctx, text, x, y, w, h, bg, border, color, font, lw = 4) {
  ctx.fillStyle = bg;
  ctx.fillRect(x - w * 0.5, y - h * 0.72, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = lw;
  ctx.strokeRect(x - w * 0.5, y - h * 0.72, w, h);
  drawText(ctx, text, x, y, color, font);
}

export class SpaceRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
    this.camera = { x: 0, y: 0, zoom: 1.0, targetZoom: 1.0 };
  }

  resize(width, height, dpr = 1) {
    this.width = Math.max(320, Math.floor(width));
    this.height = Math.max(240, Math.floor(height));
    this.dpr = Math.min(2, Math.max(1, dpr));
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  snapCamera(x, y, zoom) { this.camera = { x, y, zoom, targetZoom: zoom }; }

  worldToScreen(wx, wy) {
    return { x: (wx - this.camera.x) * this.camera.zoom + this.width * 0.5, y: (wy - this.camera.y) * this.camera.zoom + this.height * 0.5 };
  }

  screenToWorld(sx, sy) {
    return { x: (sx - this.width * 0.5) / this.camera.zoom + this.camera.x, y: (sy - this.height * 0.5) / this.camera.zoom + this.camera.y };
  }

  updateCamera(state, dt) {
    if (state.cameraLock) { Object.assign(this.camera, state.cameraLock); return; }
    const lerp = Math.min(1, dt * 6.5);
    if (state.chartMode) {
      const tz = Math.max(0.11, Math.min(0.24, Math.min((this.width * 0.62) / (state.sector.radius * 2), (this.height * 0.66) / (state.sector.radius * 2))));
      this.camera.x += (140 - this.camera.x) * lerp;
      this.camera.y += (20 - this.camera.y) * lerp;
      this.camera.zoom += (tz - this.camera.zoom) * lerp;
    } else {
      const tz = state.userZoom ?? 0.96;
      this.camera.x += (state.ship.x + state.ship.vx * 0.34 - this.camera.x) * lerp;
      this.camera.y += (state.ship.y + state.ship.vy * 0.34 - this.camera.y) * lerp;
      this.camera.zoom += (tz - this.camera.zoom) * lerp;
    }
  }

  render(state, timeSec) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    this.drawDeepSpaceBackdrop(ctx, state.sector, timeSec);

    ctx.save();
    ctx.translate(this.width * 0.5, this.height * 0.5);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    this.drawCartographyGrid(ctx, state.sector, state.chartMode);
    this.drawNebulaLobes(ctx, state.sector);
    this.drawOrbitsAndGravityContours(ctx, state);
    this.drawCentralStar(ctx, state.sector.star, timeSec);

    if (state.chartMode) {
      this.drawFuelEnvelope(ctx, state.ship, state.log.upgradesInstalled);
      this.drawRouteComparison(ctx, state, timeSec);
    }

    for (const body of state.sector.bodies) this.drawCelestialBody(ctx, body, state, timeSec);
    this.drawShipWake(ctx, state.ship);
    this.drawPredictedTrajectory(ctx, state, timeSec);
    this.drawTetherBeams(ctx, state, timeSec);
    this.drawScannerWaves(ctx, state.scanner, state.chartMode);
    this.drawSurveyCutter(ctx, state.ship, timeSec, state.chartMode);
    this.drawBodyLabels(ctx, state, timeSec);
    ctx.restore();

    if (!state.chartMode && !state.log.expeditionEnded) this.drawEdgeBearings(ctx, state);
    if (state.ship.hazardLevel > 0.05) {
      const vig = ctx.createRadialGradient(this.width * 0.5, this.height * 0.5, this.height * 0.25, this.width * 0.5, this.height * 0.5, this.width * 0.62);
      vig.addColorStop(0, 'rgba(255,80,40,0)');
      vig.addColorStop(1, `rgba(255,72,42,${Math.min(0.45, state.ship.hazardLevel * 0.42)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    ctx.restore();
  }

  drawDeepSpaceBackdrop(ctx, sector, timeSec) {
    const bg = ctx.createRadialGradient(this.width * 0.44, this.height * 0.46, 36, this.width * 0.5, this.height * 0.5, Math.max(this.width, this.height) * 0.88);
    bg.addColorStop(0, '#161428'); bg.addColorStop(0.5, '#0b0c18'); bg.addColorStop(1, '#05050b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    const wrapW = this.width + 180, wrapH = this.height + 180;
    for (const st of sector.stars) {
      let sx = (st.x - this.camera.x * st.depth) % wrapW;
      let sy = (st.y - this.camera.y * st.depth) % wrapH;
      if (sx < -90) sx += wrapW; else if (sx > this.width + 90) sx -= wrapW;
      if (sy < -90) sy += wrapH; else if (sy > this.height + 90) sy -= wrapH;

      ctx.globalAlpha = st.alpha * (0.72 + 0.28 * Math.sin(timeSec * st.twinkleSpeed + st.twinklePhase));
      fillCircle(ctx, sx, sy, st.size, st.tint);
      if (st.flare) {
        const arm = st.size * 3.8;
        ctx.strokeStyle = st.tint; ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy); ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm); ctx.lineTo(sx, sy + arm);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawCartographyGrid(ctx, sector, chartMode) {
    ctx.save();
    const gridCol = chartMode ? 'rgba(218,174,96,0.16)' : 'rgba(218,174,96,0.06)';
    for (const r of [640, 1260, 1860]) strokeCircle(ctx, 0, 0, r, gridCol, chartMode ? 5 : 1.1);

    ctx.strokeStyle = gridCol;
    ctx.lineWidth = chartMode ? 5 : 1.1;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.moveTo(Math.cos(a) * 260, Math.sin(a) * 260);
      ctx.lineTo(Math.cos(a) * (sector.radius + 90), Math.sin(a) * (sector.radius + 90));
    }
    ctx.stroke();

    if (chartMode) {
      for (const z of sector.frontierZones || []) {
        strokeCircle(ctx, 0, 0, z.radius, z.color, 8, [28, 22]);
        drawText(ctx, z.name, -z.radius * 0.45, -z.radius * 0.88, z.color.replace(/0\.\d+\)$/, '0.94)'), `bold 46px ${MONO}`);
      }
      strokeCircle(ctx, 0, 0, sector.radius + 55, 'rgba(240,190,100,0.46)', 7);
      ctx.strokeStyle = 'rgba(240,190,100,0.46)'; ctx.lineWidth = 6;
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const inner = sector.radius + (i % 3 === 0 ? 22 : 38);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * (sector.radius + 64), Math.sin(a) * (sector.radius + 64));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawNebulaLobes(ctx, sector) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const n of sector.nebulae) radialGlow(ctx, n.x, n.y, n.radius * 0.08, n.radius, [[0, n.core], [0.45, n.color], [1, 'rgba(0,0,0,0)']]);
    ctx.restore();
  }

  drawOrbitsAndGravityContours(ctx, state) {
    const { sector, chartMode } = state;
    ctx.save();
    for (const b of sector.bodies) {
      if (!b.revealed && !b.pinged && !chartMode) continue;
      const col = b.anomaly ? (chartMode ? 'rgba(240,190,100,0.3)' : 'rgba(240,190,100,0.12)') : (chartMode ? 'rgba(130,198,240,0.24)' : 'rgba(130,198,240,0.09)');
      strokeCircle(ctx, 0, 0, b.orbitRadius, col, chartMode ? 5 : 1.1, b.anomaly ? [16, 12] : []);
      if (b.revealed && b.gravityRadius > 120) {
        for (let c = 1; c <= 2; c++) {
          const r = b.radius + ((b.gravityRadius - b.radius) * c) / 2;
          strokeCircle(ctx, b.x, b.y, r, b.fuelSource ? `rgba(82,227,164,${chartMode ? 0.26 : 0.11})` : `rgba(77,226,240,${chartMode ? 0.2 : 0.08})`, chartMode ? 4 : 1, [8, 8]);
        }
      }
    }
    strokeCircle(ctx, 0, 0, sector.star.hazardRadius, chartMode ? 'rgba(255,118,56,0.5)' : 'rgba(255,118,56,0.24)', chartMode ? 6 : 1.5, [12, 10]);
    ctx.restore();
  }

  drawCentralStar(ctx, star, timeSec) {
    ctx.save();
    radialGlow(ctx, 0, 0, star.radius * 0.5, star.radius * 3.4, [[0, 'rgba(255,238,178,0.82)'], [0.28, 'rgba(255,144,46,0.42)'], [0.62, 'rgba(184,52,22,0.16)'], [1, 'rgba(0,0,0,0)']]);
    ctx.strokeStyle = 'rgba(255,186,92,0.58)'; ctx.lineWidth = 4.5;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + timeSec * 0.08;
      ctx.beginPath(); ctx.arc(0, 0, star.radius + 14 + Math.sin(timeSec * 1.5 + i * 2) * 9, a, a + 0.42); ctx.stroke();
    }
    const tex = getPlanetTexture(star, 256);
    if (tex) { ctx.rotate(timeSec * 0.03); ctx.drawImage(tex, -star.radius, -star.radius, star.radius * 2, star.radius * 2); }
    ctx.restore();
  }

  drawFuelEnvelope(ctx, ship, upgrades) {
    const rangeR = computeFuelRangeRadius(ship, upgrades);
    ctx.save();
    fillCircle(ctx, ship.x, ship.y, rangeR, 'rgba(77,226,240,0.05)');
    strokeCircle(ctx, ship.x, ship.y, rangeR, 'rgba(77,226,240,0.68)', 8, [30, 18]);
    drawText(ctx, `FUEL ΔV ENVELOPE (${Math.round(ship.fuel)}%)`, ship.x, ship.y - rangeR - 30, '#8ef5ff', `bold 50px ${MONO}`);
    ctx.restore();
  }

  drawRouteComparison(ctx, state, timeSec) {
    const { ship, sector } = state;
    const target = findBodyById(sector, ship.waypointBodyId) || findBodyById(sector, 'rift-gate');
    const aurelia = findBodyById(sector, 'aurelia-5');
    if (!target) return;

    ctx.save();
    ctx.strokeStyle = 'rgba(255,102,114,0.8)'; ctx.lineWidth = 8; ctx.setLineDash([22, 18]);
    ctx.beginPath(); ctx.moveTo(ship.x, ship.y); ctx.lineTo(target.x, target.y); ctx.stroke(); ctx.setLineDash([]);
    drawBadge(ctx, 'DIRECT: -88% ΔV [OUT OF RANGE]', (ship.x + target.x) * 0.5, (ship.y + target.y) * 0.5 - 82, 820, 62, 'rgba(28,10,16,0.9)', 'rgba(255,102,114,0.88)', '#ff8c96', `bold 42px ${MONO}`);

    const ax = aurelia ? aurelia.x + 120 : (ship.x + target.x) * 0.5 + 260;
    const ay = aurelia ? aurelia.y + 85 : (ship.y + target.y) * 0.5 + 240;
    ctx.strokeStyle = 'rgba(240,190,100,0.96)'; ctx.lineWidth = 12; ctx.setLineDash([32, 16]); ctx.lineDashOffset = -timeSec * 52;
    ctx.beginPath(); ctx.moveTo(ship.x, ship.y); ctx.quadraticCurveTo(ax, ay, target.x, target.y); ctx.stroke(); ctx.setLineDash([]);

    const sx = 0.25 * ship.x + 0.5 * ax + 0.25 * target.x + 40;
    const sy = 0.25 * ship.y + 0.5 * ay + 0.25 * target.y + 150;
    drawBadge(ctx, 'AURELIA SKIM SLINGSHOT: +22% ΔV', sx, sy, 880, 64, 'rgba(22,18,10,0.94)', 'rgba(240,190,100,0.95)', '#ffe59c', `bold 42px ${MONO}`, 5);

    const rr = target.radius + 58 + Math.sin(timeSec * 3) * 8;
    drawPoly(ctx, [[target.x, target.y - rr], [target.x + rr, target.y], [target.x, target.y + rr], [target.x - rr, target.y]], null, '#4de2f0', 9);
    ctx.restore();
  }

  drawCelestialBody(ctx, body, state, timeSec) {
    const { chartMode } = state;
    if (!body.revealed) {
      ctx.save();
      const pulse = 0.55 + 0.45 * Math.sin(timeSec * 2.6 + body.orbitAngle);
      const r = chartMode ? 54 : 30;
      radialGlow(ctx, body.x, body.y, 4, r * 2.2, [[0, `rgba(176,122,255,${0.32 * pulse})`], [0.6, `rgba(77,226,240,${0.15 * pulse})`], [1, 'rgba(0,0,0,0)']]);
      strokeCircle(ctx, body.x, body.y, r, `rgba(110,238,255,${0.65 + 0.3 * pulse})`, chartMode ? 6 : 2, chartMode ? [16, 12] : [5, 5]);
      ctx.textBaseline = 'middle';
      drawText(ctx, '?', body.x, body.y, '#9cf8ff', `bold ${chartMode ? 58 : 20}px ${MONO}`);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(body.x, body.y);
    const sunAngle = Math.atan2(-body.y, -body.x);

    if (body.fuelSource && body.skimRadius) strokeCircle(ctx, 0, 0, body.skimRadius, 'rgba(82,227,164,0.48)', chartMode ? 6 : 1.7, chartMode ? [18, 12] : [6, 6]);
    if (body.ringOuter) this.drawPlanetaryRings(ctx, body, true);

    if (body.kind === 'comet') {
      ctx.save(); ctx.rotate(Math.atan2(body.y, body.x));
      const len = body.radius * 8.2;
      const tg = linGrad(ctx, 0, 0, len, 0, [[0, 'rgba(165,246,255,0.78)'], [0.45, 'rgba(77,226,240,0.3)'], [1, 'rgba(77,226,240,0)']]);
      drawPoly(ctx, [[0, -body.radius * 0.9], [len, -body.radius * 2.4], [len * 0.92, 0], [len, body.radius * 2.4], [0, body.radius * 0.9]], tg);
      ctx.restore();
    }

    radialGlow(ctx, 0, 0, body.radius * 0.72, body.radius * 2.0, [[0, body.palette.halo], [1, 'rgba(0,0,0,0)']]);

    if (body.kind === 'derelict') this.drawDerelictBeacon(ctx, body, timeSec);
    else if (body.kind === 'jump_gate') this.drawJumpGate(ctx, body, timeSec);
    else this.drawTexturedPlanet(ctx, body, sunAngle);

    for (const rock of body.asteroids || []) {
      ctx.save();
      ctx.translate(Math.cos(rock.angle) * rock.dist, Math.sin(rock.angle) * rock.dist);
      ctx.rotate(rock.angle * 1.7);
      const s = rock.shade;
      drawPoly(ctx, rock.vertices.map((v) => [v.x, v.y]), `rgb(${Math.round(92 * s)},${Math.round(104 * s)},${Math.round(124 * s)})`, 'rgba(240,190,100,0.4)', 0.8);
      ctx.restore();
    }

    if (body.ringOuter) this.drawPlanetaryRings(ctx, body, false);

    if (body.surveyProgress > 0 && !body.surveyed) {
      const arcR = body.radius + 18;
      strokeCircle(ctx, 0, 0, arcR, 'rgba(77,226,240,0.25)', 4);
      ctx.strokeStyle = '#4de2f0'; ctx.lineWidth = 4.5;
      ctx.beginPath(); ctx.arc(0, 0, arcR, -Math.PI / 2, -Math.PI / 2 + body.surveyProgress * Math.PI * 2); ctx.stroke();
    } else if (body.surveyed) {
      strokeCircle(ctx, 0, 0, body.radius + (chartMode ? 24 : 11), body.anomaly ? 'rgba(240,190,100,0.7)' : 'rgba(82,227,164,0.58)', chartMode ? 7 : 1.8);
    }

    if (body.pingPulse > 0.02) strokeCircle(ctx, 0, 0, body.radius + 14 + (1 - body.pingPulse) * 34, `rgba(77,226,240,${body.pingPulse * 0.88})`, chartMode ? 8 : 2.5);
    ctx.restore();
  }

  drawPlanetaryRings(ctx, body, isBackHalf) {
    ctx.save();
    ctx.rotate(body.ringTilt || -0.34);
    ctx.scale(1, 0.34);
    const a0 = isBackHalf ? Math.PI : 0, a1 = isBackHalf ? Math.PI * 2 : Math.PI;
    const span = body.ringOuter - body.ringInner;
    for (const [col, lw, r] of [[body.palette.ringA, span * 0.56, (body.ringInner + body.ringOuter) * 0.53], ['rgba(255,244,214,0.58)', 2.4, body.ringInner + span * 0.44], [body.palette.ringB, span * 0.25, body.ringInner + span * 0.2]]) {
      ctx.strokeStyle = col; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.arc(0, 0, r, a0, a1); ctx.stroke();
    }
    ctx.restore();
  }

  drawTexturedPlanet(ctx, body, sunAngle) {
    const r = body.radius;
    const tex = getPlanetTexture(body, r > 50 ? 224 : 160);
    ctx.save();
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
    if (tex) { ctx.save(); ctx.rotate((body.ringTilt || -0.22) * 0.85); ctx.drawImage(tex, -r, -r, r * 2, r * 2); ctx.restore(); }
    else { ctx.fillStyle = body.palette.base; ctx.fillRect(-r, -r, r * 2, r * 2); }
    radialGlow(ctx, -Math.cos(sunAngle) * r * 0.58, -Math.sin(sunAngle) * r * 0.58, r * 0.08, r * 1.24, [[0, 'rgba(4,6,16,0.86)'], [0.62, 'rgba(4,6,16,0.42)'], [1, 'rgba(4,6,16,0)']]);
    ctx.restore();

    ctx.strokeStyle = body.palette.light; ctx.globalAlpha = 0.72; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(0, 0, r, sunAngle - 1.15, sunAngle + 1.15); ctx.stroke(); ctx.globalAlpha = 1;

    if (body.kind === 'relic_moon') {
      ctx.strokeStyle = '#7ef3ff'; ctx.lineWidth = 2.2;
      for (const sp of body.features.spires || []) {
        const x2 = Math.cos(sp.angle) * (r + r * sp.height), y2 = Math.sin(sp.angle) * (r + r * sp.height);
        ctx.beginPath(); ctx.moveTo(Math.cos(sp.angle) * (r - 2), Math.sin(sp.angle) * (r - 2)); ctx.lineTo(x2, y2); ctx.stroke();
        fillCircle(ctx, x2, y2, 2.6, '#f0be64');
      }
    }
    if (body.kind === 'asteroid_vault') strokeCircle(ctx, 0, 0, r + 9, 'rgba(240,190,100,0.86)', 2.5);
  }

  drawDerelictBeacon(ctx, body, timeSec) {
    ctx.save(); ctx.rotate(body.spin * 0.6);
    const r = body.radius;
    ctx.strokeStyle = '#b4c8e2'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-r * 1.48, 0); ctx.lineTo(r * 1.48, 0); ctx.moveTo(0, -r * 1.18); ctx.lineTo(0, r * 1.18); ctx.stroke();
    ctx.fillStyle = '#244b73'; ctx.strokeStyle = '#7ec8f2'; ctx.lineWidth = 1.4;
    ctx.fillRect(-r * 1.48, -7, r * 0.72, 14); ctx.strokeRect(-r * 1.48, -7, r * 0.72, 14);
    ctx.save(); ctx.rotate(0.26); ctx.fillRect(r * 0.72, -6, r * 0.68, 12); ctx.strokeRect(r * 0.72, -6, r * 0.68, 12); ctx.restore();
    fillCircle(ctx, 0, 0, r * 0.5, '#dce6f4');
    strokeCircle(ctx, 0, 0, r * 0.5, '#202b3d', 2);
    fillCircle(ctx, 0, -r * 1.18, 6, `rgba(255,178,66,${0.5 + 0.5 * Math.sin(timeSec * 5.2)})`);
    ctx.restore();
  }

  drawJumpGate(ctx, body, timeSec) {
    const r = body.radius;
    ctx.save();
    radialGlow(ctx, 0, 0, 5, r * 1.65, [[0, '#070312'], [0.32, '#3a1a7a'], [0.58, 'rgba(77,226,240,0.88)'], [0.76, 'rgba(240,190,100,0.42)'], [1, 'rgba(0,0,0,0)']]);
    strokeCircle(ctx, 0, 0, r * 0.52, '#a8f8ff', 3);

    ctx.save(); ctx.rotate(timeSec * 0.45); ctx.strokeStyle = '#4de2f0'; ctx.lineWidth = 5;
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; ctx.beginPath(); ctx.arc(0, 0, r * 0.96, a + 0.14, a + 1.25); ctx.stroke(); }
    ctx.restore();

    ctx.save(); ctx.rotate(-timeSec * 0.35); ctx.strokeStyle = '#f0be64'; ctx.lineWidth = 3.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.18, a, a + 0.48); ctx.stroke();
      fillCircle(ctx, Math.cos(a) * r * 1.18, Math.sin(a) * r * 1.18, 4.5, '#ffe59c');
    }
    ctx.restore(); ctx.restore();
  }

  drawShipWake(ctx, ship) {
    if (!ship.trail || ship.trail.length < 2) return;
    ctx.save();
    for (let i = 1; i < ship.trail.length; i++) {
      const p = ship.trail[i - 1], c = ship.trail[i], t = i / ship.trail.length;
      ctx.strokeStyle = c.thrusting ? `rgba(92,238,255,${t * 0.72})` : `rgba(240,198,130,${t * 0.32})`;
      ctx.lineWidth = (c.thrusting ? 4.4 : 1.9) * t;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(c.x, c.y); ctx.stroke();
    }
    ctx.restore();
  }

  drawPredictedTrajectory(ctx, state, timeSec) {
    const { ship, sector, chartMode } = state;
    const pts = state.predictedPath || predictTrajectory(ship, sector, chartMode ? 96 : 68, 0.085);
    if (pts.length < 2) return;

    ctx.save();
    ctx.strokeStyle = chartMode ? 'rgba(77,226,240,0.75)' : 'rgba(92,238,255,0.72)';
    ctx.lineWidth = chartMode ? 6 : 2.4;
    ctx.setLineDash(chartMode ? [18, 12] : [8, 7]);
    ctx.lineDashOffset = -timeSec * 24;
    ctx.beginPath(); ctx.moveTo(ship.x, ship.y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.stroke(); ctx.setLineDash([]);

    for (let i = 12; i < pts.length; i += 16) fillCircle(ctx, pts[i].x, pts[i].y, chartMode ? 12 : 3.6, `rgba(240,190,100,${0.85 * (1 - i / pts.length)})`);
    if (!chartMode && pts.length > 26 && Math.hypot(ship.vx, ship.vy) > 25) {
      const mid = pts[26];
      const label = state.burnCallout || `BURN -${Math.max(4, Math.min(28, Math.round(Math.hypot(ship.vx, ship.vy) * 0.11)))}% ΔV`;
      drawBadge(ctx, label, mid.x, mid.y - 13, 108, 18, 'rgba(14,16,28,0.86)', 'rgba(240,190,100,0.82)', '#ffe59c', `bold 10px ${MONO}`, 1.2);
    }
    ctx.restore();
  }

  drawTetherBeams(ctx, state, timeSec) {
    const { ship, scanner, sector } = state;
    const surveyBody = findBodyById(sector, scanner.activeSurveyBodyId);
    const skimBody = findBodyById(sector, ship.skimmingBodyId);
    if (surveyBody) this.drawBeam(ctx, ship, surveyBody, '#4de2f0', '#f0be64', timeSec, surveyBody.isJumpGate ? 'GATE LOCK • READY' : surveyBody.surveyed ? 'RELIC DECODED' : 'SURVEYING');
    if (skimBody && skimBody !== surveyBody) this.drawBeam(ctx, ship, skimBody, '#52e3a4', '#9bf8ff', timeSec, 'SKIMMING FUEL');
  }

  drawBeam(ctx, ship, target, primary, secondary, timeSec, modeLabel) {
    ctx.save();
    const nx0 = ship.x + Math.cos(ship.angle) * 24, ny0 = ship.y + Math.sin(ship.angle) * 24;
    const dx = target.x - nx0, dy = target.y - ny0, dist = Math.hypot(dx, dy) || 1;
    const sp = Math.min(target.radius * 0.72, 36);
    const cg = linGrad(ctx, nx0, ny0, target.x, target.y, [[0, 'rgba(77,226,240,0.48)'], [1, 'rgba(77,226,240,0.08)']]);
    drawPoly(ctx, [[nx0, ny0], [target.x - (dy / dist) * sp, target.y + (dx / dist) * sp], [target.x + (dy / dist) * sp, target.y - (dx / dist) * sp]], cg);

    ctx.strokeStyle = primary; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(nx0, ny0); ctx.lineTo(target.x, target.y); ctx.stroke();
    for (let i = 0; i < 4; i++) { const f = (timeSec * 0.9 + i * 0.25) % 1; fillCircle(ctx, nx0 + dx * f, ny0 + dy * f, 4, secondary); }
    drawText(ctx, modeLabel, nx0 + dx * 0.48, ny0 + dy * 0.48 - 16, '#e8fcff', `bold 12px ${MONO}`);
    ctx.restore();
  }

  drawScannerWaves(ctx, scanner, chartMode) {
    ctx.save();
    for (const p of scanner.pulses) {
      strokeCircle(ctx, p.x, p.y, p.radius, `rgba(77,226,240,${p.alpha * 0.95})`, chartMode ? 9 : 3.6);
      if (p.radius > 16) strokeCircle(ctx, p.x, p.y, p.radius - 12, `rgba(240,190,100,${p.alpha * 0.65})`, chartMode ? 5 : 1.8, [12, 10]);
      radialGlow(ctx, p.x, p.y, Math.max(0, p.radius - 72), p.radius, [[0, 'rgba(77,226,240,0)'], [1, `rgba(77,226,240,${p.alpha * 0.18})`]]);
    }
    for (const e of scanner.echoes) {
      strokeCircle(ctx, e.x, e.y, e.radius, e.isAnomaly ? `rgba(240,190,100,${e.alpha * 0.95})` : `rgba(82,227,164,${e.alpha * 0.88})`, chartMode ? 8 : 2.8);
      strokeCircle(ctx, e.x, e.y, Math.max(8, e.radius * 0.68), `rgba(77,226,240,${e.alpha * 0.65})`, chartMode ? 4 : 1.4);
    }
    ctx.restore();
  }

  drawSurveyCutter(ctx, ship, timeSec, chartMode) {
    ctx.save();
    ctx.translate(ship.x, ship.y); ctx.rotate(ship.angle);
    const sc = chartMode ? 4.2 : 1.54;
    ctx.scale(sc, sc);

    if (ship.thrusting > 0.05) {
      const pLen = (28 + ship.thrusting * 34) * (0.88 + 0.22 * Math.sin(timeSec * 42));
      for (const ny of [-6.8, 6.8]) {
        const g = linGrad(ctx, -12, ny, -12 - pLen, ny, [[0, '#fff'], [0.22, '#62f4ff'], [0.58, 'rgba(255,168,64,0.82)'], [1, 'rgba(255,102,34,0)']]);
        drawPoly(ctx, [[-12, ny - 3.8], [-12 - pLen, ny], [-12, ny + 3.8]], g);
        drawPoly(ctx, [[-12, ny - 1.6], [-12 - pLen * 0.42, ny], [-12, ny + 1.6]], 'rgba(255,255,255,0.92)');
        for (let s = 1; s <= 3; s++) {
          const f = (timeSec * 3.8 + s * 0.33 + (ny > 0 ? 0.17 : 0)) % 1;
          fillCircle(ctx, -15 - f * (pLen + 16), ny + Math.sin(s * 5 + timeSec * 12) * 2.4 * f, 1.6 * (1 - f * 0.5), `rgba(170,248,255,${(1 - f) * 0.9})`);
        }
      }
    }

    if (ship.braking > 0.05) {
      const b = 15 + ship.braking * 11;
      for (const ny of [-8.2, 8.2]) drawPoly(ctx, [[16, ny - 1.6], [16 + b, ny], [16, ny + 1.6]], 'rgba(165,245,255,0.88)');
    }
    if (Math.abs(ship.turnDir) > 0.12) {
      const s = ship.turnDir > 0 ? -1 : 1;
      drawPoly(ctx, [[12, s * 9], [12, s * 23], [7, s * 11]], 'rgba(218,250,255,0.84)');
    }

    for (const s of [-1, 1]) {
      drawPoly(ctx, [[-5, s * 9], [-17, s * 16.5], [-14, s * 7.5]], '#243146', '#e0b35e', 1.3);
      drawPoly(ctx, [[-11, s * 8.8], [18, s * 7.4], [23.5, s * 4.5], [8, s * 4.1], [-13, s * 5.2]], s < 0 ? '#f0e8d8' : '#cfc5b4', '#182032', 1.2);
    }

    drawPoly(ctx, [[14, 0], [5.5, -6.2], [-11.5, -6.8], [-14.5, 0], [-11.5, 6.8], [5.5, 6.2]], '#f8f2e4', '#e0b35e', 1.5);
    drawPoly(ctx, [[14, 0], [-14.5, 0], [-11.5, 6.8], [5.5, 6.2]], 'rgba(26,36,56,0.28)');
    drawPoly(ctx, [[11, 0], [3.8, -3.5], [1.2, 0], [3.8, 3.5]], '#ffbe55', '#141e30', 0.9);
    fillCircle(ctx, 21.5, -5.6, 1.9, '#4de2f0');
    fillCircle(ctx, 21.5, 5.6, 1.9, '#4de2f0');
    if (chartMode) strokeCircle(ctx, 0, 0, 27, '#4de2f0', 1.6);
    ctx.restore();
  }

  drawBodyLabels(ctx, state, timeSec) {
    const { sector, chartMode, ship } = state;
    ctx.save(); ctx.textAlign = 'center';
    if (chartMode) drawText(ctx, 'SOLIS CINDER', 0, sector.star.radius + 76, '#ffe5a8', `bold 54px ${SANS}`);

    for (const b of sector.bodies) {
      if (!chartMode && !b.revealed && Math.hypot(ship.x - b.x, ship.y - b.y) > 980) continue;
      const ly = b.y + b.radius + (chartMode ? 68 : b.ringOuter ? 44 : 24);
      if (!b.revealed) {
        drawText(ctx, '? ANOMALY SIGNAL', b.x, ly, '#8ef5ff', `bold ${chartMode ? 46 : 12}px ${MONO}`);
        continue;
      }
      drawText(ctx, `${b.name.toUpperCase()}${b.surveyed ? ' ✓' : ''}`, b.x, ly, b.anomaly ? '#f0be64' : b.fuelSource ? '#69f0b8' : '#f7f1e3', `bold ${chartMode ? 52 : 13}px ${SANS}`);

      const sub = b.surveyed
        ? (b.landable ? 'CHARTED • [L] LAND ROVER' : b.fuelSource ? 'CHARTED • FUEL SKIM' : 'CHARTED')
        : (b.fuelSource ? 'UNCHARTED • SKIM FUEL' : b.landable ? 'LANDABLE • SURVEY / [L]' : b.anomaly ? 'ANOMALY • DECODE' : b.subtitle.toUpperCase());
      drawText(ctx, sub, b.x, ly + (chartMode ? 42 : 14), 'rgba(202,218,240,0.88)', `${chartMode ? 'bold 34' : '10'}px ${MONO}`);

      if (b.surveyProgress > 0 && !b.surveyed && !chartMode) {
        drawText(ctx, `SURVEYING ${Math.round(b.surveyProgress * 100)}%`, b.x, b.y - b.radius - 24, '#4de2f0', `bold 11px ${MONO}`);
      }
    }

    if (ship.waypointBodyId && !chartMode) {
      const wp = findBodyById(sector, ship.waypointBodyId);
      if (wp) strokeCircle(ctx, wp.x, wp.y, wp.radius + 26 + Math.sin(timeSec * 4) * 3, 'rgba(240,190,100,0.78)', 2);
    }
    ctx.restore();
  }

  drawEdgeBearings(ctx, state) {
    const { sector, ship } = state;
    ctx.save();
    for (const b of sector.bodies) {
      if ((b.surveyed && !b.fuelSource && !b.landable) || (!b.revealed && !b.pinged)) continue;
      const scr = this.worldToScreen(b.x, b.y);
      if (scr.x > 56 && scr.x < this.width - 56 && scr.y > 98 && scr.y < this.height - 98) continue;

      const angle = Math.atan2(scr.y - this.height * 0.5, scr.x - this.width * 0.5);
      const ex = this.width * 0.5 + Math.cos(angle) * (this.width * 0.5 - 48);
      const ey = this.height * 0.5 + Math.sin(angle) * (this.height * 0.5 - 108);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(angle);
      drawPoly(ctx, [[9, 0], [-5, -5], [-2, 0], [-5, 5]], b.anomaly ? '#f0be64' : b.fuelSource ? '#52e3a4' : '#4de2f0');
      ctx.restore();
      drawText(ctx, `${b.revealed ? b.name.split(' ')[0] : '?'} ${Math.round(Math.hypot(b.x - ship.x, b.y - ship.y))}m`, ex, ey + 15, 'rgba(232,240,255,0.88)', `bold 10px ${MONO}`);
    }
    ctx.restore();
  }
}
