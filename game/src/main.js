// Solis Cinder — Meridian-IV Expedition: Main coordinator for Orbital Flight & Planetary Surface Rover modes

import { generateSector, stepSectorOrbits, findNearestLandableBody } from './sectorGenerator.js';
import { createShipState, predictTrajectory, stepShipPhysics } from './shipPhysics.js';
import { createScannerState, stepScannerSystem, triggerSpectralScan } from './scannerSystem.js';
import { applyUpgrade, checkJumpGateActivation, createExpeditionLog, evaluateExpeditionStatus, recordDiscovery, recordSurfaceSample } from './discoveryLog.js';
import { createSurfaceMission, stepSurfaceRover } from './surfaceRover.js';
import { SpaceRenderer } from './spaceRenderer.js';
import { SurfaceRenderer } from './surfaceRenderer.js';
import { HudRenderer } from './hudRenderer.js';
import { AudioSynth } from './audioSynth.js';
import { InputController } from './inputController.js';
import { applyDeterministicShot, parseShotParams } from './shots.js';

export class SolisCinderGame {
  constructor() {
    this.canvas = document.getElementById('space-canvas');
    this.spaceRenderer = new SpaceRenderer(this.canvas);
    this.surfaceRenderer = new SurfaceRenderer(this.canvas);
    this.audio = new AudioSynth();
    this.hud = new HudRenderer({ onSelectUpgrade: (id) => this.installUpgrade(id) });

    const { shot, seed } = parseShotParams(window.location.search);
    this.shotName = shot;
    this.seed = seed;
    this.state = this.createFreshState(seed, !shot);

    this.input = new InputController(this.canvas, {
      onUserGesture: () => this.audio.unlock(),
      onScan: () => this.handleScanOrDrillTap(),
      onToggleChart: () => this.toggleChartMode(),
      onToggleMute: () => this.toggleMute(),
      onLandRover: () => this.descendToSurface(),
      onLaunchOrbit: () => this.launchToOrbit(),
      onUpgradeIndex: (i) => this.handleUpgradeHotkey(i),
      onConfirm: () => this.handleConfirmKey(),
      onCanvasClick: (sx, sy) => this.handleCanvasClick(sx, sy),
      onZoomDelta: (d) => this.handleZoomDelta(d),
    });

    this.bindUiButtons();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());

    this.lastFrameMs = performance.now();
    this.simTime = 0;
    this.skimSfxCooldown = 0;
    this.drillSfxCooldown = 0;

    if (this.shotName) {
      applyDeterministicShot(this.state, this.shotName);
      this.simTime = this.state.shotTime || 12.4;
      this.renderCurrentMode();
      this.hud.update(this.state, this.simTime);
      window.__SHOT_READY = true;
    } else {
      this.spaceRenderer.snapCamera(this.state.ship.x, this.state.ship.y, 0.96);
      this.hud.update(this.state, 0);
      requestAnimationFrame((t) => this.frame(t));
    }
  }

  createFreshState(seed, showTitle) {
    const sector = generateSector(seed);
    const ship = createShipState(sector);
    return {
      sector, ship, scanner: createScannerState(), log: createExpeditionLog(),
      mode: 'orbit', surface: null, showTitle, chartMode: false, muted: this.audio.muted,
      userZoom: 0.96, cameraLock: null, shotFrozen: false, shotTime: 0, burnCallout: null,
      inspectingAfterDebrief: false,
      predictedPath: predictTrajectory(ship, sector, 68, 0.085),
    };
  }

  bindUiButtons() {
    const onClick = (id, fn) => document.getElementById(id)?.addEventListener('click', () => {
      this.audio.unlock();
      fn();
    });
    const resetSector = (nextSeed, showTitle) => {
      this.seed = nextSeed;
      this.state = this.createFreshState(nextSeed, showTitle);
      this.spaceRenderer.snapCamera(this.state.ship.x, this.state.ship.y, 0.96);
      if (!showTitle) this.handleScanOrDrillTap();
      this.hud.update(this.state, this.simTime);
    };

    onClick('btn-launch', () => { this.state.showTitle = false; this.handleScanOrDrillTap(); this.hud.update(this.state, this.simTime); });
    onClick('btn-new-seed', () => resetSector(Math.floor(100 + Math.random() * 899), true));
    onClick('btn-land', () => (this.state.mode === 'surface' ? this.launchToOrbit() : this.descendToSurface()));
    onClick('btn-chart', () => this.toggleChartMode());
    onClick('btn-scan', () => this.handleScanOrDrillTap());
    onClick('btn-mute', () => this.toggleMute());
    onClick('btn-play-again', () => resetSector(this.seed === 42 ? 108 : this.seed + 17, false));
    onClick('btn-continue-free', () => { this.state.inspectingAfterDebrief = true; this.state.chartMode = true; this.hud.update(this.state, this.simTime); });
  }

  handleResize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const w = rect.width || window.innerWidth;
    const h = rect.height || window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    this.spaceRenderer.resize(w, h, dpr);
    this.surfaceRenderer.resize(w, h, dpr);
    if (this.state?.shotFrozen) this.renderCurrentMode();
  }

  renderCurrentMode() {
    if (this.state.mode === 'surface' && this.state.surface) {
      this.surfaceRenderer.render(this.state, this.simTime);
    } else {
      this.spaceRenderer.updateCamera(this.state, 1);
      this.spaceRenderer.render(this.state, this.simTime);
    }
  }

  handleScanOrDrillTap() {
    if (this.state.showTitle || this.state.log.expeditionEnded) return;
    if (this.state.mode === 'surface') { this.audio.playCoreDrill(); return; }
    if (triggerSpectralScan(this.state.scanner, this.state.ship, this.state.log.upgradesInstalled).triggered) {
      this.audio.playScanPulse();
    }
  }

  descendToSurface(explicitBody = null) {
    if (this.state.showTitle || this.state.log.expeditionEnded || this.state.mode === 'surface') return false;
    const target = explicitBody || findNearestLandableBody(this.state.ship, this.state.sector);
    if (!target || !target.landable) return false;
    this.state.chartMode = false;
    this.state.mode = 'surface';
    this.state.surface = createSurfaceMission(target, this.state.sector.seed, this.state.log.upgradesInstalled);
    this.audio.updateThruster(0);
    this.audio.playDiscoveryChord(false);
    this.hud.update(this.state, this.simTime);
    return true;
  }

  launchToOrbit() {
    if (this.state.mode !== 'surface' || !this.state.surface) return false;
    this.state.mode = 'orbit';
    this.state.surface = null;
    this.audio.playRoverHop();
    this.hud.update(this.state, this.simTime);
    return true;
  }

  toggleChartMode() {
    if (this.state.showTitle || this.state.mode === 'surface') return;
    if (this.state.log.expeditionEnded && !this.state.inspectingAfterDebrief) {
      this.state.inspectingAfterDebrief = true;
      this.state.chartMode = true;
    } else {
      this.state.chartMode = !this.state.chartMode;
    }
    this.hud.update(this.state, this.simTime);
  }

  toggleMute() {
    this.state.muted = this.audio.toggleMute();
    this.hud.update(this.state, this.simTime);
  }

  handleUpgradeHotkey(index) {
    const pick = this.state.log.pendingUpgradeOffer?.[index];
    if (pick) this.installUpgrade(pick.id);
  }

  installUpgrade(upgradeId) {
    if (applyUpgrade(this.state.log, this.state.ship, upgradeId)) {
      this.audio.playUpgradeInstall();
      this.hud.update(this.state, this.simTime);
    }
  }

  handleConfirmKey() {
    if (this.state.showTitle) { this.state.showTitle = false; this.handleScanOrDrillTap(); }
  }

  handleZoomDelta(delta) {
    if (!this.state.chartMode && this.state.mode !== 'surface') {
      this.state.userZoom = Math.max(0.55, Math.min(1.45, this.state.userZoom + delta));
    }
  }

  handleCanvasClick(sx, sy) {
    if (this.state.showTitle || this.state.mode === 'surface') return;
    const world = this.spaceRenderer.screenToWorld(sx, sy);
    let best = null, bestDist = Infinity;
    const pickR = this.state.chartMode ? 240 : 95;
    for (const b of this.state.sector.bodies) {
      if (!b.revealed && !this.state.chartMode) continue;
      const d = Math.hypot(world.x - b.x, world.y - b.y);
      if (d <= Math.max(b.radius + 36, pickR) && d < bestDist) { bestDist = d; best = b; }
    }
    if (best) {
      this.state.ship.waypointBodyId = best.id;
      this.audio.playEchoPing(Boolean(best.anomaly));
    }
  }

  step(dt) {
    const s = this.state;
    stepSectorOrbits(s.sector, dt);
    if (s.showTitle || s.log.expeditionEnded) {
      this.audio.updateThruster(0);
      if (s.mode === 'orbit') this.spaceRenderer.updateCamera(s, dt);
      return;
    }

    if (s.mode === 'surface' && s.surface) {
      const controls = this.input.readControls(s.ship, null, true);
      const ev = stepSurfaceRover(s.surface, controls, s.log.upgradesInstalled, dt);
      this.audio.updateThruster(s.surface.rover.jumpJet * 0.7);
      if (ev.jumped) this.audio.playRoverHop();
      if (ev.drilling && (this.drillSfxCooldown -= dt) <= 0) {
        this.audio.playCoreDrill();
        this.drillSfxCooldown = 0.28;
      }
      if (ev.sampleCollected) {
        recordSurfaceSample(s.log, s.ship, s.surface, ev.sampleCollected);
        this.audio.playDiscoveryChord(true);
      }
      if (ev.outOfOxygen) this.launchToOrbit();
      return;
    }

    const controls = this.input.readControls(s.ship, this.spaceRenderer, false);
    const phys = stepShipPhysics(s.ship, s.sector, controls, s.log.upgradesInstalled, dt);
    this.audio.updateThruster(Math.max(s.ship.thrusting, s.ship.braking * 0.6));
    if (phys.skimming && (this.skimSfxCooldown -= dt) <= 0) {
      this.audio.playSkimShimmer();
      this.skimSfxCooldown = 0.55;
    }

    const scan = stepScannerSystem(s.scanner, s.ship, s.sector, controls, s.log.upgradesInstalled, dt);
    if (scan.newEchoes.length) this.audio.playEchoPing(scan.newEchoes.some((e) => e.isAnomaly || e.wasHidden));
    if (scan.completedSurvey && recordDiscovery(s.log, s.ship, s.sector, scan.completedSurvey)) {
      this.audio.playDiscoveryChord(Boolean(scan.completedSurvey.anomaly));
    }
    if (checkJumpGateActivation(s.log, s.ship, s.sector)) this.audio.playDiscoveryChord(true);

    if (s.log.activeCard && !s.log.pendingUpgradeOffer && (s.log.activeCardTimer -= dt) <= 0) s.log.activeCard = null;
    evaluateExpeditionStatus(s.log, s.ship, s.sector);
    if (s.log.expeditionEnded && !s.chartMode) s.chartMode = true;

    s.predictedPath = predictTrajectory(s.ship, s.sector, s.chartMode ? 88 : 68, 0.085);
    this.spaceRenderer.updateCamera(s, dt);
  }

  frame(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.simTime += dt;
    this.step(dt);
    (this.state.mode === 'surface' && this.state.surface ? this.surfaceRenderer : this.spaceRenderer).render(this.state, this.simTime);
    this.hud.update(this.state, this.simTime);
    requestAnimationFrame((t) => this.frame(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const game = new SolisCinderGame();
  window.__SOLIS_GAME = game;
  window.__VESPERA_GAME = game;
});
