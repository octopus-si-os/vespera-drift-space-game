// Procedural Canvas 2D renderer for Vespera Drift: deep-space cartography, planets, cutter ship, VFX, and Tactical Chart

import { computeFuelRangeRadius, predictTrajectory } from './shipPhysics.js';
import { findBodyById } from './sectorGenerator.js';

export class SpaceRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 1280;
    this.height = 720;
    this.dpr = 1;
    this.camera = { x: 0, y: 0, zoom: 1.0, targetZoom: 1.0 };
    this.nebulaCache = null;
    this.nebulaSeed = null;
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

  snapCamera(x, y, zoom) {
    this.camera.x = x;
    this.camera.y = y;
    this.camera.zoom = zoom;
    this.camera.targetZoom = zoom;
  }

  worldToScreen(wx, wy) {
    return {
      x: (wx - this.camera.x) * this.camera.zoom + this.width * 0.5,
      y: (wy - this.camera.y) * this.camera.zoom + this.height * 0.5,
    };
  }

  screenToWorld(sx, sy) {
    return {
      x: (sx - this.width * 0.5) / this.camera.zoom + this.camera.x,
      y: (sy - this.height * 0.5) / this.camera.zoom + this.camera.y,
    };
  }

  updateCamera(state, dt) {
    if (state.cameraLock) {
      this.camera.x = state.cameraLock.x;
      this.camera.y = state.cameraLock.y;
      this.camera.zoom = state.cameraLock.zoom;
      return;
    }
    const lerp = Math.min(1, dt * 6.5);
    if (state.chartMode) {
      const fitScale = Math.min((this.width * 0.62) / (state.sector.radius * 2), (this.height * 0.66) / (state.sector.radius * 2));
      const targetZoom = Math.max(0.11, Math.min(0.24, fitScale));
      // Offset chart slightly left-up so bottom-right discovery log never crowds outer orbits
      const targetX = 140;
      const targetY = 30;
      this.camera.x += (targetX - this.camera.x) * lerp;
      this.camera.y += (targetY - this.camera.y) * lerp;
      this.camera.zoom += (targetZoom - this.camera.zoom) * lerp;
    } else {
      const leadX = state.ship.x + state.ship.vx * 0.36;
      const leadY = state.ship.y + state.ship.vy * 0.36;
      const targetZoom = state.userZoom ?? 0.96;
      this.camera.x += (leadX - this.camera.x) * lerp;
      this.camera.y += (leadY - this.camera.y) * lerp;
      this.camera.zoom += (targetZoom - this.camera.zoom) * lerp;
    }
  }

  render(state, timeSec) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    this.drawDeepSpaceBackdrop(ctx, state.sector, timeSec);

    // Enter world transform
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
      this.drawPlottedSlingshotRoute(ctx, state, timeSec);
    }

    // Draw all celestial bodies
    for (const body of state.sector.bodies) {
      this.drawCelestialBody(ctx, body, state, timeSec);
    }

    // Draw predicted trajectory & wake trail
    this.drawShipWake(ctx, state.ship);
    this.drawPredictedTrajectory(ctx, state, timeSec);

    // Draw active survey tether or fuel skim beam
    this.drawTetherBeams(ctx, state, timeSec);

    // Draw spectral pulse rings and returning echoes
    this.drawScannerWaves(ctx, state.scanner, state.chartMode);

    // Draw bespoke twin-boom survey cutter ship
    this.drawSurveyCutter(ctx, state.ship, timeSec, state.chartMode);

    // Draw crisp world labels & target reticles on top
    this.drawBodyLabels(ctx, state, timeSec);

    ctx.restore();

    // Subtle off-screen directional bearing pointers during live cockpit flight
    if (!state.chartMode && !state.log.expeditionEnded) {
      this.drawEdgeBearings(ctx, state);
    }

    // Subtle thermal warning vignette when inside star corona
    if (state.ship.hazardLevel > 0.05) {
      const vig = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.5,
        this.height * 0.25,
        this.width * 0.5,
        this.height * 0.5,
        this.width * 0.62
      );
      vig.addColorStop(0, 'rgba(255, 80, 40, 0)');
      vig.addColorStop(1, `rgba(255, 72, 42, ${Math.min(0.45, state.ship.hazardLevel * 0.42)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    ctx.restore();
  }

  drawDeepSpaceBackdrop(ctx, sector, timeSec) {
    const bg = ctx.createRadialGradient(
      this.width * 0.46,
      this.height * 0.44,
      40,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.85
    );
    bg.addColorStop(0, '#0d1733');
    bg.addColorStop(0.55, '#070c1e');
    bg.addColorStop(1, '#040610');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Layered parallax starfield
    const wrapW = this.width + 180;
    const wrapH = this.height + 180;
    for (const star of sector.stars) {
      let sx = (star.x - this.camera.x * star.depth) % wrapW;
      let sy = (star.y - this.camera.y * star.depth) % wrapH;
      if (sx < -90) sx += wrapW;
      if (sx > this.width + 90) sx -= wrapW;
      if (sy < -90) sy += wrapH;
      if (sy > this.height + 90) sy -= wrapH;

      const twinkle = 0.72 + 0.28 * Math.sin(timeSec * star.twinkleSpeed + star.twinklePhase);
      ctx.globalAlpha = star.alpha * twinkle;
      ctx.fillStyle = star.tint;
      ctx.beginPath();
      ctx.arc(sx, sy, star.size, 0, Math.PI * 2);
      ctx.fill();

      if (star.flare) {
        ctx.strokeStyle = star.tint;
        ctx.lineWidth = 0.85;
        const arm = star.size * 3.8;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy);
        ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm);
        ctx.lineTo(sx, sy + arm);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawCartographyGrid(ctx, sector, chartMode) {
    ctx.save();
    // Astrolabe radial spokes and concentric sector rings
    ctx.strokeStyle = chartMode ? 'rgba(92, 168, 224, 0.16)' : 'rgba(92, 168, 224, 0.065)';
    ctx.lineWidth = chartMode ? 5 : 1.2;

    const ringSteps = [450, 900, 1350, 1850];
    for (const r of ringSteps) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 12 radial azimuth ticks
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.moveTo(Math.cos(a) * 260, Math.sin(a) * 260);
      ctx.lineTo(Math.cos(a) * (sector.radius + 90), Math.sin(a) * (sector.radius + 90));
    }
    ctx.stroke();

    // Outer perimeter astrolabe ticks
    if (chartMode) {
      ctx.strokeStyle = 'rgba(240, 190, 100, 0.34)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, sector.radius + 45, 0, Math.PI * 2);
      ctx.stroke();

      // Degree bezel ticks & cardinal bearings on the astrolabe perimeter
      ctx.strokeStyle = 'rgba(240, 190, 100, 0.5)';
      ctx.lineWidth = 5;
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const inner = sector.radius + (i % 3 === 0 ? 18 : 32);
        const outer = sector.radius + 54;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        ctx.stroke();
      }

      const cardinals = [
        { a: -Math.PI / 2, label: '000° RIM-N' },
        { a: 0, label: '090° CORE-E' },
        { a: Math.PI / 2, label: '180° DRIFT-S' },
        { a: Math.PI, label: '270° VOID-W' },
      ];
      ctx.fillStyle = 'rgba(240, 190, 100, 0.78)';
      ctx.font = 'bold 42px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const c of cardinals) {
        ctx.fillText(c.label, Math.cos(c.a) * (sector.radius + 112), Math.sin(c.a) * (sector.radius + 112));
      }
    }
    ctx.restore();
  }

  drawNebulaLobes(ctx, sector) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const n of sector.nebulae) {
      const grad = ctx.createRadialGradient(n.x, n.y, n.radius * 0.08, n.x, n.y, n.radius);
      grad.addColorStop(0, n.core);
      grad.addColorStop(0.45, n.color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawOrbitsAndGravityContours(ctx, state) {
    const { sector, chartMode } = state;
    ctx.save();
    for (const body of sector.bodies) {
      const isHidden = !body.revealed && !body.pinged;
      if (isHidden && !chartMode) continue;

      // Orbital path around central star
      ctx.strokeStyle = body.anomaly
        ? chartMode
          ? 'rgba(240, 190, 100, 0.28)'
          : 'rgba(240, 190, 100, 0.11)'
        : chartMode
          ? 'rgba(130, 198, 240, 0.24)'
          : 'rgba(130, 198, 240, 0.09)';
      ctx.lineWidth = chartMode ? 5 : 1.1;
      ctx.setLineDash(body.anomaly ? [16, 12] : []);
      ctx.beginPath();
      ctx.arc(0, 0, body.orbitRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Gravity well concentric contour rings
      if (body.revealed && body.gravityRadius > 120) {
        const contourCount = chartMode ? 3 : 2;
        for (let c = 1; c <= contourCount; c++) {
          const r = body.radius + ((body.gravityRadius - body.radius) * c) / contourCount;
          ctx.strokeStyle = body.fuelSource
            ? `rgba(82, 227, 164, ${chartMode ? 0.24 : 0.09})`
            : `rgba(77, 226, 240, ${chartMode ? 0.2 : 0.07})`;
          ctx.lineWidth = chartMode ? 4 : 1;
          ctx.setLineDash([8, 8]);
          ctx.beginPath();
          ctx.arc(body.x, body.y, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
    }

    // Star gravity & thermal hazard ring
    ctx.strokeStyle = chartMode ? 'rgba(255, 118, 56, 0.45)' : 'rgba(255, 118, 56, 0.22)';
    ctx.lineWidth = chartMode ? 6 : 1.5;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.arc(0, 0, sector.star.hazardRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  drawCentralStar(ctx, star, timeSec) {
    ctx.save();
    // Wide blazing corona
    const outerCorona = ctx.createRadialGradient(0, 0, star.radius * 0.5, 0, 0, star.radius * 3.2);
    outerCorona.addColorStop(0, 'rgba(255, 232, 170, 0.72)');
    outerCorona.addColorStop(0.28, 'rgba(255, 142, 46, 0.36)');
    outerCorona.addColorStop(0.62, 'rgba(184, 52, 22, 0.14)');
    outerCorona.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = outerCorona;
    ctx.beginPath();
    ctx.arc(0, 0, star.radius * 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Subtle radial solar flare rays
    ctx.save();
    ctx.rotate(timeSec * 0.03);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const len = star.radius * (i % 2 === 0 ? 2.55 : 1.95);
      const rayGrad = ctx.createLinearGradient(0, 0, Math.cos(a) * len, Math.sin(a) * len);
      rayGrad.addColorStop(0, 'rgba(255, 228, 165, 0.35)');
      rayGrad.addColorStop(1, 'rgba(255, 130, 42, 0)');
      ctx.strokeStyle = rayGrad;
      ctx.lineWidth = i % 2 === 0 ? 12 : 6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.stroke();
    }
    ctx.restore();

    // Animated solar prominence arcs
    ctx.strokeStyle = 'rgba(255, 178, 88, 0.45)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + timeSec * 0.08;
      const lift = star.radius + 12 + Math.sin(timeSec * 1.4 + i * 2) * 8;
      ctx.beginPath();
      ctx.arc(0, 0, lift, a, a + 0.42);
      ctx.stroke();
    }

    // Photosphere disc
    const disc = ctx.createRadialGradient(-star.radius * 0.22, -star.radius * 0.22, star.radius * 0.1, 0, 0, star.radius);
    disc.addColorStop(0, star.palette.core);
    disc.addColorStop(0.55, star.palette.mid);
    disc.addColorStop(1, star.palette.edge);
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(0, 0, star.radius, 0, Math.PI * 2);
    ctx.fill();

    // Subtle photosphere granulation highlights
    ctx.fillStyle = 'rgba(255, 248, 220, 0.24)';
    for (let i = 0; i < 7; i++) {
      const a = i * 1.1 + timeSec * 0.05;
      const d = star.radius * (0.28 + (i % 3) * 0.19);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d, Math.sin(a) * d, star.radius * (0.1 + (i % 2) * 0.05), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawFuelEnvelope(ctx, ship, upgrades) {
    const rangeR = computeFuelRangeRadius(ship, upgrades);
    ctx.save();
    ctx.strokeStyle = 'rgba(77, 226, 240, 0.58)';
    ctx.fillStyle = 'rgba(77, 226, 240, 0.045)';
    ctx.lineWidth = 7;
    ctx.setLineDash([28, 18]);
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, rangeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    // Range ring label along top edge
    ctx.fillStyle = '#7bf0ff';
    ctx.font = 'bold 48px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`FUEL ΔV RANGE (${Math.round(ship.fuel)}%)`, ship.x, ship.y - rangeR - 24);
    ctx.restore();
  }

  drawPlottedSlingshotRoute(ctx, state, timeSec) {
    const { ship, sector } = state;
    const target = findBodyById(sector, ship.waypointBodyId) || findBodyById(sector, 'rift-gate');
    if (!target) return;

    // Pick an intermediate gravity-assist anchor (e.g. Aurelia-V or Vesper-III) for a dramatic curved slingshot arc
    const midX = (ship.x + target.x) * 0.5;
    const midY = (ship.y + target.y) * 0.5;
    const perpX = -(target.y - ship.y) * 0.24;
    const perpY = (target.x - ship.x) * 0.24;
    const ctrlX = midX + perpX;
    const ctrlY = midY + perpY;

    ctx.save();
    ctx.strokeStyle = 'rgba(240, 190, 100, 0.88)';
    ctx.lineWidth = 9;
    ctx.setLineDash([26, 16]);
    ctx.lineDashOffset = -timeSec * 45;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    ctx.quadraticCurveTo(ctrlX, ctrlY, target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Slingshot burn chevron marker midway along curve
    const t = 0.5;
    const bx = (1 - t) * (1 - t) * ship.x + 2 * (1 - t) * t * ctrlX + t * t * target.x;
    const by = (1 - t) * (1 - t) * ship.y + 2 * (1 - t) * t * ctrlY + t * t * target.y;
    ctx.fillStyle = '#f0be64';
    ctx.beginPath();
    ctx.arc(bx, by, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#070c1a';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = '#ffe5a8';
    ctx.font = 'bold 46px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SLINGSHOT BURN', bx, by - 36);

    // Target diamond reticle
    ctx.strokeStyle = '#4de2f0';
    ctx.lineWidth = 8;
    const rr = target.radius + 52 + Math.sin(timeSec * 3) * 8;
    ctx.beginPath();
    ctx.moveTo(target.x, target.y - rr);
    ctx.lineTo(target.x + rr, target.y);
    ctx.lineTo(target.x, target.y + rr);
    ctx.lineTo(target.x - rr, target.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  drawCelestialBody(ctx, body, state, timeSec) {
    const { chartMode } = state;

    // Hidden uncharted sites render as mysterious veiled sensor fog / "?" blip
    if (!body.revealed) {
      ctx.save();
      const pulse = 0.55 + 0.45 * Math.sin(timeSec * 2.6 + body.orbitAngle);
      const r = chartMode ? 52 : 28;
      const glow = ctx.createRadialGradient(body.x, body.y, 4, body.x, body.y, r * 2.1);
      glow.addColorStop(0, `rgba(164, 114, 255, ${0.28 * pulse})`);
      glow.addColorStop(0.6, `rgba(77, 226, 240, ${0.14 * pulse})`);
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(body.x, body.y, r * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(77, 226, 240, ${0.55 + 0.3 * pulse})`;
      ctx.lineWidth = chartMode ? 6 : 1.8;
      ctx.setLineDash(chartMode ? [16, 12] : [5, 5]);
      ctx.beginPath();
      ctx.arc(body.x, body.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#8ef5ff';
      ctx.font = chartMode ? 'bold 58px ui-monospace, Menlo, monospace' : 'bold 18px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', body.x, body.y);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(body.x, body.y);
    const sunAngle = Math.atan2(-body.y, -body.x);

    // Atmospheric fuel-skim envelope ring
    if (body.fuelSource && body.skimRadius) {
      ctx.strokeStyle = 'rgba(82, 227, 164, 0.42)';
      ctx.lineWidth = chartMode ? 6 : 1.6;
      ctx.setLineDash(chartMode ? [18, 12] : [6, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, body.skimRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Back half of planetary rings (for ringed gas giants)
    if (body.ringOuter) {
      this.drawPlanetaryRings(ctx, body, true);
    }

    // Comet sweeping ion tail always radially away from Solis Cinder
    if (body.kind === 'comet') {
      const awayAngle = Math.atan2(body.y, body.x);
      ctx.save();
      ctx.rotate(awayAngle);
      const tailLen = body.radius * 7.8;
      const tailGrad = ctx.createLinearGradient(0, 0, tailLen, 0);
      tailGrad.addColorStop(0, 'rgba(155, 244, 255, 0.72)');
      tailGrad.addColorStop(0.45, 'rgba(77, 226, 240, 0.28)');
      tailGrad.addColorStop(1, 'rgba(77, 226, 240, 0)');
      ctx.fillStyle = tailGrad;
      ctx.beginPath();
      ctx.moveTo(0, -body.radius * 0.9);
      ctx.lineTo(tailLen, -body.radius * 2.4);
      ctx.lineTo(tailLen * 0.92, 0);
      ctx.lineTo(tailLen, body.radius * 2.4);
      ctx.lineTo(0, body.radius * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Outer atmospheric / anomaly halo
    const halo = ctx.createRadialGradient(0, 0, body.radius * 0.7, 0, 0, body.radius * 1.95);
    halo.addColorStop(0, body.palette.halo);
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, body.radius * 1.95, 0, Math.PI * 2);
    ctx.fill();

    if (body.kind === 'derelict') {
      this.drawDerelictBeacon(ctx, body, timeSec);
    } else if (body.kind === 'jump_gate') {
      this.drawJumpGate(ctx, body, timeSec);
    } else {
      this.drawShadedPlanet(ctx, body, sunAngle, timeSec);
    }

    // Asteroid sanctuary orbiting boulders
    if (body.asteroids && body.asteroids.length > 0) {
      for (const rock of body.asteroids) {
        const rx = Math.cos(rock.angle) * rock.dist;
        const ry = Math.sin(rock.angle) * rock.dist;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(rock.angle * 1.7);
        ctx.fillStyle = `rgb(${Math.round(92 * rock.shade)}, ${Math.round(104 * rock.shade)}, ${Math.round(124 * rock.shade)})`;
        ctx.strokeStyle = 'rgba(240, 190, 100, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        rock.vertices.forEach((v, idx) => {
          if (idx === 0) ctx.moveTo(v.x, v.y);
          else ctx.lineTo(v.x, v.y);
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Front half of planetary rings (drawn OVER the planet!)
    if (body.ringOuter) {
      this.drawPlanetaryRings(ctx, body, false);
    }

    // Orbital survey progress arc / surveyed badge ring
    if (body.surveyProgress > 0 && !body.surveyed) {
      const arcR = body.radius + 18;
      ctx.strokeStyle = 'rgba(77, 226, 240, 0.25)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, arcR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#4de2f0';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, arcR, -Math.PI / 2, -Math.PI / 2 + body.surveyProgress * Math.PI * 2);
      ctx.stroke();
    } else if (body.surveyed) {
      ctx.strokeStyle = body.anomaly ? 'rgba(240, 190, 100, 0.65)' : 'rgba(82, 227, 164, 0.52)';
      ctx.lineWidth = chartMode ? 7 : 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, body.radius + (chartMode ? 24 : 11), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Active ping flash highlight
    if (body.pingPulse > 0.02) {
      ctx.strokeStyle = `rgba(77, 226, 240, ${body.pingPulse * 0.85})`;
      ctx.lineWidth = chartMode ? 8 : 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, body.radius + 14 + (1 - body.pingPulse) * 34, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawPlanetaryRings(ctx, body, isBackHalf) {
    ctx.save();
    ctx.rotate(body.ringTilt || -0.34);
    ctx.scale(1, 0.34);
    const startA = isBackHalf ? Math.PI : 0;
    const endA = isBackHalf ? Math.PI * 2 : Math.PI;

    // Outer translucent amber band
    ctx.strokeStyle = body.palette.ringA;
    ctx.lineWidth = (body.ringOuter - body.ringInner) * 0.56;
    ctx.beginPath();
    ctx.arc(0, 0, (body.ringInner + body.ringOuter) * 0.53, startA, endA);
    ctx.stroke();

    // Crisp Cassini-like division hairline highlight
    ctx.strokeStyle = 'rgba(255, 244, 214, 0.52)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, body.ringInner + (body.ringOuter - body.ringInner) * 0.44, startA, endA);
    ctx.stroke();

    // Inner luminous cyan-ice ringlet
    ctx.strokeStyle = body.palette.ringB;
    ctx.lineWidth = (body.ringOuter - body.ringInner) * 0.24;
    ctx.beginPath();
    ctx.arc(0, 0, body.ringInner + (body.ringOuter - body.ringInner) * 0.2, startA, endA);
    ctx.stroke();

    ctx.restore();
  }

  drawShadedPlanet(ctx, body, sunAngle, timeSec) {
    const r = body.radius;

    // Clip to planet sphere for bands, craters, and crescent terminator
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();

    // Lit gradient oriented toward Solis Cinder
    const lx = Math.cos(sunAngle) * r * 0.45;
    const ly = Math.sin(sunAngle) * r * 0.45;
    const sphereGrad = ctx.createRadialGradient(lx, ly, r * 0.12, 0, 0, r * 1.15);
    sphereGrad.addColorStop(0, body.palette.light);
    sphereGrad.addColorStop(0.56, body.palette.base);
    sphereGrad.addColorStop(1, body.palette.dark);
    ctx.fillStyle = sphereGrad;
    ctx.fillRect(-r, -r, r * 2, r * 2);

    // Procedural atmospheric cloud bands
    if (body.features.bands.length > 0) {
      ctx.save();
      ctx.rotate((body.ringTilt || -0.25) * 0.85);
      for (const band of body.features.bands) {
        ctx.fillStyle = band.offset > 0 ? body.palette.accent : body.palette.light;
        ctx.globalAlpha = band.alpha;
        ctx.beginPath();
        const by = band.offset * r;
        const bh = band.thickness * r;
        ctx.moveTo(-r * 1.2, by - bh * 0.5);
        ctx.quadraticCurveTo(0, by + Math.sin(timeSec * 0.4 + band.offset * 5) * r * band.wave, r * 1.2, by - bh * 0.5);
        ctx.lineTo(r * 1.2, by + bh * 0.5);
        ctx.quadraticCurveTo(0, by + bh + Math.sin(timeSec * 0.4 + band.offset * 5) * r * band.wave, -r * 1.2, by + bh * 0.5);
        ctx.closePath();
        ctx.fill();
      }
      // Anticyclonic storm oval on gas giants + crisp equatorial ring shadow
      if (body.kind === 'gas_giant') {
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = '#ffe5b0';
        ctx.beginPath();
        ctx.ellipse(-r * 0.16, r * 0.22, r * 0.22, r * 0.11, 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ff9d42';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.globalAlpha = 0.28;
        ctx.fillStyle = '#070a18';
        ctx.fillRect(-r * 1.2, -r * 0.08, r * 2.4, r * 0.14);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // Procedural craters / volcanic magma fissures
    if (body.features.craters.length > 0) {
      for (const c of body.features.craters) {
        const cx = c.x * r;
        const cy = c.y * r;
        const cr = c.r * r;
        ctx.fillStyle = body.kind === 'volcanic' ? 'rgba(255, 146, 54, 0.35)' : 'rgba(8, 12, 24, 0.32)';
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = body.kind === 'volcanic' ? 'rgba(255, 200, 96, 0.55)' : 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // Crystalline relic moon glowing harmonic lattice arcs
    if (body.kind === 'relic_moon') {
      // Faceted crystalline ice planes
      ctx.strokeStyle = 'rgba(182, 232, 255, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.65, -r * 0.2);
      ctx.lineTo(0, -r * 0.58);
      ctx.lineTo(r * 0.55, -r * 0.1);
      ctx.lineTo(r * 0.15, r * 0.54);
      ctx.lineTo(-r * 0.45, r * 0.35);
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(77, 226, 240, 0.72)';
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.35 + i * 0.22), timeSec * 0.3 + i, timeSec * 0.3 + i + 1.45);
        ctx.stroke();
      }
      ctx.fillStyle = '#9cf8ff';
      for (const spire of body.features.spires) {
        const sx = Math.cos(spire.angle) * r * 0.62;
        const sy = Math.sin(spire.angle) * r * 0.62;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Crisp night-side crescent shadow opposite sunAngle
    const shadowX = -Math.cos(sunAngle) * r * 0.55;
    const shadowY = -Math.sin(sunAngle) * r * 0.55;
    const shadowGrad = ctx.createRadialGradient(shadowX, shadowY, r * 0.1, shadowX, shadowY, r * 1.18);
    shadowGrad.addColorStop(0, 'rgba(4, 7, 18, 0.84)');
    shadowGrad.addColorStop(0.65, 'rgba(4, 7, 18, 0.42)');
    shadowGrad.addColorStop(1, 'rgba(4, 7, 18, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.fillRect(-r, -r, r * 2, r * 2);

    ctx.restore();

    // Sunlit atmospheric limb crescent highlight
    ctx.strokeStyle = body.palette.light;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, sunAngle - 1.15, sunAngle + 1.15);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // External monolith spires sticking off Vesper-III
    if (body.kind === 'relic_moon') {
      ctx.strokeStyle = '#7ef3ff';
      ctx.fillStyle = '#f0be64';
      ctx.lineWidth = 2;
      for (const spire of body.features.spires) {
        const x1 = Math.cos(spire.angle) * (r - 2);
        const y1 = Math.sin(spire.angle) * (r - 2);
        const x2 = Math.cos(spire.angle) * (r + r * spire.height);
        const y2 = Math.sin(spire.angle) * (r + r * spire.height);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x2, y2, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Golden archival ring inside Asteroid Vault
    if (body.kind === 'asteroid_vault') {
      ctx.strokeStyle = 'rgba(240, 190, 100, 0.82)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawDerelictBeacon(ctx, body, timeSec) {
    ctx.save();
    ctx.rotate(body.spin * 0.6);
    const r = body.radius;

    // Solar truss wings
    ctx.strokeStyle = '#b4c8e2';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-r * 1.45, 0);
    ctx.lineTo(r * 1.45, 0);
    ctx.moveTo(0, -r * 1.15);
    ctx.lineTo(0, r * 1.15);
    ctx.stroke();

    // Solar panels (one angled/broken for derelict silhouette)
    ctx.fillStyle = '#244b73';
    ctx.strokeStyle = '#7ec8f2';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-r * 1.45, -7, r * 0.72, 14);
    ctx.strokeRect(-r * 1.45, -7, r * 0.72, 14);

    ctx.save();
    ctx.rotate(0.26);
    ctx.fillRect(r * 0.72, -6, r * 0.68, 12);
    ctx.strokeRect(r * 0.72, -6, r * 0.68, 12);
    ctx.restore();

    // Central octagonal relay core
    ctx.fillStyle = '#dce6f4';
    ctx.strokeStyle = '#202b3d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Blinking amber beacon strobe
    const strobe = 0.45 + 0.55 * Math.sin(timeSec * 5.2);
    ctx.fillStyle = `rgba(255, 178, 66, ${strobe})`;
    ctx.beginPath();
    ctx.arc(0, -r * 1.15, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawJumpGate(ctx, body, timeSec) {
    const r = body.radius;
    ctx.save();
    // Singularity lensing core
    const core = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 1.4);
    core.addColorStop(0, '#070312');
    core.addColorStop(0.42, '#2d1466');
    core.addColorStop(0.7, 'rgba(77, 226, 240, 0.75)');
    core.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.4, 0, Math.PI * 2);
    ctx.fill();

    // Counter-rotating precursor aperture rings
    ctx.save();
    ctx.rotate(timeSec * 0.45);
    ctx.strokeStyle = '#4de2f0';
    ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.94, a + 0.14, a + 1.25);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.rotate(-timeSec * 0.35);
    ctx.strokeStyle = '#f0be64';
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = Math.cos(a) * (r * 1.12);
      const py = Math.sin(a) * (r * 1.12);
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  }

  drawShipWake(ctx, ship) {
    if (!ship.trail || ship.trail.length < 2) return;
    ctx.save();
    for (let i = 1; i < ship.trail.length; i++) {
      const prev = ship.trail[i - 1];
      const curr = ship.trail[i];
      const t = i / ship.trail.length;
      ctx.strokeStyle = curr.thrusting
        ? `rgba(77, 226, 240, ${t * 0.62})`
        : `rgba(186, 214, 246, ${t * 0.25})`;
      ctx.lineWidth = curr.thrusting ? 3.2 * t : 1.5 * t;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPredictedTrajectory(ctx, state, timeSec) {
    const { ship, sector, chartMode } = state;
    const pts = state.predictedPath || predictTrajectory(ship, sector, chartMode ? 96 : 68, 0.085);
    if (pts.length < 2) return;

    ctx.save();
    ctx.strokeStyle = chartMode ? 'rgba(77, 226, 240, 0.72)' : 'rgba(77, 226, 240, 0.62)';
    ctx.lineWidth = chartMode ? 6 : 2;
    ctx.setLineDash(chartMode ? [18, 12] : [7, 7]);
    ctx.lineDashOffset = -timeSec * 24;
    ctx.beginPath();
    ctx.moveTo(ship.x, ship.y);
    for (const p of pts) {
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Time ticks along the predicted drift curve so orbital gravity curvature reads instantly
    for (let i = 12; i < pts.length; i += 16) {
      const p = pts[i];
      const alpha = 1 - i / pts.length;
      ctx.fillStyle = `rgba(240, 190, 100, ${0.75 * alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, chartMode ? 12 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawTetherBeams(ctx, state, timeSec) {
    const { ship, scanner, sector } = state;
    const surveyBody = findBodyById(sector, scanner.activeSurveyBodyId);
    const skimBody = findBodyById(sector, ship.skimmingBodyId);

    if (surveyBody) {
      const label = surveyBody.surveyed ? 'RELIC DECODED' : 'SURVEYING';
      this.drawBeam(ctx, ship, surveyBody, '#4de2f0', '#f0be64', timeSec, label);
    }
    if (skimBody && skimBody !== surveyBody) {
      this.drawBeam(ctx, ship, skimBody, '#52e3a4', '#9bf8ff', timeSec, 'SKIMMING FUEL');
    }
  }

  drawBeam(ctx, ship, target, primaryColor, secondaryColor, timeSec, modeLabel) {
    ctx.save();
    const noseX = ship.x + Math.cos(ship.angle) * 20;
    const noseY = ship.y + Math.sin(ship.angle) * 20;

    // Wide translucent spectral cone
    const dx = target.x - noseX;
    const dy = target.y - noseY;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const coneSpread = Math.min(target.radius * 0.72, 34);

    const coneGrad = ctx.createLinearGradient(noseX, noseY, target.x, target.y);
    coneGrad.addColorStop(0, 'rgba(77, 226, 240, 0.45)');
    coneGrad.addColorStop(1, 'rgba(77, 226, 240, 0.08)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(noseX, noseY);
    ctx.lineTo(target.x + nx * coneSpread, target.y + ny * coneSpread);
    ctx.lineTo(target.x - nx * coneSpread, target.y - ny * coneSpread);
    ctx.closePath();
    ctx.fill();

    // Animated harmonic beam core
    ctx.strokeStyle = primaryColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(noseX, noseY);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();

    // Traveling data packets along the tether
    for (let i = 0; i < 4; i++) {
      const f = ((timeSec * 0.9 + i * 0.25) % 1);
      const px = noseX + dx * f;
      const py = noseY + dy * f;
      ctx.fillStyle = secondaryColor;
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Diegetic beam callout near midpoint
    const mx = noseX + dx * 0.48;
    const my = noseY + dy * 0.48 - 14;
    ctx.fillStyle = '#e8fcff';
    ctx.font = 'bold 11px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(modeLabel, mx, my);
    ctx.restore();
  }

  drawScannerWaves(ctx, scanner, chartMode) {
    ctx.save();
    for (const pulse of scanner.pulses) {
      // Chromatic cyan-gold active pulse ring
      ctx.strokeStyle = `rgba(77, 226, 240, ${pulse.alpha * 0.9})`;
      ctx.lineWidth = chartMode ? 9 : 3.2;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, pulse.radius, 0, Math.PI * 2);
      ctx.stroke();

      // Secondary trailing golden spectral harmonic ring
      if (pulse.radius > 16) {
        ctx.strokeStyle = `rgba(240, 190, 100, ${pulse.alpha * 0.48})`;
        ctx.lineWidth = chartMode ? 5 : 1.5;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.arc(pulse.x, pulse.y, pulse.radius - 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Faint translucent scan sweep fill
      const fillGrad = ctx.createRadialGradient(
        pulse.x,
        pulse.y,
        Math.max(0, pulse.radius - 68),
        pulse.x,
        pulse.y,
        pulse.radius
      );
      fillGrad.addColorStop(0, 'rgba(77, 226, 240, 0)');
      fillGrad.addColorStop(1, `rgba(77, 226, 240, ${pulse.alpha * 0.16})`);
      ctx.fillStyle = fillGrad;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, pulse.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Returning echo ping rings around detected bodies/anomalies
    for (const echo of scanner.echoes) {
      ctx.strokeStyle = echo.isAnomaly
        ? `rgba(240, 190, 100, ${echo.alpha * 0.95})`
        : `rgba(82, 227, 164, ${echo.alpha * 0.85})`;
      ctx.lineWidth = chartMode ? 8 : 2.6;
      ctx.beginPath();
      ctx.arc(echo.x, echo.y, echo.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(77, 226, 240, ${echo.alpha * 0.6})`;
      ctx.lineWidth = chartMode ? 4 : 1.3;
      ctx.beginPath();
      ctx.arc(echo.x, echo.y, Math.max(8, echo.radius * 0.68), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Draws ISV Meridian-IV: a bespoke twin-boom deep-space survey cutter silhouette.
   */
  drawSurveyCutter(ctx, ship, timeSec, chartMode) {
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);

    // Enlarge ship crispness in Tactical Chart mode so it never vanishes when zoomed out
    const scale = chartMode ? 3.8 : 1.32;
    ctx.scale(scale, scale);

    // Main twin plasma ion thruster plumes
    if (ship.thrusting > 0.05) {
      const flicker = 0.86 + 0.24 * Math.sin(timeSec * 42);
      const plumeLen = (24 + ship.thrusting * 28) * flicker;
      for (const ny of [-6.5, 6.5]) {
        const grad = ctx.createLinearGradient(-13, ny, -13 - plumeLen, ny);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.25, '#5ceeff');
        grad.addColorStop(0.65, 'rgba(255, 164, 66, 0.72)');
        grad.addColorStop(1, 'rgba(255, 110, 42, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-12, ny - 3.2);
        ctx.lineTo(-12 - plumeLen, ny);
        ctx.lineTo(-12, ny + 3.2);
        ctx.closePath();
        ctx.fill();

        // Ion spark motes ejected from each engine bell
        for (let s = 1; s <= 3; s++) {
          const frac = ((timeSec * 3.8 + s * 0.33 + (ny > 0 ? 0.17 : 0)) % 1);
          const sx = -15 - frac * (plumeLen + 14);
          const sy = ny + Math.sin(s * 5 + timeSec * 12) * 2.2 * frac;
          ctx.fillStyle = `rgba(155, 248, 255, ${(1 - frac) * 0.85})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 1.5 * (1 - frac * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Retro-brake forward RCS plumes
    if (ship.braking > 0.05) {
      const bLen = 14 + ship.braking * 10;
      ctx.fillStyle = 'rgba(165, 245, 255, 0.85)';
      for (const ny of [-8, 8]) {
        ctx.beginPath();
        ctx.moveTo(15, ny - 1.5);
        ctx.lineTo(15 + bLen, ny);
        ctx.lineTo(15, ny + 1.5);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Attitude lateral RCS puffs when turning
    if (Math.abs(ship.turnDir) > 0.12) {
      const sign = ship.turnDir > 0 ? -1 : 1;
      ctx.fillStyle = 'rgba(210, 248, 255, 0.78)';
      ctx.beginPath();
      ctx.moveTo(11, sign * 9);
      ctx.lineTo(11, sign * 21);
      ctx.lineTo(7, sign * 11);
      ctx.closePath();
      ctx.fill();
    }

    // Aft radiator fins (dark slate + brass rim)
    ctx.fillStyle = '#24344d';
    ctx.strokeStyle = '#d9ae60';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-6, -9);
    ctx.lineTo(-16, -15);
    ctx.lineTo(-13, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-6, 9);
    ctx.lineTo(-16, 15);
    ctx.lineTo(-13, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Twin swept forward sensor booms (distinctive silhouette!)
    ctx.fillStyle = '#e7e1d3';
    ctx.strokeStyle = '#182235';
    ctx.lineWidth = 1.2;

    // Upper boom
    ctx.beginPath();
    ctx.moveTo(-10, -8.5);
    ctx.lineTo(17, -7.2);
    ctx.lineTo(22, -4.4);
    ctx.lineTo(7, -4.0);
    ctx.lineTo(-12, -5.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lower boom
    ctx.beginPath();
    ctx.moveTo(-10, 8.5);
    ctx.lineTo(17, 7.2);
    ctx.lineTo(22, 4.4);
    ctx.lineTo(7, 4.0);
    ctx.lineTo(-12, 5.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Central pressurized brass-ivory hull pod & bridge
    ctx.fillStyle = '#f5efe2';
    ctx.strokeStyle = '#d9ae60';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(5, -5.8);
    ctx.lineTo(-11, -6.4);
    ctx.lineTo(-14, 0);
    ctx.lineTo(-11, 6.4);
    ctx.lineTo(5, 5.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Luminous cyan canopy visor
    ctx.fillStyle = '#4de2f0';
    ctx.beginPath();
    ctx.moveTo(10.5, 0);
    ctx.lineTo(3.5, -3.2);
    ctx.lineTo(1.2, 0);
    ctx.lineTo(3.5, 3.2);
    ctx.closePath();
    ctx.fill();

    // Wingtip amber navigation strobes
    ctx.fillStyle = '#ffae42';
    ctx.beginPath();
    ctx.arc(20.5, -5.5, 1.8, 0, Math.PI * 2);
    ctx.arc(20.5, 5.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Subtle diegetic velocity-vector indicator ring in live cockpit view
    if (!chartMode) {
      const speed = Math.hypot(ship.vx, ship.vy);
      if (speed > 18) {
        const velAngle = Math.atan2(ship.vy, ship.vx) - ship.angle;
        ctx.strokeStyle = 'rgba(77, 226, 240, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, 27, velAngle - 0.3, velAngle + 0.3);
        ctx.stroke();
        ctx.fillStyle = '#4de2f0';
        ctx.beginPath();
        ctx.arc(Math.cos(velAngle) * 27, Math.sin(velAngle) * 27, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Subtle ship selection ring in chart mode
    if (chartMode) {
      ctx.strokeStyle = '#4de2f0';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawBodyLabels(ctx, state, timeSec) {
    const { sector, chartMode, ship } = state;
    ctx.save();

    // Central star label in chart mode
    if (chartMode) {
      ctx.fillStyle = '#ffe5a8';
      ctx.font = 'bold 54px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SOLIS CINDER', 0, sector.star.radius + 76);
    }

    for (const body of sector.bodies) {
      const distToShip = Math.hypot(ship.x - body.x, ship.y - body.y);
      if (!chartMode && !body.revealed && distToShip > 980) continue;

      const labelY = body.y + body.radius + (chartMode ? 68 : body.ringOuter ? 44 : 22);
      ctx.textAlign = 'center';

      if (!body.revealed) {
        ctx.fillStyle = '#7ef3ff';
        ctx.font = chartMode ? 'bold 46px ui-monospace, Menlo, monospace' : 'bold 12px ui-monospace, Menlo, monospace';
        ctx.fillText('? UNKNOWN SIGNAL', body.x, labelY);
        continue;
      }

      const nameColor = body.anomaly ? '#f0be64' : body.fuelSource ? '#69f0b8' : '#f4efe3';
      ctx.fillStyle = nameColor;
      ctx.font = chartMode ? 'bold 52px "Trebuchet MS", sans-serif' : 'bold 13px "Trebuchet MS", sans-serif';
      const statusMark = body.surveyed ? ' ✓' : '';
      ctx.fillText(`${body.name.toUpperCase()}${statusMark}`, body.x, labelY);

      const subLabel = body.surveyed
        ? body.fuelSource
          ? 'CHARTED • FUEL SKIM'
          : 'CHARTED'
        : body.fuelSource
          ? 'UNCHARTED • SKIM FUEL'
          : body.anomaly
            ? 'ANOMALY • DECODE'
            : body.subtitle.toUpperCase();

      ctx.fillStyle = 'rgba(186, 208, 238, 0.85)';
      ctx.font = chartMode ? 'bold 36px ui-monospace, Menlo, monospace' : '10px ui-monospace, Menlo, monospace';
      ctx.fillText(subLabel, body.x, labelY + (chartMode ? 44 : 14));

      // Live orbital survey percentage badge
      if (body.surveyProgress > 0 && !body.surveyed && !chartMode) {
        const pct = Math.round(body.surveyProgress * 100);
        ctx.fillStyle = '#4de2f0';
        ctx.font = 'bold 11px ui-monospace, Menlo, monospace';
        ctx.fillText(`SURVEYING ${pct}%`, body.x, body.y - body.radius - 24);
      }
    }

    // Waypoint beacon indicator in live view
    if (ship.waypointBodyId && !chartMode) {
      const wp = findBodyById(sector, ship.waypointBodyId);
      if (wp) {
        const pulse = 8 + Math.sin(timeSec * 4) * 3;
        ctx.strokeStyle = 'rgba(240, 190, 100, 0.78)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(wp.x, wp.y, wp.radius + 26 + pulse, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  drawEdgeBearings(ctx, state) {
    const { sector, ship } = state;
    const padX = 56;
    const padY = 98;
    ctx.save();
    for (const body of sector.bodies) {
      if (body.surveyed && !body.fuelSource) continue;
      if (!body.revealed && !body.pinged) continue;

      const scr = this.worldToScreen(body.x, body.y);
      if (scr.x > padX && scr.x < this.width - padX && scr.y > padY && scr.y < this.height - padY) {
        continue;
      }

      const angle = Math.atan2(scr.y - this.height * 0.5, scr.x - this.width * 0.5);
      const radiusX = this.width * 0.5 - 48;
      const radiusY = this.height * 0.5 - 108;
      const ex = this.width * 0.5 + Math.cos(angle) * radiusX;
      const ey = this.height * 0.5 + Math.sin(angle) * radiusY;
      const dist = Math.round(Math.hypot(body.x - ship.x, body.y - ship.y));

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(angle);
      ctx.fillStyle = body.anomaly ? '#f0be64' : body.fuelSource ? '#52e3a4' : '#4de2f0';
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-5, -5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = 'rgba(232, 240, 255, 0.85)';
      ctx.font = 'bold 10px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${body.revealed ? body.name.split(' ')[0] : '?'} ${dist}m`, ex, ey + 15);
    }
    ctx.restore();
  }
}
