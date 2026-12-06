// Deterministic ?shot=<name>&seed=<n> scene director for 4 live-gameplay v2 showcase captures

import { findBodyById } from './sectorGenerator.js';
import { predictTrajectory } from './shipPhysics.js';
import { applyUpgrade, buildUpgradeOffer, recordDiscovery, recordSurfaceSample } from './discoveryLog.js';
import { createSurfaceMission, surfaceHeightAt, surfaceSlopeAt } from './surfaceRover.js';

export const SUPPORTED_SHOTS = ['cover', 'surface', 'chart', 'discovery'];

export function parseShotParams(search = '') {
  const params = new URLSearchParams(search);
  const rawShot = (params.get('shot') || '').trim().toLowerCase();
  const rawSeed = params.get('seed');
  const parsedSeed = rawSeed ? Number(rawSeed) : 42;
  return {
    shot: SUPPORTED_SHOTS.includes(rawShot) ? rawShot : null,
    seed: Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) : 42,
  };
}

function buildCurvedWake(sx, sy, ex, ey, cx, cy, steps = 30) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, m = 1 - t;
    return { x: m * m * sx + 2 * m * t * cx + t * t * ex, y: m * m * sy + 2 * m * t * cy + t * t * ey, thrusting: t > 0.32 };
  });
}

function placeBodyAtAngle(body, angle) {
  if (!body) return;
  body.orbitAngle = angle;
  body.x = Math.cos(angle) * body.orbitRadius;
  body.y = Math.sin(angle) * body.orbitRadius;
}

function surveyMany(state, pairs) {
  for (const [id, cycle] of pairs) {
    const body = findBodyById(state.sector, id);
    if (!body) continue;
    body.revealed = true; body.surveyProgress = 1; body.surveyed = true;
    state.ship.cycles = cycle;
    recordDiscovery(state.log, state.ship, state.sector, body);
  }
  state.log.activeCard = null;
  state.log.pendingUpgradeOffer = null;
}

export function applyDeterministicShot(state, shotName) {
  const { sector, ship, scanner, log } = state;
  Object.assign(state, { showTitle: false, inspectingAfterDebrief: false, chartMode: false, mode: 'orbit', surface: null, cameraLock: null, shotFrozen: true, shotTime: 12.4, burnCallout: null });

  const pyra = findBodyById(sector, 'pyra-1');
  const aurelia = findBodyById(sector, 'aurelia-5');
  const relay = findBodyById(sector, 'relay-09');
  const vesper = findBodyById(sector, 'vesper-3');
  const obsidian = findBodyById(sector, 'obsidian-vault');
  const gate = findBodyById(sector, 'rift-gate');

  if (shotName === 'cover') {
    placeBodyAtAngle(pyra, -0.94);
    placeBodyAtAngle(relay, -0.22);
    surveyMany(state, [['pyra-1', 2.6], ['thalassa-4', 5.1], ['kestrel-7', 7.8]]);
    applyUpgrade(log, ship, 'pulse_scanner');

    Object.assign(ship, {
      x: 456, y: -214, vx: 114, vy: -52, angle: -0.43, thrusting: 1.0, braking: 0, turnDir: 0.28,
      fuel: 74, hull: 94, cycles: 8.4, waypointBodyId: 'aurelia-5',
      trail: buildCurvedWake(214, -108, 456, -214, 326, -142, 32),
    });
    state.burnCallout = 'BURN -14% ΔV';
    scanner.pulses = [{ x: ship.x, y: ship.y, radius: 324, maxRadius: 560, speed: 420, alpha: 0.68, hitIds: new Set(['aurelia-5', 'relay-09']) }];
    scanner.echoes = [];
    if (aurelia) {
      aurelia.pingPulse = 0.78; aurelia.surveyProgress = 0.42;
      scanner.echoes.push({ bodyId: aurelia.id, name: aurelia.name, x: aurelia.x, y: aurelia.y, radius: aurelia.radius + 54, maxRadius: 210, alpha: 0.78, isAnomaly: false, wasHidden: false });
    }
    if (relay) {
      relay.pingPulse = 0.85;
      scanner.echoes.push({ bodyId: relay.id, name: relay.name, x: relay.x, y: relay.y, radius: relay.radius + 42, maxRadius: 150, alpha: 0.88, isAnomaly: true, wasHidden: false });
    }
    if (obsidian) {
      obsidian.revealed = false; obsidian.pinged = true; obsidian.x = 264; obsidian.y = -82;
      scanner.echoes.push({ bodyId: obsidian.id, name: obsidian.name, x: obsidian.x, y: obsidian.y, radius: 56, maxRadius: 140, alpha: 0.88, isAnomaly: true, wasHidden: true });
    }
    state.predictedPath = predictTrajectory(ship, sector, 72, 0.08);
    state.cameraLock = { x: 560, y: -232, zoom: 0.98 };
    return state;
  }

  if (shotName === 'surface') {
    surveyMany(state, [['pyra-1', 2.4], ['aurelia-5', 6.1], ['vesper-3', 10.6]]);
    applyUpgrade(log, ship, 'pulse_scanner');

    const surface = createSurfaceMission(vesper, sector.seed, log.upgradesInstalled);
    const done = surface.sites[1];
    done.collected = true; done.drillProgress = 1;
    recordSurfaceSample(log, ship, surface, done);
    log.activeCard = null; log.pendingUpgradeOffer = null;

    const activeSite = surface.sites[0];
    activeSite.drillProgress = 0.74;
    const r = surface.rover;
    r.x = activeSite.x - 168;
    r.y = surfaceHeightAt(surface, r.x);
    r.pitch = Math.atan(surfaceSlopeAt(surface, r.x));
    Object.assign(r, {
      vx: 42, facing: 1, fuel: 78, oxygen: 86, hull: 96, samplesCollected: 1,
      drilling: true, drillTargetId: activeSite.id, drillBeamEnd: { x: activeSite.x, y: activeSite.y - 44 },
    });
    surface.cameraX = r.x + 112;
    surface.wheelTracks = [];
    for (let tx = r.x - 240; tx <= r.x - 18; tx += 14) surface.wheelTracks.push({ x: tx, y: surfaceHeightAt(surface, tx) });
    surface.dustParticles = [
      { x: r.x - 32, y: r.y - 6, vx: 0, vy: 0, r: 5.5, alpha: 0.58 },
      { x: r.x - 48, y: r.y - 12, vx: 0, vy: 0, r: 7.5, alpha: 0.42 },
      { x: r.x - 66, y: r.y - 16, vx: 0, vy: 0, r: 9.0, alpha: 0.28 },
    ];
    state.mode = 'surface';
    state.surface = surface;
    return state;
  }

  if (shotName === 'chart') {
    surveyMany(state, [['pyra-1', 2.4], ['aurelia-5', 6.1], ['relay-09', 9.0], ['thalassa-4', 11.4], ['vesper-3', 14.2]]);
    applyUpgrade(log, ship, 'pulse_scanner');
    applyUpgrade(log, ship, 'cryo_scoop');
    if (gate) { gate.revealed = true; gate.pingPulse = 0.85; }

    Object.assign(ship, {
      x: 340, y: -580, vx: 96, vy: -64, angle: -0.58, thrusting: 0.5,
      fuel: 66, hull: 93, cycles: 14.8, waypointBodyId: 'rift-gate',
      trail: buildCurvedWake(-40, -410, 340, -580, 140, -540, 26),
    });
    scanner.pulses = [{ x: ship.x, y: ship.y, radius: 640, maxRadius: 980, speed: 520, alpha: 0.5, hitIds: new Set() }];
    state.chartMode = true;
    state.predictedPath = predictTrajectory(ship, sector, 72, 0.09);
    state.cameraLock = { x: 185, y: -35, zoom: 0.125 };
    return state;
  }

  if (shotName === 'discovery') {
    surveyMany(state, [['pyra-1', 2.4], ['aurelia-5', 6.1], ['relay-09', 9.2], ['vesper-3', 13.8]]);
    log.upgradesInstalled = ['thermal_plating'];
    const choices = buildUpgradeOffer(log);
    log.pendingUpgradeOffer = choices;

    if (gate) {
      gate.revealed = true; gate.pingPulse = 0.86; gate.surveyProgress = 0.84;
      Object.assign(ship, {
        x: gate.x + 158, y: gate.y - 38, vx: -34, vy: -26,
        angle: Math.atan2(gate.y - (gate.y - 38), gate.x - (gate.x + 158)),
        thrusting: 0.55, turnDir: -0.22, fuel: 79, hull: 92, cycles: 17.6,
        trail: buildCurvedWake(gate.x + 280, gate.y + 135, gate.x + 158, gate.y - 38, gate.x + 250, gate.y + 30, 28),
      });
      scanner.activeSurveyBodyId = gate.id;
      scanner.echoes = [{ bodyId: gate.id, name: gate.name, x: gate.x, y: gate.y, radius: gate.radius + 54, maxRadius: 195, alpha: 0.82, isAnomaly: true, wasHidden: false }];
      log.activeCard = {
        kicker: 'DEEP-RIM ANOMALY • FIELD UPGRADE DECISION',
        title: 'Outer Rift Jump Gate — Precursor Singularity',
        body: 'Survey lock stabilizing across the rotating violet-gold lensing aperture. Select a field retrofit to complete final ignition.',
        metaPills: ['5 / 12 DATA CORES', 'GATE KEY VERIFIED', 'UPGRADE READY'],
        choices, featuredUpgradeId: 'cryo_scoop',
      };
      log.activeCardTimer = 24;
      state.cameraLock = { x: gate.x - 105, y: gate.y + 12, zoom: 1.14 };
    }
    state.predictedPath = predictTrajectory(ship, sector, 58, 0.08);
    return state;
  }

  return state;
}
