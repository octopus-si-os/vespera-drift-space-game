// Seeded procedural star-system generator for Vespera Drift: Cinder Reach

export const SECTOR_RADIUS = 1920;

/**
 * Deterministic 32-bit PRNG (Mulberry32) so every sector seed reproduces identically.
 */
export function createSeededRng(seed = 42) {
  let state = (Number(seed) >>> 0) || 42;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function jitter(rng, base, spread) {
  return base + (rng() * 2 - 1) * spread;
}

function buildAsteroidRing(rng, count, minRadius, maxRadius) {
  const rocks = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rng() * 0.22;
    const dist = minRadius + rng() * (maxRadius - minRadius);
    const size = 2.6 + rng() * 5.2;
    const vertices = [];
    const sides = 5 + Math.floor(rng() * 3);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const r = size * (0.68 + rng() * 0.48);
      vertices.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    rocks.push({
      angle,
      dist,
      rotSpeed: (rng() - 0.5) * 0.35,
      orbitSpeed: 0.015 + rng() * 0.025,
      shade: 0.45 + rng() * 0.4,
      vertices,
    });
  }
  return rocks;
}

function buildSurfaceFeatures(rng, kind) {
  const bands = [];
  const craters = [];
  const spires = [];
  if (kind === 'gas_giant' || kind === 'oceanic') {
    const count = kind === 'gas_giant' ? 7 : 5;
    for (let i = 0; i < count; i++) {
      bands.push({
        offset: -0.78 + (i / (count - 1)) * 1.56,
        thickness: 0.1 + rng() * 0.12,
        alpha: 0.16 + rng() * 0.24,
        wave: 0.04 + rng() * 0.08,
      });
    }
  }
  if (kind === 'volcanic' || kind === 'dwarf' || kind === 'relic_moon') {
    const count = kind === 'relic_moon' ? 6 : 8;
    for (let i = 0; i < count; i++) {
      craters.push({
        x: (rng() * 2 - 1) * 0.62,
        y: (rng() * 2 - 1) * 0.62,
        r: 0.09 + rng() * 0.16,
      });
    }
  }
  if (kind === 'relic_moon') {
    for (let i = 0; i < 5; i++) {
      spires.push({
        angle: (i / 5) * Math.PI * 2 + rng() * 0.4,
        height: 0.22 + rng() * 0.16,
      });
    }
  }
  return { bands, craters, spires };
}

/**
 * Generates a complete, playable, deterministic star system around Solis Cinder.
 */
export function generateSector(seed = 42) {
  const numericSeed = Number.isFinite(Number(seed)) ? Math.floor(Number(seed)) : 42;
  const rng = createSeededRng(numericSeed);

  // Subtle seed rotation so seed=42 is visually balanced while other seeds vary organically
  const sectorTwist = numericSeed === 42 ? 0 : rng() * Math.PI * 2;

  const star = {
    id: 'solis-cinder',
    name: 'Solis Cinder',
    subtitle: 'Remnant K-Class Ember Star',
    kind: 'star',
    x: 0,
    y: 0,
    orbitRadius: 0,
    orbitAngle: 0,
    orbitSpeed: 0,
    radius: 108,
    mass: 480000,
    gravityRadius: 680,
    hazardRadius: 215,
    surveyRadius: 0,
    discovered: true,
    revealed: true,
    surveyed: true,
    palette: {
      core: '#fff5d1',
      mid: '#ff9d3b',
      edge: '#b83214',
      corona: 'rgba(255, 138, 48, 0.32)',
    },
  };

  const bodySpecs = [
    {
      id: 'pyra-1',
      name: 'Pyra-I',
      subtitle: 'Tidal Forge-World',
      kind: 'volcanic',
      orbitRadius: 430,
      baseAngle: -2.42,
      orbitSpeed: 0.011,
      radius: 34,
      mass: 42000,
      gravityRadius: 210,
      hazardRadius: 64,
      surveyRadius: 126,
      surveyDuration: 2.3,
      fuelSource: false,
      anomaly: false,
      hiddenInitially: false,
      coresReward: 1,
      fuelBonus: 0,
      palette: {
        base: '#5a2b24',
        light: '#d96936',
        dark: '#1b0b0e',
        accent: '#ffb347',
        halo: 'rgba(255, 118, 56, 0.34)',
      },
      logTag: '+1 CORE • THERMAL DATA',
      logSummary: 'Tidal basalt vents emit high-yield fusion isotopes along the terminator.',
      cardBody: 'Magma rifts glow across Pyra-I’s twilight ridge. Spectral readings confirm dormant pre-collapse thermal taps.',
    },
    {
      id: 'aurelia-5',
      name: 'Aurelia-V',
      subtitle: 'Ringed Ochre Gas Giant',
      kind: 'gas_giant',
      orbitRadius: 720,
      baseAngle: -0.46,
      orbitSpeed: 0.0062,
      radius: 64,
      mass: 155000,
      gravityRadius: 340,
      hazardRadius: 84,
      skimRadius: 186,
      surveyRadius: 196,
      surveyDuration: 2.4,
      ringInner: 86,
      ringOuter: 144,
      ringTilt: -0.34,
      fuelSource: true,
      fuelRate: 17,
      anomaly: false,
      hiddenInitially: false,
      coresReward: 1,
      fuelBonus: 18,
      palette: {
        base: '#c98842',
        light: '#f5cc82',
        dark: '#2b1b12',
        accent: '#5ce1e6',
        ringA: 'rgba(242, 206, 138, 0.56)',
        ringB: 'rgba(116, 214, 232, 0.36)',
        halo: 'rgba(245, 198, 112, 0.35)',
      },
      logTag: '+1 CORE • FUEL SKIM',
      logSummary: 'Hydrogen-helium upper bands permit safe Delta-V skimming inside outer rings.',
      cardBody: 'Aurelia-V’s turquoise-ochre cloud decks carry rich deuterium currents. Skim its upper envelope with [E] to replenish Fuel Δv.',
    },
    {
      id: 'relay-09',
      name: 'Relay-09 "Albatross"',
      subtitle: 'Derelict Survey Beacon',
      kind: 'derelict',
      orbitRadius: 860,
      baseAngle: -0.14,
      orbitSpeed: 0.0052,
      radius: 24,
      mass: 6500,
      gravityRadius: 110,
      hazardRadius: 0,
      surveyRadius: 122,
      surveyDuration: 1.9,
      fuelSource: false,
      anomaly: false,
      hiddenInitially: false,
      coresReward: 1,
      fuelBonus: 12,
      revealsId: 'vesper-3',
      palette: {
        base: '#8ea2bc',
        light: '#e4ecf7',
        dark: '#1d2738',
        accent: '#ffae42',
        halo: 'rgba(255, 174, 66, 0.32)',
      },
      logTag: '+1 CORE • BEACON CACHE',
      logSummary: 'Salvaged flight telemetry decrypted a resonant bearing toward Vesper-III.',
      cardBody: 'The cracked hull of survey buoy Albatross still broadcasts an encrypted pulse log, exposing deep-sector resonance coordinates.',
    },
    {
      id: 'thalassa-4',
      name: 'Thalassa-IV',
      subtitle: 'Oceanic Mist World',
      kind: 'oceanic',
      orbitRadius: 1020,
      baseAngle: 1.18,
      orbitSpeed: 0.0044,
      radius: 44,
      mass: 76000,
      gravityRadius: 245,
      hazardRadius: 0,
      surveyRadius: 145,
      surveyDuration: 2.3,
      fuelSource: false,
      anomaly: false,
      hiddenInitially: false,
      coresReward: 1,
      fuelBonus: 8,
      palette: {
        base: '#1f649e',
        light: '#64d3ef',
        dark: '#0a1c36',
        accent: '#dff8ff',
        halo: 'rgba(77, 226, 240, 0.42)',
      },
      logTag: '+1 CORE • HYDROSPHERE',
      logSummary: 'Sub-surface thermal arches sustain bioluminescent kelp rings beneath mist.',
      cardBody: 'Thalassa-IV’s sapphire ocean reflects Solis Cinder through silver storm eddies, yielding pristine atmospheric spectroscopy.',
    },
    {
      id: 'kestrel-7',
      name: 'Kestrel-7',
      subtitle: 'Cryo-Plume Comet',
      kind: 'comet',
      orbitRadius: 1180,
      baseAngle: 2.34,
      orbitSpeed: 0.0074,
      radius: 21,
      mass: 9000,
      gravityRadius: 115,
      hazardRadius: 0,
      skimRadius: 132,
      surveyRadius: 132,
      surveyDuration: 1.8,
      fuelSource: true,
      fuelRate: 22,
      anomaly: false,
      hiddenInitially: false,
      coresReward: 1,
      fuelBonus: 26,
      palette: {
        base: '#7adff5',
        light: '#ebfcff',
        dark: '#1c4259',
        accent: '#52e3a4',
        halo: 'rgba(122, 223, 245, 0.45)',
      },
      logTag: '+1 CORE • CRYO FUEL',
      logSummary: 'Pure ionized water-ice coma harvested cleanly for emergency reaction mass.',
      cardBody: 'Kestrel-7 trails a shimmering cryo-plasma plume away from the star — a clean, zero-heat refueling oasis in mid-reach space.',
    },
    {
      id: 'vesper-3',
      name: 'Vesper-III',
      subtitle: 'Crystalline Relic Moon',
      kind: 'relic_moon',
      orbitRadius: 1370,
      baseAngle: -1.35,
      orbitSpeed: 0.0033,
      radius: 46,
      mass: 68000,
      gravityRadius: 235,
      hazardRadius: 0,
      surveyRadius: 156,
      surveyDuration: 2.6,
      fuelSource: false,
      anomaly: true,
      hiddenInitially: false,
      coresReward: 2,
      fuelBonus: 14,
      revealsId: 'rift-gate',
      grantsUpgradeChoice: true,
      palette: {
        base: '#3e428c',
        light: '#93c8ff',
        dark: '#11112e',
        accent: '#4de2f0',
        halo: 'rgba(98, 224, 255, 0.46)',
      },
      logTag: '+2 CORES • RELIC + GATE KEY',
      logSummary: 'Precursor prism spires aligned and transmitted Outer Rift Jump Gate coordinates.',
      cardBody: 'Geometric cyan spires crown Vesper-III’s fractured ice mantle. Decoding its harmonic lattice unlocks field-forged ship upgrades and exposes the Outer Rift Jump Gate.',
    },
    {
      id: 'obsidian-vault',
      name: 'Obsidian Vault-K',
      subtitle: 'Shattered Asteroid Sanctuary',
      kind: 'asteroid_vault',
      orbitRadius: 1560,
      baseAngle: 0.46,
      orbitSpeed: 0.0028,
      radius: 35,
      mass: 38000,
      gravityRadius: 190,
      hazardRadius: 0,
      surveyRadius: 148,
      surveyDuration: 2.5,
      fuelSource: false,
      anomaly: true,
      hiddenInitially: true,
      coresReward: 2,
      fuelBonus: 10,
      grantsUpgradeChoice: true,
      palette: {
        base: '#434b5c',
        light: '#9bb0c9',
        dark: '#141720',
        accent: '#f0be64',
        halo: 'rgba(240, 190, 100, 0.38)',
      },
      logTag: '+2 CORES • VAULT ARCHIVE',
      logSummary: 'Hidden inside a fractured basalt ring; vault caches ancient navigation charts.',
      cardBody: 'Veiled behind drifting obsidian shards sits a golden archival ring. Its star-tables chart every gravity lane across the outer rim.',
    },
    {
      id: 'cinder-2',
      name: 'Cinder-II',
      subtitle: 'Sulfuric Rim Dwarf',
      kind: 'dwarf',
      orbitRadius: 1690,
      baseAngle: -2.92,
      orbitSpeed: 0.0024,
      radius: 30,
      mass: 32000,
      gravityRadius: 170,
      hazardRadius: 0,
      surveyRadius: 132,
      surveyDuration: 2.1,
      fuelSource: false,
      anomaly: false,
      hiddenInitially: true,
      coresReward: 1,
      fuelBonus: 16,
      palette: {
        base: '#9b5a34',
        light: '#e8a866',
        dark: '#26140c',
        accent: '#ffd080',
        halo: 'rgba(232, 168, 102, 0.34)',
      },
      logTag: '+1 CORE • FUEL CACHE',
      logSummary: 'Expedition drop-pod recovered intact with sealed hydrazine reserve cells.',
      cardBody: 'An ancient survey lander rests on Cinder-II’s rust plains, preserving sealed fuel canisters and deep-rim telemetry.',
    },
    {
      id: 'rift-gate',
      name: 'Outer Rift Jump Gate',
      subtitle: 'Precursor Glass Singularity',
      kind: 'jump_gate',
      orbitRadius: 1840,
      baseAngle: -0.82,
      orbitSpeed: 0.0018,
      radius: 50,
      mass: 92000,
      gravityRadius: 270,
      hazardRadius: 0,
      surveyRadius: 175,
      surveyDuration: 2.8,
      fuelSource: false,
      anomaly: true,
      isJumpGate: true,
      hiddenInitially: true,
      requiredCoresToActivate: 4,
      coresReward: 2,
      fuelBonus: 0,
      palette: {
        base: '#2b1b59',
        light: '#b48bff',
        dark: '#090617',
        accent: '#4de2f0',
        halo: 'rgba(164, 114, 255, 0.5)',
      },
      logTag: 'FINAL GATE • RIFT IGNITED',
      logSummary: 'Precursor transit aperture stabilized; sector cartography transmitted home.',
      cardBody: 'A luminous violet-cyan lensing ring suspended at the edge of Cinder Reach. Bring at least 4 Data Cores into orbit to ignite the gate and complete the expedition.',
    },
  ];

  const bodies = bodySpecs.map((spec) => {
    const orbitAngle = spec.baseAngle + sectorTwist + (numericSeed === 42 ? 0 : jitter(rng, 0, 0.24));
    const orbitRadius = numericSeed === 42 ? spec.orbitRadius : jitter(rng, spec.orbitRadius, 36);
    const body = {
      ...spec,
      orbitAngle,
      orbitRadius,
      x: Math.cos(orbitAngle) * orbitRadius,
      y: Math.sin(orbitAngle) * orbitRadius,
      revealed: !spec.hiddenInitially,
      pinged: false,
      pingPulse: 0,
      surveyProgress: 0,
      surveyed: false,
      spin: rng() * Math.PI * 2,
      features: buildSurfaceFeatures(rng, spec.kind),
      asteroids: spec.kind === 'asteroid_vault' ? buildAsteroidRing(rng, 22, 54, 102) : [],
    };
    return body;
  });

  // Layered procedural background stars (parallax depth 0.08 to 0.42)
  const stars = [];
  const starTints = ['#ffffff', '#dceeff', '#ffe7c2', '#b9d8ff', '#ffd2a6'];
  for (let i = 0; i < 420; i++) {
    stars.push({
      x: (rng() * 2 - 1) * 2600,
      y: (rng() * 2 - 1) * 2600,
      size: rng() < 0.09 ? 1.8 + rng() * 1.4 : 0.65 + rng() * 1.15,
      depth: 0.08 + rng() * 0.34,
      alpha: 0.3 + rng() * 0.7,
      twinklePhase: rng() * Math.PI * 2,
      twinkleSpeed: 0.6 + rng() * 2.2,
      tint: starTints[Math.floor(rng() * starTints.length)],
      flare: rng() < 0.055,
    });
  }

  // Deep-space volumetric nebula lobes for painterly richness
  const nebulae = [
    { x: -580, y: -420, radius: 740, color: 'rgba(18, 92, 128, 0.22)', core: 'rgba(77, 226, 240, 0.08)' },
    { x: 640, y: -260, radius: 680, color: 'rgba(138, 62, 28, 0.20)', core: 'rgba(245, 166, 74, 0.09)' },
    { x: 160, y: 690, radius: 820, color: 'rgba(64, 34, 126, 0.22)', core: 'rgba(150, 96, 255, 0.08)' },
    { x: -1150, y: 520, radius: 760, color: 'rgba(22, 74, 108, 0.18)', core: 'rgba(77, 226, 240, 0.07)' },
    { x: 1280, y: -880, radius: 790, color: 'rgba(84, 38, 134, 0.24)', core: 'rgba(164, 114, 255, 0.10)' },
  ].map((n) => ({
    ...n,
    x: n.x + (numericSeed === 42 ? 0 : jitter(rng, 0, 180)),
    y: n.y + (numericSeed === 42 ? 0 : jitter(rng, 0, 180)),
  }));

  const totalCoresPossible = bodies.reduce((acc, b) => acc + b.coresReward, 0);

  return {
    seed: numericSeed,
    name: 'Cinder Reach',
    radius: SECTOR_RADIUS,
    star,
    bodies,
    stars,
    nebulae,
    totalCoresPossible,
    maxCycles: 30,
  };
}

/**
 * Advances gentle orbital motion of celestial bodies around Solis Cinder.
 */
export function stepSectorOrbits(sector, dt) {
  for (const body of sector.bodies) {
    body.orbitAngle += body.orbitSpeed * dt;
    body.x = Math.cos(body.orbitAngle) * body.orbitRadius;
    body.y = Math.sin(body.orbitAngle) * body.orbitRadius;
    body.spin += dt * 0.18;
    if (body.pingPulse > 0) {
      body.pingPulse = Math.max(0, body.pingPulse - dt * 0.45);
    }
    if (body.asteroids.length > 0) {
      for (const rock of body.asteroids) {
        rock.angle += rock.orbitSpeed * dt;
      }
    }
  }
}

export function findBodyById(sector, id) {
  if (!id) return null;
  if (sector.star.id === id) return sector.star;
  return sector.bodies.find((b) => b.id === id) ?? null;
}
