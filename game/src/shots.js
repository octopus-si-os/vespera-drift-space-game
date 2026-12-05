// Deterministic ?shot=<name>&seed=<n> scene director for browser capture & regression checks

import { findBodyById } from './sectorGenerator.js';
import { predictTrajectory } from './shipPhysics.js';
import { applyUpgrade, recordDiscovery } from './discoveryLog.js';

export const SUPPORTED_SHOTS = ['cover', 'discovery', 'chart', 'debrief'];

/**
 * Parses URL search parameters into a clean shot configuration.
 */
export function parseShotParams(search = '') {
  const params = new URLSearchParams(search);
  const rawShot = (params.get('shot') || '').trim().toLowerCase();
  const shot = SUPPORTED_SHOTS.includes(rawShot) ? rawShot : null;
  const rawSeed = params.get('seed');
  const parsedSeed = rawSeed !== null && rawSeed !== '' ? Number(rawSeed) : 42;
  const seed = Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) : 42;
  return { shot, seed };
}

function buildCurvedWake(startX, startY, endX, endY, ctrlX, ctrlY, steps = 28) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = (1 - t) * (1 - t) * startX + 2 * (1 - t) * t * ctrlX + t * t * endX;
    const y = (1 - t) * (1 - t) * startY + 2 * (1 - t) * t * ctrlY + t * t * endY;
    pts.push({ x, y, thrusting: t > 0.35 });
  }
  return pts;
}

function markBodySurveyed(state, bodyId, cycleStamp) {
  const body = findBodyById(state.sector, bodyId);
  if (!body) return null;
  body.revealed = true;
  body.surveyProgress = 1;
  body.surveyed = true;
  state.ship.cycles = cycleStamp;
  return recordDiscovery(state.log, state.ship, state.sector, body);
}

/**
 * Configures the live simulation state deterministically for any supported showcase shot.
 */
export function applyDeterministicShot(state, shotName) {
  const { sector, ship, scanner, log } = state;
  state.showTitle = false;
  state.inspectingAfterDebrief = false;
  state.chartMode = false;
  state.cameraLock = null;
  state.shotFrozen = true;
  state.shotTime = 12.4;

  // Slightly refine Pyra-I and Relay-09 angles for seed=42 so hero cover frames 3 celestial landmarks cleanly
  const pyra = findBodyById(sector, 'pyra-1');
  const aurelia = findBodyById(sector, 'aurelia-5');
  const relay = findBodyById(sector, 'relay-09');
  const vesper = findBodyById(sector, 'vesper-3');
  const obsidian = findBodyById(sector, 'obsidian-vault');
  const gate = findBodyById(sector, 'rift-gate');

  if (shotName === 'cover') {
    if (pyra) {
      pyra.orbitAngle = -0.98;
      pyra.x = Math.cos(pyra.orbitAngle) * pyra.orbitRadius;
      pyra.y = Math.sin(pyra.orbitAngle) * pyra.orbitRadius;
    }
    if (relay) {
      relay.orbitAngle = -0.22;
      relay.x = Math.cos(relay.orbitAngle) * relay.orbitRadius;
      relay.y = Math.sin(relay.orbitAngle) * relay.orbitRadius;
    }

    // Pre-populate 3 realistic earlier discoveries in the Discovery Log
    markBodySurveyed(state, 'pyra-1', 2.6);
    markBodySurveyed(state, 'thalassa-4', 5.1);
    markBodySurveyed(state, 'kestrel-7', 7.8);
    log.activeCard = null;
    log.pendingUpgradeOffer = null;
    applyUpgrade(log, ship, 'pulse_scanner');

    // Hero ship position mid-thrust approaching ringed Aurelia-V & Relay-09
    ship.x = 468;
    ship.y = -212;
    ship.vx = 108;
    ship.vy = -52;
    ship.angle = -0.44;
    ship.thrusting = 1.0;
    ship.braking = 0;
    ship.turnDir = 0.28;
    ship.fuel = 74;
    ship.hull = 94;
    ship.cycles = 8.4;
    ship.waypointBodyId = 'aurelia-5';
    ship.trail = buildCurvedWake(228, -110, ship.x, ship.y, 330, -145, 32);

    // Active expanding cyan/gold scan wave sweeping across Aurelia-V, Relay-09, and an uncharted echo
    scanner.pulses = [
      {
        x: ship.x,
        y: ship.y,
        radius: 315,
        maxRadius: 560,
        speed: 420,
        alpha: 0.62,
        hitIds: new Set(['aurelia-5', 'relay-09']),
      },
    ];
    scanner.echoes = [];
    if (aurelia) {
      aurelia.pingPulse = 0.72;
      aurelia.surveyProgress = 0.36;
      scanner.echoes.push({
        bodyId: aurelia.id,
        name: aurelia.name,
        x: aurelia.x,
        y: aurelia.y,
        radius: aurelia.radius + 54,
        maxRadius: 210,
        alpha: 0.75,
        isAnomaly: false,
        wasHidden: false,
      });
    }
    if (relay) {
      relay.pingPulse = 0.85;
      scanner.echoes.push({
        bodyId: relay.id,
        name: relay.name,
        x: relay.x,
        y: relay.y,
        radius: relay.radius + 42,
        maxRadius: 150,
        alpha: 0.88,
        isAnomaly: true,
        wasHidden: false,
      });
    }

    // Place a veiled outer-rim anomaly contact on the left mid-frame to showcase hidden signal detection
    if (obsidian) {
      obsidian.revealed = false;
      obsidian.pinged = true;
      obsidian.x = 278;
      obsidian.y = -88;
      scanner.echoes.push({
        bodyId: obsidian.id,
        name: obsidian.name,
        x: obsidian.x,
        y: obsidian.y,
        radius: 56,
        maxRadius: 140,
        alpha: 0.85,
        isAnomaly: true,
        wasHidden: true,
      });
    }

    state.predictedPath = predictTrajectory(ship, sector, 72, 0.08);
    state.cameraLock = { x: 568, y: -232, zoom: 0.96 };
    return state;
  }

  if (shotName === 'discovery') {
    markBodySurveyed(state, 'pyra-1', 2.4);
    markBodySurveyed(state, 'aurelia-5', 6.1);
    markBodySurveyed(state, 'relay-09', 9.3);
    applyUpgrade(log, ship, 'pulse_scanner');

    // Decode Vesper-III crystalline relic moon — triggers Upgrade Choice & reveals Outer Rift Jump Gate
    markBodySurveyed(state, 'vesper-3', 14.2);

    if (vesper) {
      ship.x = vesper.x + 126;
      ship.y = vesper.y - 34;
      ship.vx = -28;
      ship.vy = -42;
      ship.angle = Math.atan2(vesper.y - ship.y, vesper.x - ship.x);
      ship.thrusting = 0.45;
      ship.turnDir = -0.22;
      ship.fuel = 82;
      ship.hull = 91;
      ship.cycles = 14.2;
      ship.trail = buildCurvedWake(vesper.x + 230, vesper.y + 140, ship.x, ship.y, vesper.x + 215, vesper.y + 38, 28);
      vesper.pingPulse = 0.82;
      scanner.activeSurveyBodyId = vesper.id;
      scanner.echoes = [
        {
          bodyId: vesper.id,
          name: vesper.name,
          x: vesper.x,
          y: vesper.y,
          radius: vesper.radius + 58,
          maxRadius: 185,
          alpha: 0.78,
          isAnomaly: true,
          wasHidden: false,
        },
      ];

      // Shift camera slightly left so Discovery & Upgrade Card (left) leaves Vesper-III & ship crystal-clear on center-right
      state.cameraLock = { x: vesper.x - 110, y: vesper.y + 14, zoom: 1.16 };
    }

    if (log.activeCard) {
      log.activeCard.featuredUpgradeId = 'cryo_scoop';
    }
    state.predictedPath = predictTrajectory(ship, sector, 60, 0.08);
    return state;
  }

  if (shotName === 'chart') {
    markBodySurveyed(state, 'pyra-1', 2.4);
    markBodySurveyed(state, 'aurelia-5', 6.1);
    markBodySurveyed(state, 'relay-09', 9.0);
    markBodySurveyed(state, 'thalassa-4', 11.4);
    markBodySurveyed(state, 'vesper-3', 14.2);
    applyUpgrade(log, ship, 'pulse_scanner');
    applyUpgrade(log, ship, 'cryo_scoop');
    log.activeCard = null;
    log.pendingUpgradeOffer = null;

    if (gate) {
      gate.revealed = true;
      gate.pingPulse = 0.85;
    }

    ship.x = 460;
    ship.y = -610;
    ship.vx = 96;
    ship.vy = -64;
    ship.angle = -0.58;
    ship.thrusting = 0.4;
    ship.fuel = 72;
    ship.hull = 93;
    ship.cycles = 14.8;
    ship.waypointBodyId = 'rift-gate';
    ship.trail = buildCurvedWake(70, -430, ship.x, ship.y, 260, -560, 26);

    scanner.pulses = [
      {
        x: ship.x,
        y: ship.y,
        radius: 640,
        maxRadius: 980,
        speed: 520,
        alpha: 0.5,
        hitIds: new Set(),
      },
    ];

    state.chartMode = true;
    state.predictedPath = predictTrajectory(ship, sector, 72, 0.09);
    state.cameraLock = { x: 185, y: -35, zoom: 0.125 };
    return state;
  }

  if (shotName === 'debrief') {
    const order = [
      ['pyra-1', 2.4],
      ['aurelia-5', 5.8],
      ['relay-09', 8.1],
      ['thalassa-4', 10.6],
      ['kestrel-7', 12.9],
      ['vesper-3', 15.2],
      ['obsidian-vault', 17.8],
      ['cinder-2', 19.6],
      ['rift-gate', 21.4],
    ];
    for (const [id, cyc] of order) {
      markBodySurveyed(state, id, cyc);
    }
    applyUpgrade(log, ship, 'pulse_scanner');
    applyUpgrade(log, ship, 'cryo_scoop');
    applyUpgrade(log, ship, 'thermal_plating');

    ship.fuel = 68;
    ship.hull = 92;
    ship.fuelHarvestedTotal = 56;
    ship.cycles = 21.4;
    if (gate) {
      ship.x = gate.x - 90;
      ship.y = gate.y + 40;
      ship.angle = -0.35;
    }

    log.activeCard = null;
    log.pendingUpgradeOffer = null;
    log.riftGateActivated = true;
    log.expeditionEnded = true;
    log.endReason = 'rift_victory';

    state.chartMode = true;
    state.cameraLock = { x: 0, y: 0, zoom: 0.145 };
    state.predictedPath = [];
    return state;
  }

  return state;
}
