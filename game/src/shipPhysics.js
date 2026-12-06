// Newtonian thrust, gravity wells, fuel skimming, hazard heating, and trajectory prediction

export const BASE_SHIP_CONFIG = {
  maxFuel: 100, maxHull: 100, thrustAccel: 215, retroAccel: 145, turnRate: 3.1,
  fuelBurnPerSec: 6.4, retroBurnPerSec: 4.8, maxSpeed: 390, drag: 0.045, softeningSq: 3800, cycleRate: 0.19,
};

export function createShipState(sector) {
  const startRadius = 610;
  const startAngle = -0.84;
  const tangent = startAngle + Math.PI / 2;
  return {
    x: Math.cos(startAngle) * startRadius, y: Math.sin(startAngle) * startRadius,
    vx: Math.cos(tangent) * 62, vy: Math.sin(tangent) * 62,
    angle: tangent - 0.12, angularVel: 0,
    fuel: BASE_SHIP_CONFIG.maxFuel, maxFuel: BASE_SHIP_CONFIG.maxFuel,
    hull: BASE_SHIP_CONFIG.maxHull, maxHull: BASE_SHIP_CONFIG.maxHull,
    cycles: 0, thrusting: 0, braking: 0, turnDir: 0,
    skimmingBodyId: null, hazardLevel: 0, hazardSource: null,
    fuelSpentTotal: 0, fuelHarvestedTotal: 0, distanceTraveled: 0,
    waypointBodyId: null, waypointPos: null,
    trail: [], rcsPuffs: [], exhaustSparks: [],
  };
}

export function computeShipCapabilities(upgrades = []) {
  const has = (id) => upgrades.includes(id);
  return {
    scanRadius: has('pulse_scanner') ? 980 : 520,
    skimMultiplier: has('cryo_scoop') ? 2.25 : 1.0,
    passiveSolarTrickle: has('cryo_scoop') ? 0.55 : 0,
    hazardDamageScale: has('thermal_plating') ? 0.35 : 1.0,
    retroFuelScale: has('gravity_brake') ? 0.45 : 1.0,
    retroPowerScale: has('gravity_brake') ? 1.45 : 1.0,
    thrustFuelScale: has('gravity_brake') ? 0.85 : 1.0,
  };
}

export function computeGravityAcceleration(x, y, sector) {
  let ax = 0;
  let ay = 0;
  for (const body of [sector.star, ...sector.bodies]) {
    const dx = body.x - x;
    const dy = body.y - y;
    const distSq = dx * dx + dy * dy;
    const maxR = body.gravityRadius ?? 220;
    if (distSq > maxR * maxR * 1.9) continue;
    const dist = Math.sqrt(distSq + BASE_SHIP_CONFIG.softeningSq);
    const pull = body.mass / (dist * dist * dist);
    const edge = Math.sqrt(distSq) / maxR;
    const falloff = edge <= 1 ? 1 : Math.max(0, 1 - (edge - 1) / 0.38);
    ax += dx * pull * falloff;
    ay += dy * pull * falloff;
  }
  return { ax, ay };
}

export function predictTrajectory(ship, sector, steps = 84, dtStep = 0.085) {
  const points = [];
  let px = ship.x, py = ship.y, vx = ship.vx, vy = ship.vy;
  const damp = Math.exp(-BASE_SHIP_CONFIG.drag * dtStep);
  const starLimitSq = (sector.star.radius + 8) ** 2;

  for (let i = 0; i < steps; i++) {
    const { ax, ay } = computeGravityAcceleration(px, py, sector);
    vx = (vx + ax * dtStep) * damp;
    vy = (vy + ay * dtStep) * damp;
    px += vx * dtStep;
    py += vy * dtStep;
    points.push({ x: px, y: py, t: (i + 1) * dtStep });
    if (px * px + py * py < starLimitSq) break;
  }
  return points;
}

export function computeFuelRangeRadius(ship, upgrades = []) {
  const caps = computeShipCapabilities(upgrades);
  return 260 + Math.max(0, ship.fuel / ship.maxFuel) * 1480 * (caps.thrustFuelScale < 1 ? 1.18 : 1.0);
}

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function burnFuel(ship, cost) {
  const applied = Math.min(ship.fuel, cost);
  ship.fuel = Math.max(0, ship.fuel - applied);
  ship.fuelSpentTotal += applied;
  return cost > 0 ? applied / cost : 0;
}

export function stepShipPhysics(ship, sector, controls, upgrades, dt) {
  const cfg = BASE_SHIP_CONFIG;
  const caps = computeShipCapabilities(upgrades);
  const events = { skimming: false, hazardHit: false, thrustActive: false, outOfFuel: false };

  ship.cycles = Math.min(sector.maxCycles, ship.cycles + cfg.cycleRate * dt);

  let turnInput = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
  if (turnInput === 0 && controls.aimAngle !== null && controls.mouseSteer) {
    const diff = normalizeAngle(controls.aimAngle - ship.angle);
    if (Math.abs(diff) > 0.05) turnInput = Math.max(-1, Math.min(1, diff * 3.5));
  }
  ship.turnDir = turnInput;
  ship.angle = normalizeAngle(ship.angle + turnInput * cfg.turnRate * dt);

  let ax = 0, ay = 0;
  ship.thrusting = 0;
  ship.braking = 0;

  if (controls.thrust && ship.fuel > 0.05) {
    const ratio = burnFuel(ship, cfg.fuelBurnPerSec * caps.thrustFuelScale * dt);
    ax += Math.cos(ship.angle) * cfg.thrustAccel * ratio;
    ay += Math.sin(ship.angle) * cfg.thrustAccel * ratio;
    ship.thrusting = ratio;
    events.thrustActive = ratio > 0.1;
  } else if (controls.thrust) {
    events.outOfFuel = true;
  }

  if (controls.brake && ship.fuel > 0.05) {
    const spd = Math.hypot(ship.vx, ship.vy);
    if (spd > 2) {
      const ratio = burnFuel(ship, cfg.retroBurnPerSec * caps.retroFuelScale * dt);
      const decel = cfg.retroAccel * caps.retroPowerScale * ratio;
      ax -= (ship.vx / spd) * decel;
      ay -= (ship.vy / spd) * decel;
      ship.braking = ratio;
      events.thrustActive = true;
    }
  }

  const grav = computeGravityAcceleration(ship.x, ship.y, sector);
  const damp = Math.exp(-cfg.drag * dt);
  ship.vx = (ship.vx + (ax + grav.ax) * dt) * damp;
  ship.vy = (ship.vy + (ay + grav.ay) * dt) * damp;

  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > cfg.maxSpeed) {
    ship.vx *= cfg.maxSpeed / speed;
    ship.vy *= cfg.maxSpeed / speed;
  }

  const prevX = ship.x, prevY = ship.y;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.distanceTraveled += Math.hypot(ship.x - prevX, ship.y - prevY);

  // Soft outer boundary reflection
  const radialDist = Math.hypot(ship.x, ship.y);
  const maxBound = sector.radius + 170;
  if (radialDist > maxBound) {
    const nx = ship.x / radialDist, ny = ship.y / radialDist;
    ship.x = nx * maxBound;
    ship.y = ny * maxBound;
    const rv = ship.vx * nx + ship.vy * ny;
    if (rv > 0) { ship.vx -= nx * rv * 1.35; ship.vy -= ny * rv * 1.35; }
  }

  ship.skimmingBodyId = null;
  ship.hazardLevel = 0;
  ship.hazardSource = null;

  const starDist = Math.hypot(ship.x, ship.y);
  if (starDist < sector.star.hazardRadius) {
    const intensity = Math.max(0, 1 - (starDist - sector.star.radius) / (sector.star.hazardRadius - sector.star.radius));
    ship.hazardLevel = Math.max(ship.hazardLevel, intensity);
    ship.hazardSource = sector.star.name;
    ship.hull = Math.max(0, ship.hull - (16 * intensity + 3) * caps.hazardDamageScale * dt);
    events.hazardHit = true;
  }
  if (starDist < sector.star.radius + 16) {
    const nx = ship.x / (starDist || 1), ny = ship.y / (starDist || 1);
    ship.x = nx * (sector.star.radius + 16);
    ship.y = ny * (sector.star.radius + 16);
    ship.vx = nx * 90;
    ship.vy = ny * 90;
    ship.hull = Math.max(0, ship.hull - 12 * caps.hazardDamageScale);
    events.hazardHit = true;
  }

  for (const body of sector.bodies) {
    const dx = ship.x - body.x, dy = ship.y - body.y;
    const dist = Math.hypot(dx, dy);
    const minSurface = body.radius + 13;

    if (dist < minSurface) {
      const nx = dx / (dist || 1), ny = dy / (dist || 1);
      ship.x = body.x + nx * minSurface;
      ship.y = body.y + ny * minSurface;
      const vn = ship.vx * nx + ship.vy * ny;
      if (vn < 0) {
        ship.vx -= 1.5 * vn * nx;
        ship.vy -= 1.5 * vn * ny;
        if (Math.abs(vn) > 38) {
          ship.hull = Math.max(0, ship.hull - Math.min(14, (Math.abs(vn) - 35) * 0.15) * caps.hazardDamageScale);
          events.hazardHit = true;
        }
      }
    }

    if (body.hazardRadius > 0 && dist < body.hazardRadius) {
      const ratio = Math.max(0, 1 - (dist - body.radius) / Math.max(1, body.hazardRadius - body.radius));
      ship.hazardLevel = Math.max(ship.hazardLevel, ratio * 0.75);
      ship.hazardSource = body.name;
      ship.hull = Math.max(0, ship.hull - (7.5 * ratio + 1.2) * caps.hazardDamageScale * dt);
      events.hazardHit = true;
    }

    if (body.fuelSource && body.skimRadius && dist < body.skimRadius && ship.fuel < ship.maxFuel) {
      const gained = Math.min(ship.maxFuel - ship.fuel, (body.fuelRate ?? 16) * caps.skimMultiplier * (controls.interact ? 1.55 : 0.85) * dt);
      ship.fuel += gained;
      ship.fuelHarvestedTotal += gained;
      ship.skimmingBodyId = body.id;
      events.skimming = true;
    }
  }

  if (caps.passiveSolarTrickle > 0 && starDist > sector.star.hazardRadius && starDist < 950 && ship.fuel < ship.maxFuel) {
    const trickle = Math.min(ship.maxFuel - ship.fuel, caps.passiveSolarTrickle * dt);
    ship.fuel += trickle;
    ship.fuelHarvestedTotal += trickle;
  }

  const last = ship.trail[ship.trail.length - 1];
  if (!last || Math.hypot(ship.x - last.x, ship.y - last.y) > 7) {
    ship.trail.push({ x: ship.x, y: ship.y, thrusting: ship.thrusting > 0.1 });
    if (ship.trail.length > 72) ship.trail.shift();
  }
  return events;
}
