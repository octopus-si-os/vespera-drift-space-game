// Newtonian thrust, gravity wells, fuel skimming, hazard heating, and trajectory prediction

export const BASE_SHIP_CONFIG = {
  maxFuel: 100,
  maxHull: 100,
  thrustAccel: 215,
  retroAccel: 145,
  turnRate: 3.1,
  fuelBurnPerSec: 6.4,
  retroBurnPerSec: 4.8,
  maxSpeed: 390,
  drag: 0.045,
  softeningSq: 3800,
  cycleRate: 0.19,
};

/**
 * Creates the initial state of the survey cutter ISV Meridian-IV in stable inner-mid orbit.
 */
export function createShipState(sector) {
  const startRadius = 610;
  const startAngle = -0.84;
  const x = Math.cos(startAngle) * startRadius;
  const y = Math.sin(startAngle) * startRadius;
  // Counter-clockwise orbital tangent velocity so the player feels real orbital drift immediately
  const tangentAngle = startAngle + Math.PI / 2;
  const orbitalSpeed = 62;
  return {
    x,
    y,
    vx: Math.cos(tangentAngle) * orbitalSpeed,
    vy: Math.sin(tangentAngle) * orbitalSpeed,
    angle: tangentAngle - 0.12,
    angularVel: 0,
    fuel: BASE_SHIP_CONFIG.maxFuel,
    maxFuel: BASE_SHIP_CONFIG.maxFuel,
    hull: BASE_SHIP_CONFIG.maxHull,
    maxHull: BASE_SHIP_CONFIG.maxHull,
    cycles: 0,
    thrusting: 0,
    braking: 0,
    turnDir: 0,
    skimmingBodyId: null,
    hazardLevel: 0,
    hazardSource: null,
    fuelSpentTotal: 0,
    fuelHarvestedTotal: 0,
    distanceTraveled: 0,
    waypointBodyId: null,
    waypointPos: null,
    trail: [],
    rcsPuffs: [],
    exhaustSparks: [],
  };
}

/**
 * Computes effective ship stats modified by installed field upgrades.
 */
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

/**
 * Sums inverse-square softened gravitational acceleration from the star and planetary bodies.
 */
export function computeGravityAcceleration(x, y, sector) {
  let ax = 0;
  let ay = 0;

  const bodies = [sector.star, ...sector.bodies];
  for (const body of bodies) {
    const dx = body.x - x;
    const dy = body.y - y;
    const distSq = dx * dx + dy * dy;
    const maxR = body.gravityRadius ?? 220;
    if (distSq > maxR * maxR * 1.9) continue;
    const dist = Math.sqrt(distSq + BASE_SHIP_CONFIG.softeningSq);
    const pull = body.mass / (dist * dist * dist);
    // Smooth outer falloff outside gravityRadius so distant wells don't create noisy drift
    const edgeRatio = Math.sqrt(distSq) / maxR;
    const falloff = edgeRatio <= 1 ? 1 : Math.max(0, 1 - (edgeRatio - 1) / 0.38);
    ax += dx * pull * falloff;
    ay += dy * pull * falloff;
  }

  return { ax, ay };
}

/**
 * Predicts future Newtonian drift path under local gravity wells (used for diegetic arc + chart).
 */
export function predictTrajectory(ship, sector, steps = 84, dtStep = 0.085) {
  const points = [];
  let px = ship.x;
  let py = ship.y;
  let vx = ship.vx;
  let vy = ship.vy;

  for (let i = 0; i < steps; i++) {
    const { ax, ay } = computeGravityAcceleration(px, py, sector);
    vx += ax * dtStep;
    vy += ay * dtStep;
    const damp = Math.exp(-BASE_SHIP_CONFIG.drag * dtStep);
    vx *= damp;
    vy *= damp;
    px += vx * dtStep;
    py += vy * dtStep;
    points.push({ x: px, y: py, t: (i + 1) * dtStep });
    if (px * px + py * py < (sector.star.radius + 8) ** 2) break;
  }
  return points;
}

/**
 * Estimates maximum navigable range radius from current remaining Fuel Δv.
 */
export function computeFuelRangeRadius(ship, upgrades = []) {
  const caps = computeShipCapabilities(upgrades);
  const fuelRatio = Math.max(0, ship.fuel / ship.maxFuel);
  const bonus = caps.thrustFuelScale < 1 ? 1.18 : 1.0;
  return 260 + fuelRatio * 1480 * bonus;
}

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Steps Newtonian ship physics, fuel consumption, atmospheric skimming, and thermal hazards.
 */
export function stepShipPhysics(ship, sector, controls, upgrades, dt) {
  const caps = computeShipCapabilities(upgrades);
  const events = {
    skimming: false,
    hazardHit: false,
    thrustActive: false,
    outOfFuel: false,
  };

  ship.cycles = Math.min(sector.maxCycles, ship.cycles + BASE_SHIP_CONFIG.cycleRate * dt);

  // Turning (manual A/D or mouse assist when aiming)
  let turnInput = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
  if (turnInput === 0 && controls.aimAngle !== null && controls.mouseSteer) {
    const diff = normalizeAngle(controls.aimAngle - ship.angle);
    if (Math.abs(diff) > 0.05) {
      turnInput = Math.max(-1, Math.min(1, diff * 3.5));
    }
  }
  ship.turnDir = turnInput;
  ship.angle = normalizeAngle(ship.angle + turnInput * BASE_SHIP_CONFIG.turnRate * dt);

  // Main thruster and retro-brake
  let ax = 0;
  let ay = 0;
  ship.thrusting = 0;
  ship.braking = 0;

  if (controls.thrust && ship.fuel > 0.05) {
    const fuelCost = BASE_SHIP_CONFIG.fuelBurnPerSec * caps.thrustFuelScale * dt;
    const applied = Math.min(ship.fuel, fuelCost);
    const ratio = fuelCost > 0 ? applied / fuelCost : 0;
    ship.fuel = Math.max(0, ship.fuel - applied);
    ship.fuelSpentTotal += applied;
    ax += Math.cos(ship.angle) * BASE_SHIP_CONFIG.thrustAccel * ratio;
    ay += Math.sin(ship.angle) * BASE_SHIP_CONFIG.thrustAccel * ratio;
    ship.thrusting = ratio;
    events.thrustActive = ratio > 0.1;
  } else if (controls.thrust && ship.fuel <= 0.05) {
    events.outOfFuel = true;
  }

  if (controls.brake && ship.fuel > 0.05) {
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 2) {
      const fuelCost = BASE_SHIP_CONFIG.retroBurnPerSec * caps.retroFuelScale * dt;
      const applied = Math.min(ship.fuel, fuelCost);
      const ratio = fuelCost > 0 ? applied / fuelCost : 0;
      ship.fuel = Math.max(0, ship.fuel - applied);
      ship.fuelSpentTotal += applied;
      const decel = BASE_SHIP_CONFIG.retroAccel * caps.retroPowerScale * ratio;
      ax -= (ship.vx / speed) * decel;
      ay -= (ship.vy / speed) * decel;
      ship.braking = ratio;
      events.thrustActive = true;
    }
  }

  // Gravity wells
  const grav = computeGravityAcceleration(ship.x, ship.y, sector);
  ax += grav.ax;
  ay += grav.ay;

  // Integrate velocity + light space-dust damping
  ship.vx += ax * dt;
  ship.vy += ay * dt;
  const damp = Math.exp(-BASE_SHIP_CONFIG.drag * dt);
  ship.vx *= damp;
  ship.vy *= damp;

  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > BASE_SHIP_CONFIG.maxSpeed) {
    const scale = BASE_SHIP_CONFIG.maxSpeed / speed;
    ship.vx *= scale;
    ship.vy *= scale;
  }

  const prevX = ship.x;
  const prevY = ship.y;
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.distanceTraveled += Math.hypot(ship.x - prevX, ship.y - prevY);

  // Soft outer-sector boundary bounce back toward center
  const radialDist = Math.hypot(ship.x, ship.y);
  const maxBound = sector.radius + 170;
  if (radialDist > maxBound) {
    const nx = ship.x / radialDist;
    const ny = ship.y / radialDist;
    ship.x = nx * maxBound;
    ship.y = ny * maxBound;
    const radialVel = ship.vx * nx + ship.vy * ny;
    if (radialVel > 0) {
      ship.vx -= nx * radialVel * 1.35;
      ship.vy -= ny * radialVel * 1.35;
    }
  }

  // Collision repulsion + thermal hazards + fuel skimming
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
    const nx = ship.x / (starDist || 1);
    const ny = ship.y / (starDist || 1);
    ship.x = nx * (sector.star.radius + 16);
    ship.y = ny * (sector.star.radius + 16);
    ship.vx = nx * 90;
    ship.vy = ny * 90;
    ship.hull = Math.max(0, ship.hull - 12 * caps.hazardDamageScale);
    events.hazardHit = true;
  }

  for (const body of sector.bodies) {
    const dx = ship.x - body.x;
    const dy = ship.y - body.y;
    const dist = Math.hypot(dx, dy);
    const minSurface = body.radius + 13;

    if (dist < minSurface) {
      const nx = dx / (dist || 1);
      const ny = dy / (dist || 1);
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

    // Gas-giant atmospheric skimming or cryo-comet fuel harvest
    if (body.fuelSource && body.skimRadius && dist < body.skimRadius && ship.fuel < ship.maxFuel) {
      const activeBoost = controls.interact ? 1.55 : 0.85;
      const gained = (body.fuelRate ?? 16) * caps.skimMultiplier * activeBoost * dt;
      const actualGain = Math.min(ship.maxFuel - ship.fuel, gained);
      ship.fuel += actualGain;
      ship.fuelHarvestedTotal += actualGain;
      ship.skimmingBodyId = body.id;
      events.skimming = true;
    }
  }

  // Passive solar collector trickle when Cryo-Fuel Scoop is installed and safely outside corona
  if (caps.passiveSolarTrickle > 0 && starDist > sector.star.hazardRadius && starDist < 950 && ship.fuel < ship.maxFuel) {
    const trickle = caps.passiveSolarTrickle * dt;
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + trickle);
    ship.fuelHarvestedTotal += trickle;
  }

  // Record breadcrumb trail for crisp orbital wake visuals
  if (ship.trail.length === 0 || Math.hypot(ship.x - ship.trail[ship.trail.length - 1].x, ship.y - ship.trail[ship.trail.length - 1].y) > 7) {
    ship.trail.push({ x: ship.x, y: ship.y, thrusting: ship.thrusting > 0.1 });
    if (ship.trail.length > 72) ship.trail.shift();
  }

  return events;
}
