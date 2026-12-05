// Vespera Drift: Cinder Reach — Main game coordinator, simulation loop, and shot hook

import { generateSector, stepSectorOrbits, findBodyById } from './sectorGenerator.js';
import { createShipState, predictTrajectory, stepShipPhysics } from './shipPhysics.js';
import { createScannerState, stepScannerSystem, triggerSpectralScan } from './scannerSystem.js';
import { applyUpgrade, checkJumpGateActivation, createExpeditionLog, evaluateExpeditionStatus, recordDiscovery } from './discoveryLog.js';
import { SpaceRenderer } from './spaceRenderer.js';
import { HudRenderer } from './hudRenderer.js';
import { AudioSynth } from './audioSynth.js';
import { InputController } from './inputController.js';
import { applyDeterministicShot, parseShotParams } from './shots.js';

export class VesperaGame {
  constructor() {
    this.canvas = document.getElementById('space-canvas');
    this.renderer = new SpaceRenderer(this.canvas);
    this.audio = new AudioSynth();
    this.hud = new HudRenderer({
      onSelectUpgrade: (upgradeId) => this.installUpgrade(upgradeId),
    });

    const params = parseShotParams(window.location.search);
    this.shotName = params.shot;
    this.seed = params.seed;
    this.state = this.createFreshState(this.seed, !this.shotName);

    this.input = new InputController(this.canvas, {
      onUserGesture: () => this.audio.unlock(),
      onScan: () => this.handleScan(),
      onToggleChart: () => this.toggleChartMode(),
      onToggleMute: () => this.toggleMute(),
      onUpgradeIndex: (idx) => this.handleUpgradeHotkey(idx),
      onConfirm: () => this.handleConfirmKey(),
      onCanvasClick: (sx, sy) => this.handleCanvasClick(sx, sy),
      onZoomDelta: (delta) => this.handleZoomDelta(delta),
    });

    this.bindUiButtons();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());

    this.lastFrameMs = performance.now();
    this.simTime = 0;
    this.skimSfxCooldown = 0;

    if (this.shotName) {
      applyDeterministicShot(this.state, this.shotName);
      this.simTime = this.state.shotTime || 12.4;
      this.renderer.updateCamera(this.state, 1);
      this.renderer.render(this.state, this.simTime);
      this.hud.update(this.state, this.simTime);
      window.__SHOT_READY = true;
    } else {
      this.renderer.snapCamera(this.state.ship.x, this.state.ship.y, 0.96);
      this.hud.update(this.state, 0);
      requestAnimationFrame((t) => this.frame(t));
    }
  }

  createFreshState(seed, showTitle) {
    const sector = generateSector(seed);
    const ship = createShipState(sector);
    const scanner = createScannerState();
    const log = createExpeditionLog();
    return {
      sector,
      ship,
      scanner,
      log,
      showTitle,
      chartMode: false,
      muted: this.audio.muted,
      userZoom: 0.96,
      cameraLock: null,
      shotFrozen: false,
      shotTime: 0,
      inspectingAfterDebrief: false,
      predictedPath: predictTrajectory(ship, sector, 68, 0.085),
    };
  }

  bindUiButtons() {
    const byId = (id) => document.getElementById(id);

    byId('btn-launch')?.addEventListener('click', () => {
      this.audio.unlock();
      this.state.showTitle = false;
      this.handleScan();
      this.hud.update(this.state, this.simTime);
    });

    byId('btn-new-seed')?.addEventListener('click', () => {
      this.audio.unlock();
      this.seed = Math.floor(100 + Math.random() * 899);
      this.state = this.createFreshState(this.seed, true);
      this.renderer.snapCamera(this.state.ship.x, this.state.ship.y, 0.96);
      this.hud.update(this.state, this.simTime);
    });

    byId('btn-chart')?.addEventListener('click', () => {
      this.audio.unlock();
      this.toggleChartMode();
    });

    byId('btn-scan')?.addEventListener('click', () => {
      this.audio.unlock();
      this.handleScan();
    });

    byId('btn-mute')?.addEventListener('click', () => {
      this.audio.unlock();
      this.toggleMute();
    });

    byId('btn-play-again')?.addEventListener('click', () => {
      this.audio.unlock();
      this.seed = this.seed === 42 ? 108 : this.seed + 17;
      this.state = this.createFreshState(this.seed, false);
      this.renderer.snapCamera(this.state.ship.x, this.state.ship.y, 0.96);
      this.handleScan();
      this.hud.update(this.state, this.simTime);
    });

    byId('btn-continue-free')?.addEventListener('click', () => {
      this.audio.unlock();
      this.state.inspectingAfterDebrief = true;
      this.state.chartMode = true;
      this.hud.update(this.state, this.simTime);
    });
  }

  handleResize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.renderer.resize(rect.width || window.innerWidth, rect.height || window.innerHeight, window.devicePixelRatio || 1);
    if (this.state && this.state.shotFrozen) {
      this.renderer.updateCamera(this.state, 1);
      this.renderer.render(this.state, this.simTime);
    }
  }

  handleScan() {
    if (this.state.showTitle || this.state.log.expeditionEnded) return;
    const res = triggerSpectralScan(this.state.scanner, this.state.ship, this.state.log.upgradesInstalled);
    if (res.triggered) {
      this.audio.playScanPulse();
    }
  }

  toggleChartMode() {
    if (this.state.showTitle) return;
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
    const offer = this.state.log.pendingUpgradeOffer;
    if (!offer || !offer[index]) return;
    this.installUpgrade(offer[index].id);
  }

  installUpgrade(upgradeId) {
    const installed = applyUpgrade(this.state.log, this.state.ship, upgradeId);
    if (installed) {
      this.audio.playUpgradeInstall();
      this.hud.update(this.state, this.simTime);
    }
  }

  handleConfirmKey() {
    if (this.state.showTitle) {
      this.state.showTitle = false;
      this.handleScan();
    }
  }

  handleZoomDelta(delta) {
    if (this.state.chartMode) return;
    this.state.userZoom = Math.max(0.55, Math.min(1.45, this.state.userZoom + delta));
  }

  handleCanvasClick(sx, sy) {
    if (this.state.showTitle) return;
    const world = this.renderer.screenToWorld(sx, sy);
    let bestBody = null;
    let bestDist = Infinity;
    const pickRadius = this.state.chartMode ? 240 : 95;

    for (const body of this.state.sector.bodies) {
      if (!body.revealed && !this.state.chartMode) continue;
      const d = Math.hypot(world.x - body.x, world.y - body.y);
      if (d <= Math.max(body.radius + 36, pickRadius) && d < bestDist) {
        bestDist = d;
        bestBody = body;
      }
    }

    if (bestBody) {
      this.state.ship.waypointBodyId = bestBody.id;
      this.audio.playEchoPing(Boolean(bestBody.anomaly));
    }
  }

  step(dt) {
    const { state } = this;
    stepSectorOrbits(state.sector, dt);

    if (state.showTitle || state.log.expeditionEnded) {
      this.audio.updateThruster(0);
      this.renderer.updateCamera(state, dt);
      return;
    }

    const controls = this.input.readControls(state.ship, this.renderer);
    const physEvents = stepShipPhysics(state.ship, state.sector, controls, state.log.upgradesInstalled, dt);
    this.audio.updateThruster(Math.max(state.ship.thrusting, state.ship.braking * 0.6));

    if (physEvents.skimming) {
      this.skimSfxCooldown -= dt;
      if (this.skimSfxCooldown <= 0) {
        this.audio.playSkimShimmer();
        this.skimSfxCooldown = 0.55;
      }
    }

    const scanRes = stepScannerSystem(
      state.scanner,
      state.ship,
      state.sector,
      controls,
      state.log.upgradesInstalled,
      dt
    );

    if (scanRes.newEchoes.length > 0) {
      const hasAnomaly = scanRes.newEchoes.some((e) => e.isAnomaly || e.wasHidden);
      this.audio.playEchoPing(hasAnomaly);
    }

    if (scanRes.completedSurvey) {
      const entry = recordDiscovery(state.log, state.ship, state.sector, scanRes.completedSurvey);
      if (entry) {
        this.audio.playDiscoveryChord(Boolean(scanRes.completedSurvey.anomaly));
      }
    }

    if (checkJumpGateActivation(state.log, state.ship, state.sector)) {
      this.audio.playDiscoveryChord(true);
    }

    // Expire passive discovery toast cards (keep cards with pending upgrade choices open longer)
    if (state.log.activeCard && !state.log.pendingUpgradeOffer) {
      state.log.activeCardTimer -= dt;
      if (state.log.activeCardTimer <= 0) {
        state.log.activeCard = null;
      }
    }

    evaluateExpeditionStatus(state.log, state.ship, state.sector);
    if (state.log.expeditionEnded && !state.chartMode) {
      state.chartMode = true;
    }

    state.predictedPath = predictTrajectory(state.ship, state.sector, state.chartMode ? 88 : 68, 0.085);
    this.renderer.updateCamera(state, dt);
  }

  frame(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.simTime += dt;

    this.step(dt);
    this.renderer.render(this.state, this.simTime);
    this.hud.update(this.state, this.simTime);

    requestAnimationFrame((t) => this.frame(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__VESPERA_GAME = new VesperaGame();
});
