// Active spectral pulse scanner, echo ping returns, and orbital survey progress

import { computeShipCapabilities } from './shipPhysics.js';

export function createScannerState() {
  return {
    cooldown: 0,
    cooldownDuration: 1.6,
    pulses: [],
    echoes: [],
    activeSurveyBodyId: null,
    lastPingCount: 0,
  };
}

/**
 * Emits an expanding spectral pulse wave from the ship, revealing hidden anomalies in range.
 */
export function triggerSpectralScan(scanner, ship, upgrades = []) {
  if (scanner.cooldown > 0) {
    return { triggered: false, reason: 'cooldown' };
  }
  const caps = computeShipCapabilities(upgrades);
  const pulse = {
    x: ship.x,
    y: ship.y,
    radius: 18,
    maxRadius: caps.scanRadius,
    speed: caps.scanRadius * 0.82,
    alpha: 1.0,
    hitIds: new Set(),
  };
  scanner.pulses.push(pulse);
  scanner.cooldown = scanner.cooldownDuration;
  scanner.lastPingCount = 0;
  return { triggered: true, maxRadius: caps.scanRadius };
}

/**
 * Advances active scan rings, spawns returning echo pings from sites, and updates orbital surveys.
 */
export function stepScannerSystem(scanner, ship, sector, controls, upgrades, dt) {
  const result = {
    newEchoes: [],
    newlyRevealed: [],
    completedSurvey: null,
    nearbyTarget: null,
    surveying: false,
  };

  if (scanner.cooldown > 0) {
    scanner.cooldown = Math.max(0, scanner.cooldown - dt);
  }

  // Advance expanding spectral pulse waves
  for (let i = scanner.pulses.length - 1; i >= 0; i--) {
    const pulse = scanner.pulses[i];
    const prevRadius = pulse.radius;
    pulse.radius += pulse.speed * dt;
    pulse.alpha = Math.max(0, 1 - pulse.radius / pulse.maxRadius);

    for (const body of sector.bodies) {
      if (pulse.hitIds.has(body.id)) continue;
      const dist = Math.hypot(body.x - pulse.x, body.y - pulse.y);
      if (dist <= pulse.radius && dist >= prevRadius - 48) {
        pulse.hitIds.add(body.id);
        body.pinged = true;
        body.pingPulse = 1.0;

        const wasHidden = !body.revealed;
        if (wasHidden) {
          body.revealed = true;
          result.newlyRevealed.push(body);
        }

        const echo = {
          bodyId: body.id,
          name: body.name,
          x: body.x,
          y: body.y,
          radius: body.radius + 8,
          maxRadius: Math.max(120, body.radius * 3.1),
          alpha: 1.0,
          isAnomaly: Boolean(body.anomaly),
          wasHidden,
        };
        scanner.echoes.push(echo);
        scanner.lastPingCount += 1;
        result.newEchoes.push(echo);
      }
    }

    if (pulse.radius >= pulse.maxRadius) {
      scanner.pulses.splice(i, 1);
    }
  }

  // Advance echo return ripples
  for (let i = scanner.echoes.length - 1; i >= 0; i--) {
    const echo = scanner.echoes[i];
    echo.radius += 110 * dt;
    echo.alpha = Math.max(0, 1 - echo.radius / echo.maxRadius);
    if (echo.radius >= echo.maxRadius) {
      scanner.echoes.splice(i, 1);
    }
  }

  // Find closest surveyable or skimmable body within proximity
  let bestTarget = null;
  let bestDist = Infinity;
  for (const body of sector.bodies) {
    const dist = Math.hypot(ship.x - body.x, ship.y - body.y);
    const reach = Math.max(body.surveyRadius ?? 0, body.skimRadius ?? 0);
    if (reach > 0 && dist <= reach && dist < bestDist) {
      bestDist = dist;
      bestTarget = body;
    }
  }

  result.nearbyTarget = bestTarget;
  scanner.activeSurveyBodyId = null;

  if (bestTarget && !bestTarget.surveyed) {
    // Entering close orbital proximity reveals even unpinged sites
    if (!bestTarget.revealed) {
      bestTarget.revealed = true;
      result.newlyRevealed.push(bestTarget);
    }

    const speed = Math.hypot(ship.vx, ship.vy);
    const surveyRateBoost = controls.interact ? 1.55 : speed < 115 ? 1.0 : 0.45;
    const duration = bestTarget.surveyDuration || 2.2;
    bestTarget.surveyProgress = Math.min(1, bestTarget.surveyProgress + (dt * surveyRateBoost) / duration);
    scanner.activeSurveyBodyId = bestTarget.id;
    result.surveying = true;

    if (bestTarget.surveyProgress >= 1) {
      bestTarget.surveyed = true;
      result.completedSurvey = bestTarget;
    }
  }

  return result;
}

/**
 * Helper summarizing nearest unexplored beacon direction for tactical bearing readouts.
 */
export function findNearestUncharted(ship, sector) {
  let closest = null;
  let minDist = Infinity;
  for (const body of sector.bodies) {
    if (body.surveyed) continue;
    const dist = Math.hypot(body.x - ship.x, body.y - ship.y);
    if (dist < minDist) {
      minDist = dist;
      closest = { body, dist, angle: Math.atan2(body.y - ship.y, body.x - ship.x) };
    }
  }
  return closest;
}
