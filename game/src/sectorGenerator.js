// Seeded procedural star-system generator for Solis Cinder — Meridian-IV Expedition

export const SECTOR_RADIUS = 1920;

export const FRONTIER_ZONES = [
  { id: 'inner', radius: 640, name: 'ZONE I: INNER CORONA', risk: 'HIGH HEAT • THERMAL CORES', color: 'rgba(255, 132, 62, 0.42)' },
  { id: 'mid', radius: 1260, name: 'ZONE II: MID BELTS', risk: 'GAS SKIM • CRYO FUEL', color: 'rgba(82, 227, 164, 0.34)' },
  { id: 'outer', radius: 1860, name: 'ZONE III: OUTER ABYSS', risk: 'PRECURSOR RELICS • RIFT GATE', color: 'rgba(182, 134, 255, 0.36)' },
];

export function createSeededRng(seed = 42) {
  let state = (Number(seed) >>> 0) || 42;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const jitter = (rng, base, spread) => base + (rng() * 2 - 1) * spread;

function buildAsteroidRing(rng, count, minR, maxR) {
  const rocks = [];
  for (let i = 0; i < count; i++) {
    const size = 2.6 + rng() * 5.2;
    const sides = 5 + Math.floor(rng() * 3);
    const vertices = [];
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const r = size * (0.68 + rng() * 0.48);
      vertices.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    rocks.push({ angle: (i / count) * Math.PI * 2 + rng() * 0.22, dist: minR + rng() * (maxR - minR), orbitSpeed: 0.015 + rng() * 0.025, shade: 0.45 + rng() * 0.4, vertices });
  }
  return rocks;
}

function buildSurfaceFeatures(rng, kind) {
  const spires = [];
  if (kind === 'relic_moon') {
    for (let i = 0; i < 6; i++) spires.push({ angle: (i / 6) * Math.PI * 2 + rng() * 0.35, height: 0.22 + rng() * 0.16 });
  }
  return { spires };
}

function makeBodySpec(id, name, subtitle, kind, overrides) {
  return {
    id, name, subtitle, kind,
    landable: false, hazardRadius: 0, surveyDuration: 2.2,
    fuelSource: false, anomaly: false, hiddenInitially: false,
    coresReward: 1, fuelBonus: 0,
    ...overrides,
  };
}

export function generateSector(seed = 42) {
  const numericSeed = Number.isFinite(Number(seed)) ? Math.floor(Number(seed)) : 42;
  const rng = createSeededRng(numericSeed);
  const sectorTwist = numericSeed === 42 ? 0 : rng() * Math.PI * 2;

  const star = {
    id: 'solis-cinder', name: 'Solis Cinder', subtitle: 'Remnant K-Class Ember Star', kind: 'star',
    x: 0, y: 0, orbitRadius: 0, orbitAngle: 0, orbitSpeed: 0,
    radius: 108, mass: 480000, gravityRadius: 680, hazardRadius: 215, surveyRadius: 0,
    discovered: true, revealed: true, surveyed: true,
    palette: { core: '#fff6d6', mid: '#ff9b38', edge: '#b52f12', corona: 'rgba(255, 138, 48, 0.34)' },
  };

  const bodySpecs = [
    makeBodySpec('pyra-1', 'Pyra-I', 'Tidal Caldera World', 'volcanic', {
      landable: true, surfaceBiome: 'volcanic', surfaceTitle: 'PYRA-I BASALT CALDERA', surfaceGravity: 1.15, surfaceHazard: 'Thermal Vents',
      orbitRadius: 430, baseAngle: -2.42, orbitSpeed: 0.011, radius: 36, mass: 42000, gravityRadius: 210, hazardRadius: 64, surveyRadius: 132,
      palette: { base: '#59261f', light: '#e87638', dark: '#18090c', accent: '#ffba4d', halo: 'rgba(255, 120, 52, 0.38)' },
      logTag: '+1 CORE • THERMAL DATA',
      logSummary: 'Magma rifts glow across Pyra-I; rover landing zone cleared on cooling caldera shelf.',
      cardBody: 'Incandescent basalt fractures split Pyra-I’s twilight crust. Press [L] in orbit to deploy the surface rover and drill geothermal cores.',
    }),
    makeBodySpec('aurelia-5', 'Aurelia-V', 'Ringed Ochre Gas Giant', 'gas_giant', {
      orbitRadius: 720, baseAngle: -0.46, orbitSpeed: 0.0062, radius: 66, mass: 155000, gravityRadius: 340, hazardRadius: 84,
      skimRadius: 188, surveyRadius: 198, surveyDuration: 2.3, ringInner: 88, ringOuter: 148, ringTilt: -0.34,
      fuelSource: true, fuelRate: 18, fuelBonus: 20,
      palette: { base: '#c7833d', light: '#f7cf86', dark: '#26170e', accent: '#5ce1e6', ringA: 'rgba(244, 206, 136, 0.62)', ringB: 'rgba(116, 214, 232, 0.42)', halo: 'rgba(245, 194, 108, 0.36)' },
      logTag: '+1 CORE • FUEL SKIM',
      logSummary: 'Ochre-turquoise storm bands allow safe ΔV skimming & outer-rim gravity slingshots.',
      cardBody: 'Aurelia-V’s banded deuterium atmosphere refills Fuel Δv on close pass and slingshots Meridian-IV toward the Outer Abyss.',
    }),
    makeBodySpec('relay-09', 'Relay-09 "Albatross"', 'Derelict Survey Beacon', 'derelict', {
      orbitRadius: 860, baseAngle: -0.14, orbitSpeed: 0.0052, radius: 25, mass: 6500, gravityRadius: 110, surveyRadius: 124, surveyDuration: 1.8,
      fuelBonus: 12, revealsId: 'vesper-3',
      palette: { base: '#8ea2bc', light: '#e4ecf7', dark: '#1d2738', accent: '#ffae42', halo: 'rgba(255, 174, 66, 0.34)' },
      logTag: '+1 CORE • BEACON CACHE',
      logSummary: 'Salvaged flight telemetry decrypted a resonant bearing toward Vesper-III.',
      cardBody: 'The cracked hull of survey buoy Albatross still broadcasts encrypted pulse logs exposing precursor resonance on Vesper-III.',
    }),
    makeBodySpec('thalassa-4', 'Thalassa-IV', 'Oceanic Ice-Shelf World', 'oceanic', {
      landable: true, surfaceBiome: 'oceanic_ice', surfaceTitle: 'THALASSA-IV GLACIAL ICE SHELF', surfaceGravity: 0.92, surfaceHazard: 'Cryo Mist',
      orbitRadius: 1020, baseAngle: 1.18, orbitSpeed: 0.0044, radius: 45, mass: 76000, gravityRadius: 245, surveyRadius: 148, fuelBonus: 8,
      palette: { base: '#1a5f96', light: '#68d8f2', dark: '#091930', accent: '#e3f9ff', halo: 'rgba(77, 226, 240, 0.42)' },
      logTag: '+1 CORE • HYDROSPHERE',
      logSummary: 'Glacial ice shelves bridge a sapphire sea; deploy rover [L] to sample cryo vents.',
      cardBody: 'Swirling cyclone decks and specular sapphire seas encircle Thalassa-IV’s equatorial ice shelves — prime rover drilling ground.',
    }),
    makeBodySpec('kestrel-7', 'Kestrel-7', 'Cryo-Plume Comet', 'comet', {
      orbitRadius: 1180, baseAngle: 2.34, orbitSpeed: 0.0074, radius: 21, mass: 9000, gravityRadius: 115,
      skimRadius: 135, surveyRadius: 135, surveyDuration: 1.7, fuelSource: true, fuelRate: 24, fuelBonus: 26,
      palette: { base: '#7adff5', light: '#ebfcff', dark: '#1c4259', accent: '#52e3a4', halo: 'rgba(122, 223, 245, 0.45)' },
      logTag: '+1 CORE • CRYO FUEL',
      logSummary: 'Ionized water-ice coma harvested cleanly for high-efficiency reaction mass.',
      cardBody: 'Kestrel-7 trails a shimmering cryo-plasma plume away from Solis Cinder — a zero-heat refueling oasis in mid-belt space.',
    }),
    makeBodySpec('vesper-3', 'Vesper-III', 'Crystalline Relic Moon', 'relic_moon', {
      landable: true, surfaceBiome: 'crystalline', surfaceTitle: 'VESPER-III CRYSTALLINE RIFT', surfaceGravity: 0.72, surfaceHazard: 'Low-G Rift',
      orbitRadius: 1370, baseAngle: -1.35, orbitSpeed: 0.0033, radius: 47, mass: 68000, gravityRadius: 235, surveyRadius: 162, surveyDuration: 2.4,
      anomaly: true, coresReward: 2, fuelBonus: 14, revealsId: 'rift-gate', grantsUpgradeChoice: true,
      palette: { base: '#383d8a', light: '#96ceff', dark: '#0f102b', accent: '#4de2f0', halo: 'rgba(98, 224, 255, 0.48)' },
      logTag: '+2 CORES • RELIC + LANDABLE',
      logSummary: 'Prism spires revealed Outer Rift Jump Gate; land rover [L] to drill crystal cores.',
      cardBody: 'Fractured indigo ice and luminous cyan spires crown Vesper-III. Press [L] to descend in the surface rover beneath Aurelia-V’s rings.',
    }),
    makeBodySpec('obsidian-vault', 'Obsidian Vault-K', 'Shattered Asteroid Sanctuary', 'asteroid_vault', {
      orbitRadius: 1560, baseAngle: 0.46, orbitSpeed: 0.0028, radius: 35, mass: 38000, gravityRadius: 190, surveyRadius: 148, surveyDuration: 2.4,
      anomaly: true, hiddenInitially: true, coresReward: 2, fuelBonus: 10, grantsUpgradeChoice: true,
      palette: { base: '#434b5c', light: '#9bb0c9', dark: '#141720', accent: '#f0be64', halo: 'rgba(240, 190, 100, 0.38)' },
      logTag: '+2 CORES • VAULT ARCHIVE',
      logSummary: 'Hidden inside a basalt ring; vault caches precursor navigation lanes & upgrades.',
      cardBody: 'Veiled behind drifting obsidian shards sits a golden archival ring charting gravity slingshots across the Outer Abyss.',
    }),
    makeBodySpec('cinder-2', 'Cinder-II', 'Sulfuric Rim Dwarf', 'dwarf', {
      landable: true, surfaceBiome: 'sulfuric_rim', surfaceTitle: 'CINDER-II RUST PLATEAU', surfaceGravity: 0.62, surfaceHazard: 'Sulfur Dust',
      orbitRadius: 1690, baseAngle: -2.92, orbitSpeed: 0.0024, radius: 31, mass: 32000, gravityRadius: 170, surveyRadius: 136, surveyDuration: 2.0,
      hiddenInitially: true, fuelBonus: 16,
      palette: { base: '#9b5a34', light: '#e8a866', dark: '#26140c', accent: '#ffd080', halo: 'rgba(232, 168, 102, 0.36)' },
      logTag: '+1 CORE • LANDABLE CACHE',
      logSummary: 'Rust plains hold sealed hydrazine cells & intact precursor drop-pods.',
      cardBody: 'An ancient survey lander rests on Cinder-II’s amber plateau. Descend with [L] to recover deep-rim core samples.',
    }),
    makeBodySpec('rift-gate', 'Outer Rift Jump Gate', 'Precursor Glass Singularity', 'jump_gate', {
      orbitRadius: 1840, baseAngle: -0.82, orbitSpeed: 0.0018, radius: 54, mass: 92000, gravityRadius: 270, surveyRadius: 180, surveyDuration: 2.6,
      anomaly: true, isJumpGate: true, hiddenInitially: true, requiredCoresToActivate: 4, coresReward: 2, grantsUpgradeChoice: true,
      palette: { base: '#2b1b59', light: '#b48bff', dark: '#090617', accent: '#4de2f0', halo: 'rgba(164, 114, 255, 0.54)' },
      logTag: 'FINAL GATE • RIFT IGNITED',
      logSummary: 'Precursor transit aperture stabilized; full Solis Cinder chart transmitted.',
      cardBody: 'A rotating violet-gold singularity gate at the rim of Solis Cinder. Bring 4+ Data Cores and configure your final field upgrade to ignite transit.',
    }),
  ];

  const bodies = bodySpecs.map((spec) => {
    const orbitAngle = spec.baseAngle + sectorTwist + (numericSeed === 42 ? 0 : jitter(rng, 0, 0.24));
    const orbitRadius = numericSeed === 42 ? spec.orbitRadius : jitter(rng, spec.orbitRadius, 36);
    return {
      ...spec, orbitAngle, orbitRadius,
      x: Math.cos(orbitAngle) * orbitRadius, y: Math.sin(orbitAngle) * orbitRadius,
      revealed: !spec.hiddenInitially, pinged: false, pingPulse: 0, surveyProgress: 0, surveyed: false,
      surfaceSamplesDone: 0, spin: rng() * Math.PI * 2,
      features: buildSurfaceFeatures(rng, spec.kind),
      asteroids: spec.kind === 'asteroid_vault' ? buildAsteroidRing(rng, 22, 54, 102) : [],
    };
  });

  const starTints = ['#ffffff', '#ffe9c8', '#dceeff', '#ffd19c', '#c8e4ff'];
  const stars = Array.from({ length: 420 }, () => ({
    x: (rng() * 2 - 1) * 2600, y: (rng() * 2 - 1) * 2600,
    size: rng() < 0.1 ? 1.8 + rng() * 1.4 : 0.65 + rng() * 1.15,
    depth: 0.08 + rng() * 0.34, alpha: 0.32 + rng() * 0.68,
    twinklePhase: rng() * Math.PI * 2, twinkleSpeed: 0.6 + rng() * 2.2,
    tint: starTints[Math.floor(rng() * starTints.length)], flare: rng() < 0.06,
  }));

  const nebulae = [
    { x: -560, y: -400, radius: 780, color: 'rgba(148, 66, 28, 0.24)', core: 'rgba(255, 174, 84, 0.11)' },
    { x: 640, y: -240, radius: 740, color: 'rgba(24, 96, 122, 0.24)', core: 'rgba(77, 226, 240, 0.10)' },
    { x: 180, y: 690, radius: 840, color: 'rgba(92, 42, 134, 0.24)', core: 'rgba(176, 118, 255, 0.10)' },
    { x: -1120, y: 520, radius: 780, color: 'rgba(128, 52, 34, 0.20)', core: 'rgba(240, 162, 78, 0.09)' },
    { x: 1260, y: -860, radius: 820, color: 'rgba(72, 36, 136, 0.28)', core: 'rgba(122, 214, 255, 0.11)' },
  ].map((n) => ({
    ...n,
    x: n.x + (numericSeed === 42 ? 0 : jitter(rng, 0, 180)),
    y: n.y + (numericSeed === 42 ? 0 : jitter(rng, 0, 180)),
  }));

  return {
    seed: numericSeed, name: 'Solis Cinder', radius: SECTOR_RADIUS, frontierZones: FRONTIER_ZONES,
    star, bodies, stars, nebulae,
    totalCoresPossible: bodies.reduce((acc, b) => acc + b.coresReward, 0),
    maxCycles: 30,
  };
}

export function stepSectorOrbits(sector, dt) {
  for (const b of sector.bodies) {
    b.orbitAngle += b.orbitSpeed * dt;
    b.x = Math.cos(b.orbitAngle) * b.orbitRadius;
    b.y = Math.sin(b.orbitAngle) * b.orbitRadius;
    b.spin += dt * 0.18;
    if (b.pingPulse > 0) b.pingPulse = Math.max(0, b.pingPulse - dt * 0.45);
    for (const rock of b.asteroids) rock.angle += rock.orbitSpeed * dt;
  }
}

export function findBodyById(sector, id) {
  if (!id) return null;
  return sector.star.id === id ? sector.star : (sector.bodies.find((b) => b.id === id) ?? null);
}

export function findNearestLandableBody(ship, sector) {
  let best = null;
  let bestDist = Infinity;
  for (const b of sector.bodies) {
    if (!b.landable || !b.revealed) continue;
    const dist = Math.hypot(ship.x - b.x, ship.y - b.y);
    if (dist <= Math.max(b.surveyRadius || 140, b.radius + 115) && dist < bestDist) {
      bestDist = dist;
      best = b;
    }
  }
  return best;
}
