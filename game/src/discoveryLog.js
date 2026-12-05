// Discovery log, ship upgrade catalog, route unlocks, and expedition debrief scoring

import { findBodyById } from './sectorGenerator.js';

export const UPGRADE_CATALOG = [
  {
    id: 'pulse_scanner',
    name: 'Long-Range Pulse Scanner',
    shortName: 'PULSE SCANNER MK-II',
    description: 'Doubles spectral scan radius (980m) & exposes cloaked outer-rim anomalies.',
    tag: 'SCAN x1.9',
  },
  {
    id: 'cryo_scoop',
    name: 'Cryo-Fuel Scoop',
    shortName: 'CRYO-FUEL SCOOP',
    description: '2.25x fuel harvest from gas giants & comets + passive solar trickle.',
    tag: 'FUEL x2.25',
  },
  {
    id: 'thermal_plating',
    name: 'Thermal Hull Plating',
    shortName: 'THERMAL PLATING',
    description: '-65% corona & atmospheric heat damage and +25 immediate hull repair.',
    tag: 'HEAT -65%',
  },
  {
    id: 'gravity_brake',
    name: 'Gravity Brake Thrusters',
    shortName: 'GRAVITY BRAKE',
    description: 'Cuts retro-burn fuel cost by 55% and sharpens orbital capture control.',
    tag: 'ΔV -55%',
  },
];

export function createExpeditionLog() {
  return {
    entries: [],
    coresCollected: 0,
    worldsCharted: 0,
    anomaliesDecoded: 0,
    upgradesInstalled: [],
    pendingUpgradeOffer: null,
    activeCard: null,
    activeCardTimer: 0,
    riftGateActivated: false,
    expeditionEnded: false,
    endReason: null,
  };
}

/**
 * Picks up to 3 unowned field upgrades to present when a major discovery unlocks upgrades.
 */
export function buildUpgradeOffer(log) {
  const remaining = UPGRADE_CATALOG.filter((u) => !log.upgradesInstalled.includes(u.id));
  return remaining.slice(0, 3);
}

/**
 * Records a completed planetary or anomaly survey, awards Data Cores, fuel bonuses, and unlocks routes.
 */
export function recordDiscovery(log, ship, sector, body) {
  if (!body) return null;

  const alreadyLogged = log.entries.some((e) => e.id === body.id);
  if (alreadyLogged) return null;

  log.coresCollected += body.coresReward || 0;
  log.worldsCharted += 1;
  if (body.anomaly) {
    log.anomaliesDecoded += 1;
  }

  if (body.fuelBonus > 0) {
    const added = Math.min(ship.maxFuel - ship.fuel, body.fuelBonus);
    ship.fuel += added;
    ship.fuelHarvestedTotal += added;
  }

  let revealedName = null;
  if (body.revealsId) {
    const revealedBody = findBodyById(sector, body.revealsId);
    if (revealedBody && !revealedBody.revealed) {
      revealedBody.revealed = true;
      revealedBody.pingPulse = 1.0;
      revealedName = revealedBody.name;
    }
  }

  // Decoding 2+ anomalies also reveals the Outer Rift Jump Gate if still cloaked
  if (log.anomaliesDecoded >= 2) {
    const gate = findBodyById(sector, 'rift-gate');
    if (gate && !gate.revealed) {
      gate.revealed = true;
      gate.pingPulse = 1.0;
      revealedName = gate.name;
    }
  }

  const entry = {
    id: body.id,
    name: body.name,
    subtitle: body.subtitle,
    kind: body.kind,
    anomaly: Boolean(body.anomaly),
    fuelSource: Boolean(body.fuelSource),
    cycle: Number(ship.cycles.toFixed(1)),
    tag: body.logTag || `+${body.coresReward} CORE`,
    summary: body.logSummary || body.subtitle,
  };
  log.entries.unshift(entry);

  // Offer a field upgrade on every 2nd discovery or any relic anomaly
  const shouldOfferUpgrade =
    (body.grantsUpgradeChoice || log.worldsCharted === 2 || log.worldsCharted === 5) &&
    log.upgradesInstalled.length < UPGRADE_CATALOG.length;

  const choices = shouldOfferUpgrade ? buildUpgradeOffer(log) : [];
  log.pendingUpgradeOffer = choices.length > 0 ? choices : null;

  const metaPills = [`+${body.coresReward} DATA CORE${body.coresReward > 1 ? 'S' : ''}`];
  if (body.fuelBonus > 0) metaPills.push(`+${body.fuelBonus}% FUEL ΔV`);
  if (revealedName) metaPills.push(`REVEALED: ${revealedName.toUpperCase()}`);

  log.activeCard = {
    kicker: body.anomaly ? 'ANOMALY DECODED • UPGRADE UNLOCKED' : 'SITE CHARTED',
    title: `${body.name} — ${body.subtitle}`,
    body: body.cardBody || body.logSummary,
    metaPills,
    choices,
    featuredUpgradeId: choices[0]?.id ?? null,
  };
  log.activeCardTimer = choices.length > 0 ? 18 : 8.5;

  if (body.isJumpGate && log.coresCollected >= (body.requiredCoresToActivate ?? 4)) {
    log.riftGateActivated = true;
  }

  return entry;
}

/**
 * Allows returning to a previously surveyed Outer Rift Jump Gate once enough Data Cores are held.
 */
export function checkJumpGateActivation(log, ship, sector) {
  if (log.riftGateActivated || log.expeditionEnded) return false;
  const gate = findBodyById(sector, 'rift-gate');
  if (!gate || !gate.surveyed) return false;
  const required = gate.requiredCoresToActivate ?? 4;
  if (log.coresCollected < required) return false;
  const dist = Math.hypot(ship.x - gate.x, ship.y - gate.y);
  if (dist <= gate.surveyRadius) {
    log.riftGateActivated = true;
    return true;
  }
  return false;
}
/**
 * Installs a chosen field upgrade and applies immediate hull/fuel side effects.
 */
export function applyUpgrade(log, ship, upgradeId) {
  const spec = UPGRADE_CATALOG.find((u) => u.id === upgradeId);
  if (!spec) return null;
  if (log.upgradesInstalled.includes(spec.id)) return null;

  log.upgradesInstalled.push(spec.id);
  if (spec.id === 'thermal_plating') {
    ship.hull = Math.min(ship.maxHull, ship.hull + 25);
  }
  if (spec.id === 'cryo_scoop') {
    ship.fuel = Math.min(ship.maxFuel, ship.fuel + 12);
  }

  log.pendingUpgradeOffer = null;
  if (log.activeCard) {
    log.activeCard.choices = [];
    log.activeCard.kicker = 'SHIP UPGRADE INSTALLED';
    log.activeCard.metaPills = [...log.activeCard.metaPills, `INSTALLED: ${spec.shortName}`];
    log.activeCardTimer = 4.2;
  }
  return spec;
}

/**
 * Evaluates win/loss expedition completion conditions.
 */
export function evaluateExpeditionStatus(log, ship, sector) {
  if (log.expeditionEnded) return log.endReason;

  if (log.riftGateActivated) {
    log.expeditionEnded = true;
    log.endReason = 'rift_victory';
    return log.endReason;
  }

  if (log.worldsCharted >= sector.bodies.length) {
    log.expeditionEnded = true;
    log.endReason = 'full_chart';
    return log.endReason;
  }

  if (ship.hull <= 0) {
    log.expeditionEnded = true;
    log.endReason = 'hull_breach';
    return log.endReason;
  }

  if (ship.cycles >= sector.maxCycles) {
    log.expeditionEnded = true;
    log.endReason = 'cycles_elapsed';
    return log.endReason;
  }

  if (ship.fuel <= 0.05 && Math.hypot(ship.vx, ship.vy) < 4) {
    log.expeditionEnded = true;
    log.endReason = 'fuel_exhausted';
    return log.endReason;
  }

  return null;
}

/**
 * Builds structured Cartographer's Dossier debrief metrics & rank.
 */
export function buildDebriefSummary(log, ship, sector) {
  const totalBodies = sector.bodies.length;
  const totalAnomalies = sector.bodies.filter((b) => b.anomaly).length;
  const efficiencyBase = Math.max(0, Math.min(100, Math.round(52 + ship.fuel * 0.42 + ship.fuelHarvestedTotal * 0.35 - ship.cycles * 0.45)));

  const score =
    log.worldsCharted * 120 +
    log.coresCollected * 90 +
    log.anomaliesDecoded * 160 +
    log.upgradesInstalled.length * 80 +
    (log.riftGateActivated ? 350 : 0) +
    Math.round(ship.fuel * 2);

  let rank = 'DRIFT SCOUT';
  if (score >= 1850) rank = 'ASTRALIS MASTER';
  else if (score >= 1350) rank = 'SECTOR CARTOGRAPHER';
  else if (score >= 850) rank = 'RIM NAVIGATOR';

  let title = 'EXPEDITION CONCLUDED';
  let verdict = 'Telemetry archived. Launch a fresh sector to push deeper into the outer rim.';
  if (log.endReason === 'rift_victory') {
    title = 'OUTER RIFT GATE IGNITED';
    verdict = 'ISV Meridian-IV stabilized the precursor transit aperture and transmitted a complete high-value chart of Cinder Reach.';
  } else if (log.endReason === 'full_chart') {
    title = 'CINDER REACH FULLY CHARTED';
    verdict = 'Every major world, derelict relay, and precursor anomaly in the sector has been surveyed and logged.';
  } else if (log.endReason === 'hull_breach') {
    title = 'EMERGENCY BEACON EJECTED';
    verdict = 'Thermal stress breached the cutter hull, but the armored discovery core transmitted all logged findings safely.';
  } else if (log.endReason === 'cycles_elapsed') {
    title = 'EXPEDITION WINDOW CLOSED';
    verdict = 'Your 30-cycle transit window closed on schedule; all charted worlds and decoded cores were relayed to fleet command.';
  } else if (log.endReason === 'fuel_exhausted') {
    title = 'DELTA-V DEPLETED IN DRIFT';
    verdict = 'Propellant tanks ran dry in deep space. Tip: skim Aurelia-V’s rings or Kestrel-7’s cryo-plume to refuel mid-voyage.';
  }

  const installedUpgradeSpecs = log.upgradesInstalled
    .map((id) => UPGRADE_CATALOG.find((u) => u.id === id))
    .filter(Boolean);

  return {
    title,
    rank,
    score,
    verdict,
    chartedText: `${log.worldsCharted} / ${totalBodies}`,
    anomaliesText: `${log.anomaliesDecoded} / ${totalAnomalies}`,
    coresText: `${log.coresCollected} / ${sector.totalCoresPossible}`,
    efficiencyText: `${efficiencyBase}%`,
    cyclesText: `${ship.cycles.toFixed(1)} / ${sector.maxCycles}`,
    installedUpgrades: installedUpgradeSpecs,
    entries: [...log.entries],
  };
}
