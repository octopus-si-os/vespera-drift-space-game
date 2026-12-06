// Discovery log, ship upgrade catalog, surface core sampling, and expedition debrief scoring

import { findBodyById } from './sectorGenerator.js';

export const UPGRADE_CATALOG = [
  { id: 'cryo_scoop', name: 'Cryo-Fuel Scoop', shortName: 'CRYO-FUEL SCOOP', description: '2.25x gas-giant & comet fuel harvest + passive solar recharge.', tag: 'FUEL x2.25' },
  { id: 'gravity_brake', name: 'Gravity Brake', shortName: 'GRAVITY BRAKE', description: '-55% retro-burn ΔV cost & sharper slingshot orbital capture.', tag: 'ΔV -55%' },
  { id: 'pulse_scanner', name: 'Deep-Rim Scanner', shortName: 'DEEP-RIM SCANNER', description: 'Doubles spectral scan radius (980m) & exposes cloaked outer anomalies.', tag: 'SCAN x1.9' },
  { id: 'thermal_plating', name: 'Thermal Hull Plating', shortName: 'THERMAL PLATING', description: '-65% corona & volcanic surface heat damage +25 hull repair.', tag: 'HEAT -65%' },
];

export function createExpeditionLog() {
  return {
    entries: [], coresCollected: 0, worldsCharted: 0, anomaliesDecoded: 0, surfaceSamples: 0,
    upgradesInstalled: [], pendingUpgradeOffer: null, activeCard: null, activeCardTimer: 0,
    riftGateActivated: false, expeditionEnded: false, endReason: null,
  };
}

export function buildUpgradeOffer(log) {
  return UPGRADE_CATALOG.filter((u) => !log.upgradesInstalled.includes(u.id)).slice(0, 3);
}

function revealBody(sector, id) {
  const b = findBodyById(sector, id);
  if (!b || b.revealed) return null;
  b.revealed = true;
  b.pingPulse = 1.0;
  return b.name;
}

export function recordDiscovery(log, ship, sector, body) {
  if (!body || log.entries.some((e) => e.id === body.id)) return null;

  log.coresCollected += body.coresReward || 0;
  log.worldsCharted += 1;
  if (body.anomaly) log.anomaliesDecoded += 1;
  if (body.fuelBonus > 0) {
    const added = Math.min(ship.maxFuel - ship.fuel, body.fuelBonus);
    ship.fuel += added;
    ship.fuelHarvestedTotal += added;
  }

  let revealedName = body.revealsId ? revealBody(sector, body.revealsId) : null;
  if (log.anomaliesDecoded >= 2) revealedName = revealBody(sector, 'rift-gate') || revealedName;

  const entry = {
    id: body.id, name: body.name, subtitle: body.subtitle, kind: body.kind,
    anomaly: Boolean(body.anomaly), fuelSource: Boolean(body.fuelSource), surface: false,
    cycle: Number(ship.cycles.toFixed(1)),
    tag: body.logTag || `+${body.coresReward} CORE`,
    summary: body.logSummary || body.subtitle,
  };
  log.entries.unshift(entry);

  const canOffer = (body.grantsUpgradeChoice || log.worldsCharted === 2 || log.worldsCharted === 5) && log.upgradesInstalled.length < UPGRADE_CATALOG.length;
  const choices = canOffer ? buildUpgradeOffer(log) : [];
  log.pendingUpgradeOffer = choices.length ? choices : null;

  const metaPills = [`+${body.coresReward} DATA CORE${body.coresReward > 1 ? 'S' : ''}`];
  if (body.fuelBonus > 0) metaPills.push(`+${body.fuelBonus}% FUEL ΔV`);
  if (body.landable) metaPills.push('ROVER LANDING [L]');
  if (revealedName) metaPills.push(`REVEALED: ${revealedName.toUpperCase()}`);

  log.activeCard = {
    kicker: body.anomaly ? 'ANOMALY DECODED • UPGRADE UNLOCKED' : 'SITE CHARTED',
    title: `${body.name} — ${body.subtitle}`,
    body: body.cardBody || body.logSummary,
    metaPills, choices, featuredUpgradeId: choices[0]?.id ?? null,
  };
  log.activeCardTimer = choices.length ? 18 : 8.5;

  if (body.isJumpGate && log.coresCollected >= (body.requiredCoresToActivate ?? 4)) log.riftGateActivated = true;
  return entry;
}

export function recordSurfaceSample(log, ship, surface, site) {
  if (!site || log.entries.some((e) => e.id === site.id)) return null;

  log.coresCollected += 1;
  log.surfaceSamples += 1;
  const addedFuel = Math.min(ship.maxFuel - ship.fuel, 10);
  ship.fuel += addedFuel;
  ship.fuelHarvestedTotal += addedFuel;

  const entry = {
    id: site.id, name: `${surface.bodyName}: ${site.name}`, subtitle: 'Surface Rover Core Sample',
    kind: 'surface_sample', anomaly: false, fuelSource: false, surface: true,
    cycle: Number(ship.cycles.toFixed(1)),
    tag: site.rewardTag || '+1 CORE • SURFACE DRILL',
    summary: site.summary,
  };
  log.entries.unshift(entry);

  const offer = log.surfaceSamples === 2 ? buildUpgradeOffer(log) : [];
  if (offer.length) {
    log.pendingUpgradeOffer = offer;
    log.activeCard = {
      kicker: 'SURFACE CORE DECODED • FIELD UPGRADE',
      title: `${surface.bodyName} — ${site.name}`,
      body: site.summary,
      metaPills: ['+1 DATA CORE', '+10% SHIP ΔV', 'SURFACE SAMPLE'],
      choices: offer, featuredUpgradeId: offer[0]?.id ?? null,
    };
    log.activeCardTimer = 16;
  }
  return entry;
}

export function checkJumpGateActivation(log, ship, sector) {
  if (log.riftGateActivated || log.expeditionEnded) return false;
  const gate = findBodyById(sector, 'rift-gate');
  if (!gate || !gate.surveyed || log.coresCollected < (gate.requiredCoresToActivate ?? 4)) return false;
  if (Math.hypot(ship.x - gate.x, ship.y - gate.y) <= gate.surveyRadius) {
    log.riftGateActivated = true;
    return true;
  }
  return false;
}

export function applyUpgrade(log, ship, upgradeId) {
  const spec = UPGRADE_CATALOG.find((u) => u.id === upgradeId);
  if (!spec || log.upgradesInstalled.includes(spec.id)) return null;

  log.upgradesInstalled.push(spec.id);
  if (spec.id === 'thermal_plating') ship.hull = Math.min(ship.maxHull, ship.hull + 25);
  if (spec.id === 'cryo_scoop') ship.fuel = Math.min(ship.maxFuel, ship.fuel + 12);

  log.pendingUpgradeOffer = null;
  if (log.activeCard) {
    log.activeCard.choices = [];
    log.activeCard.kicker = 'SHIP UPGRADE INSTALLED';
    log.activeCard.metaPills = [...log.activeCard.metaPills, `INSTALLED: ${spec.shortName}`];
    log.activeCardTimer = 4.0;
  }
  return spec;
}

export function evaluateExpeditionStatus(log, ship, sector) {
  if (log.expeditionEnded) return log.endReason;
  const end = (reason) => ((log.expeditionEnded = true), (log.endReason = reason));
  if (log.riftGateActivated) return end('rift_victory');
  if (log.worldsCharted >= sector.bodies.length) return end('full_chart');
  if (ship.hull <= 0) return end('hull_breach');
  if (ship.cycles >= sector.maxCycles) return end('cycles_elapsed');
  if (ship.fuel <= 0.05 && Math.hypot(ship.vx, ship.vy) < 4) return end('fuel_exhausted');
  return null;
}

export function buildDebriefSummary(log, ship, sector) {
  const totalAnomalies = sector.bodies.filter((b) => b.anomaly).length;
  const eff = Math.max(0, Math.min(100, Math.round(52 + ship.fuel * 0.42 + ship.fuelHarvestedTotal * 0.35 - ship.cycles * 0.45)));
  const score = log.worldsCharted * 120 + log.coresCollected * 90 + log.anomaliesDecoded * 160 + log.surfaceSamples * 140 + log.upgradesInstalled.length * 80 + (log.riftGateActivated ? 350 : 0) + Math.round(ship.fuel * 2);
  const rank = score >= 1850 ? 'ASTRALIS MASTER' : score >= 1350 ? 'SECTOR CARTOGRAPHER' : score >= 850 ? 'RIM NAVIGATOR' : 'DRIFT SCOUT';
  const titles = {
    rift_victory: ['OUTER RIFT GATE IGNITED', 'ISV Meridian-IV stabilized the precursor transit aperture and relayed full orbital and surface charts of Solis Cinder.'],
    full_chart: ['SOLIS CINDER FULLY CHARTED', 'Every major planet, derelict relay, and precursor anomaly in Solis Cinder has been surveyed and logged.'],
    hull_breach: ['EMERGENCY BEACON EJECTED', 'Thermal stress breached the cutter hull, but the armored discovery core transmitted all logged findings safely.'],
    cycles_elapsed: ['EXPEDITION WINDOW CLOSED', 'Your 30-cycle transit window closed on schedule; all charted worlds and surface samples were relayed home.'],
    fuel_exhausted: ['DELTA-V DEPLETED IN DRIFT', 'Propellant tanks ran dry. Tip: skim Aurelia-V’s rings or Kestrel-7’s cryo-plume to refuel mid-voyage.'],
  };
  const [title, verdict] = titles[log.endReason] || ['EXPEDITION CONCLUDED', 'Telemetry archived. Launch a fresh sector to explore further.'];
  return {
    title, rank, score, verdict,
    chartedText: `${log.worldsCharted} / ${sector.bodies.length}`,
    anomaliesText: `${log.anomaliesDecoded} / ${totalAnomalies}`,
    coresText: `${log.coresCollected} / ${sector.totalCoresPossible}`,
    efficiencyText: `${eff}%`,
    cyclesText: `${ship.cycles.toFixed(1)} / ${sector.maxCycles}`,
    installedUpgrades: log.upgradesInstalled.map((id) => UPGRADE_CATALOG.find((u) => u.id === id)).filter(Boolean),
    entries: [...log.entries],
  };
}
