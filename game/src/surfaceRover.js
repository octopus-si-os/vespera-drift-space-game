// Playable 2.5D planetary surface rover descent simulation, terrain contour physics, and core-drilling

import { createSeededRng } from './sectorGenerator.js';

const site = (name, kind, rewardTag, summary) => ({ name, kind, rewardTag, summary });

const BIOME_SITES = {
  crystalline: [
    site('Prism Monolith Alpha', 'monolith', '+1 CORE • PRISM LATTICE', 'Drilled resonant quartz pillar; unlocked precursor frequency harmonics.'),
    site('Cryo-Quartz Geode', 'crystal', '+1 CORE • ROVER FUEL', 'Extracted pressurized deuterium ice pocket from fractured rift floor.'),
    site('Resonant Spire Array', 'beacon', '+1 CORE • GATE CIPHER', 'Decoded ancient landing telemetry pointing toward the Outer Rift Jump Gate.'),
  ],
  volcanic: [
    site('Basalt Magma Vent', 'vent', '+1 CORE • THERMAL TAP', 'Sampled superheated fusion-grade isotopes along the caldera wall.'),
    site('Obsidian Precursor Core', 'monolith', '+1 CORE • HEAT MATRIX', 'Drilled heat-shielded alloy monolith embedded in cooled lava strata.'),
    site('Sulfur Forge Crater', 'crystal', '+1 CORE • FUEL CELLS', 'Recovered volatile mineral pockets convertible to cutter reaction mass.'),
  ],
  oceanic_ice: [
    site('Glacial Arch Core', 'crystal', '+1 CORE • CRYO SAMPLE', 'Drilled pristine paleoclimate ice column with trapped bioluminescent spores.'),
    site('Hydrothermal Borehole', 'vent', '+1 CORE • DEUTERIUM', 'Tapped warm brine plume rising beneath Thalassa-IV’s frozen shelf.'),
    site('Sunken Relay Mast', 'beacon', '+1 CORE • NAV ARCHIVE', 'Recovered intact beacon memory core frozen inside a pressure ridge.'),
  ],
  sulfuric_rim: [
    site('Expedition Drop-Pod', 'beacon', '+1 CORE • HYDRAZINE', 'Salvaged sealed propellant cells from an abandoned rim survey lander.'),
    site('Amber Silica Spire', 'monolith', '+1 CORE • RIM MINERAL', 'Drilled rare amber-gold silicate spire formed by ancient meteor impacts.'),
    site('Deep Crater Vault', 'crystal', '+1 CORE • STAR TABLE', 'Uncovered crystalline star-chart fragment buried in sulfuric regolith.'),
  ],
};

export function surfaceHeightAt(surface, x) {
  const p = surface.terrainParams;
  let h = Math.sin(x * p.f1 + p.p1) * p.a1 + Math.sin(x * p.f2 + p.p2) * p.a2 + Math.cos(x * p.f3 + p.p3) * p.a3;
  for (const c of surface.craters) {
    const ad = Math.abs(x - c.x);
    if (ad < c.width) {
      const u = ad / c.width;
      const bowl = Math.cos(u * Math.PI * 0.5);
      h += bowl * bowl * c.depth - Math.exp(-((u - 0.86) ** 2) / 0.018) * c.depth * 0.36;
    }
  }
  return h;
}

export function surfaceSlopeAt(surface, x) {
  return (surfaceHeightAt(surface, x + 6) - surfaceHeightAt(surface, x - 6)) / 12;
}

export function createSurfaceMission(body, seed = 42, upgrades = []) {
  const biome = body.surfaceBiome || 'crystalline';
  const rng = createSeededRng((seed * 7919 + body.id.length * 131) >>> 0);
  const hasThermal = upgrades.includes('thermal_plating');

  const terrainParams = {
    f1: 0.0024 + rng() * 0.0007, a1: 38 + rng() * 14, p1: rng() * Math.PI * 2,
    f2: 0.0068 + rng() * 0.002, a2: 18 + rng() * 8, p2: rng() * Math.PI * 2,
    f3: 0.015 + rng() * 0.004, a3: 7 + rng() * 4, p3: rng() * Math.PI * 2,
  };
  const craters = Array.from({ length: 8 }, (_, i) => ({
    x: -1100 + i * 330 + (rng() - 0.5) * 90, width: 68 + rng() * 58, depth: 16 + rng() * 22,
  }));

  const surface = {
    bodyId: body.id, bodyName: body.name, biome,
    title: body.surfaceTitle || `${body.name.toUpperCase()} SURFACE`,
    gravity: (body.surfaceGravity || 0.85) * 440, minX: -1250, maxX: 1250,
    terrainParams, craters, sites: [], plumes: [], rocks: [],
    rover: {
      x: -120, y: 0, vx: 0, vy: 0, pitch: 0, onGround: true, facing: 1,
      wheelPhase: 0, suspensionBounce: 0,
      fuel: 100, maxFuel: 100, oxygen: 100, maxOxygen: 100, hull: 100, maxHull: 100,
      jumpJet: 0, drilling: false, drillTargetId: null, drillBeamEnd: null, samplesCollected: 0,
      heatRate: biome === 'volcanic' ? (hasThermal ? 0.4 : 1.1) : 0,
    },
    wheelTracks: [], dustParticles: [], cameraX: -40, launchFlash: 0,
  };

  const xSlots = [165, -490, 620];
  surface.sites = (BIOME_SITES[biome] || BIOME_SITES.crystalline).map((spec, idx) => ({
    id: `${body.id}-site-${idx + 1}`, ...spec,
    x: xSlots[idx], y: surfaceHeightAt(surface, xSlots[idx]),
    radius: 42, drillProgress: 0, collected: false,
  }));

  surface.rocks = Array.from({ length: 24 }, (_, i) => {
    const rx = -1200 + i * 105 + (rng() - 0.5) * 40;
    return { x: rx, y: surfaceHeightAt(surface, rx), size: 6 + rng() * 16, tall: rng() < 0.38, glow: rng() < 0.45 };
  });
  surface.plumes = Array.from({ length: 6 }, (_, i) => {
    const px = -860 + i * 360 + (rng() - 0.5) * 80;
    return { x: px, y: surfaceHeightAt(surface, px), phase: rng() * Math.PI * 2 };
  });

  surface.rover.y = surfaceHeightAt(surface, surface.rover.x);
  surface.rover.pitch = Math.atan(surfaceSlopeAt(surface, surface.rover.x));
  return surface;
}

export function stepSurfaceRover(surface, controls, upgrades = [], dt = 0.016) {
  const r = surface.rover;
  const events = { jumped: false, drilling: false, sampleCollected: null, outOfOxygen: false };
  const hasCryo = upgrades.includes('cryo_scoop');

  r.oxygen = Math.max(0, r.oxygen - 0.72 * dt);
  if (r.oxygen <= 0.1) events.outOfOxygen = true;
  if (r.heatRate > 0) r.hull = Math.max(15, r.hull - r.heatRate * dt);

  const drive = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
  if (drive !== 0) {
    r.facing = drive;
    if (r.fuel > 0.2) {
      r.vx += drive * (r.onGround ? 360 : 170) * dt;
      r.fuel = Math.max(0, r.fuel - (hasCryo ? 1.4 : 2.1) * dt);
    } else {
      r.vx += drive * 120 * dt;
    }
  }

  r.jumpJet = 0;
  if (controls.thrust && r.fuel > 0.4) {
    if (r.onGround) {
      r.vy = -215; r.onGround = false; r.jumpJet = 1;
      r.fuel = Math.max(0, r.fuel - 3.6);
      events.jumped = true;
    } else if (r.vy > -160) {
      r.vy -= 520 * dt; r.jumpJet = 0.75;
      r.fuel = Math.max(0, r.fuel - 9.5 * dt);
    }
  }

  r.vy += surface.gravity * dt;
  r.vx = Math.max(-220, Math.min(220, r.vx * Math.exp((r.onGround ? -3.4 : -0.55) * dt)));
  r.x = Math.max(surface.minX, Math.min(surface.maxX, r.x + r.vx * dt));
  r.y += r.vy * dt;

  const groundY = surfaceHeightAt(surface, r.x);
  const slopeAngle = Math.atan(surfaceSlopeAt(surface, r.x));
  if (r.y >= groundY) {
    if (!r.onGround && r.vy > 85) r.suspensionBounce = Math.min(9, r.vy * 0.032);
    r.y = groundY; r.vy = 0; r.onGround = true;
    r.pitch += (slopeAngle - r.pitch) * Math.min(1, dt * 12);
    r.wheelPhase += r.vx * dt * 0.085;

    if (Math.abs(r.vx) > 22) {
      const last = surface.wheelTracks[surface.wheelTracks.length - 1];
      if (!last || Math.abs(last.x - r.x) > 10) {
        surface.wheelTracks.push({ x: r.x, y: groundY });
        if (surface.wheelTracks.length > 70) surface.wheelTracks.shift();
      }
      if (Math.random() < 0.48) {
        surface.dustParticles.push({
          x: r.x - r.facing * 20, y: groundY - 2,
          vx: -r.vx * 0.25 + (Math.random() - 0.5) * 28, vy: -18 - Math.random() * 28,
          r: 2.5 + Math.random() * 4.5, alpha: 0.72,
        });
      }
    }
  } else {
    r.onGround = false;
    r.pitch += (r.vy * 0.0009 * r.facing - r.pitch) * Math.min(1, dt * 4);
  }
  r.suspensionBounce *= Math.exp(-9 * dt);

  for (let i = surface.dustParticles.length - 1; i >= 0; i--) {
    const p = surface.dustParticles[i];
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 40 * dt; p.r += 4 * dt; p.alpha -= 1.15 * dt;
    if (p.alpha <= 0) surface.dustParticles.splice(i, 1);
  }

  r.drilling = false; r.drillTargetId = null; r.drillBeamEnd = null;
  if (controls.drill || controls.interact || controls.mouseSteer) {
    let target = null, bestD = 260;
    for (const s of surface.sites) {
      if (s.collected) continue;
      const d = Math.hypot(s.x - r.x, s.y - r.y);
      if (d < bestD) { bestD = d; target = s; }
    }
    if (target) {
      r.drilling = true; r.drillTargetId = target.id;
      r.drillBeamEnd = { x: target.x, y: target.y - 26 };
      r.facing = target.x >= r.x ? 1 : -1;
      target.drillProgress = Math.min(1, target.drillProgress + dt * 0.58);
      events.drilling = true;
      if (target.drillProgress >= 1) {
        target.collected = true;
        r.samplesCollected += 1;
        r.fuel = Math.min(r.maxFuel, r.fuel + 22);
        r.oxygen = Math.min(r.maxOxygen, r.oxygen + 18);
        events.sampleCollected = target;
      }
    }
  }

  surface.cameraX += (r.x + r.facing * 85 - surface.cameraX) * Math.min(1, dt * 5.2);
  return events;
}
