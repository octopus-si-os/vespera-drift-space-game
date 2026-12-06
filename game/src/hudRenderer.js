// Diegetic brass-and-slate HUD for Orbital Flight, Surface Rover Descent, Astrolabe Chart, and Discovery Log

import { UPGRADE_CATALOG, buildDebriefSummary } from './discoveryLog.js';
import { findBodyById, findNearestLandableBody } from './sectorGenerator.js';

const HUD_IDS = [
  'sector-subtitle', 'lbl-fuel', 'val-fuel', 'bar-fuel', 'lbl-hull', 'val-hull', 'bar-hull',
  'lbl-cores', 'val-cores', 'val-charted', 'lbl-cycles', 'val-cycles', 'val-speed',
  'btn-land', 'btn-chart', 'btn-scan', 'btn-mute', 'minimap-frame', 'minimap-canvas',
  'minimap-caption', 'chart-banner', 'chart-route-readout', 'chart-legend',
  'surface-banner', 'surface-title', 'surface-sub', 'discovery-card', 'card-kicker',
  'card-title', 'card-body', 'card-meta', 'upgrade-rack', 'upgrade-choices',
  'proximity-prompt', 'upgrade-chips', 'controls-bar', 'log-count', 'log-list',
  'title-overlay', 'debrief-overlay', 'debrief-kicker', 'debrief-title', 'debrief-rank',
  'debrief-stats', 'debrief-log-list', 'debrief-upgrades-list', 'debrief-verdict',
];

function toCamel(id) {
  return id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

function setMeter(lblEl, valEl, barEl, label, pct, warnAt, lowAt) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  lblEl.textContent = label;
  valEl.textContent = `${clamped}%`;
  barEl.style.width = `${clamped}%`;
  if (warnAt !== null) barEl.classList.toggle('warn', clamped <= warnAt && clamped > lowAt);
  barEl.classList.toggle('low', clamped <= lowAt);
}

export class HudRenderer {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.els = Object.fromEntries(HUD_IDS.map((k) => [toCamel(k), document.getElementById(k)]));
    this.minimapCtx = this.els.minimapCanvas?.getContext('2d') ?? null;
    this.lastLogSignature = '';
    this.lastCardSignature = '';
    this.lastUpgradesSignature = '';
    this.lastModeSignature = '';
    this.lastDebriefShown = false;
  }

  update(state, timeSec) {
    const { ship, sector, log, surface } = state;
    const isSurface = state.mode === 'surface' && Boolean(surface);
    const e = this.els;

    if (e.sectorSubtitle) {
      e.sectorSubtitle.textContent = isSurface
        ? `SURFACE ROVER • ${surface.title}`
        : `MERIDIAN-IV EXPEDITION • SECTOR #${sector.seed}`;
    }

    if (isSurface) {
      const r = surface.rover;
      setMeter(e.lblFuel, e.valFuel, e.barFuel, 'ROVER FUEL', (r.fuel / r.maxFuel) * 100, null, 25);
      setMeter(e.lblHull, e.valHull, e.barHull, 'O₂ RESERVE', (r.oxygen / r.maxOxygen) * 100, 50, 25);
      e.lblCores.textContent = 'SAMPLES';
      e.valCores.textContent = `${r.samplesCollected} / ${surface.sites.length}`;
      e.valCharted.textContent = `${log.coresCollected} TOTAL CORES`;
      e.lblCycles.textContent = 'HULL';
      e.valCycles.textContent = `${Math.round(r.hull)}%`;
      e.valSpeed.textContent = r.drilling ? 'CORE DRILL LIVE' : `SPD ${Math.abs(r.vx).toFixed(0)} m/s`;
    } else {
      setMeter(e.lblFuel, e.valFuel, e.barFuel, 'FUEL ΔV', (ship.fuel / ship.maxFuel) * 100, null, 25);
      setMeter(e.lblHull, e.valHull, e.barHull, 'HULL', (ship.hull / ship.maxHull) * 100, 60, 30);
      e.lblCores.textContent = 'CORES';
      e.valCores.textContent = `${log.coresCollected} / ${sector.totalCoresPossible}`;
      e.valCharted.textContent = `${log.worldsCharted} / ${sector.bodies.length} CHARTED`;
      e.lblCycles.textContent = 'CYCLE';
      e.valCycles.textContent = `${ship.cycles.toFixed(1)} / ${sector.maxCycles}`;
      e.valSpeed.textContent = `VEL ${Math.hypot(ship.vx, ship.vy).toFixed(0)} m/s`;
    }

    const landTarget = !isSurface && !state.chartMode ? findNearestLandableBody(ship, sector) : null;
    if (e.btnLand) {
      e.btnLand.classList.toggle('hidden', !(isSurface || landTarget) || state.showTitle || log.expeditionEnded);
      e.btnLand.innerHTML = isSurface ? '<span class="kbd">R</span> ORBIT' : '<span class="kbd">L</span> LAND ROVER';
    }
    e.btnChart.classList.toggle('hidden', isSurface);
    e.btnChart.classList.toggle('active', state.chartMode);
    e.btnScan.innerHTML = isSurface ? '<span class="kbd">SPC</span> DRILL' : '<span class="kbd">SPC</span> SCAN';
    e.btnMute.classList.toggle('active', !state.muted);
    e.btnMute.innerHTML = `<span class="kbd">N</span> ${state.muted ? 'MUTE' : 'SFX'}`;

    const modeSig = isSurface ? 'surface' : 'orbit';
    if (modeSig !== this.lastModeSignature && e.controlsBar) {
      this.lastModeSignature = modeSig;
      e.controlsBar.innerHTML = isSurface
        ? '<span><kbd>A/D</kbd> Drive</span><span><kbd>W</kbd> Jump-Jet</span><span><kbd>SPACE</kbd> Core Drill</span><span><kbd>R</kbd> Launch to Orbit</span>'
        : '<span><kbd>WASD</kbd> Thrust</span><span><kbd>SPACE</kbd> Scan</span><span><kbd>E</kbd> Survey/Skim</span><span><kbd>L</kbd> Land Rover</span><span><kbd>M</kbd> Chart</span>';
    }

    if (e.surfaceBanner) {
      e.surfaceBanner.classList.toggle('hidden', !isSurface || state.showTitle);
      if (isSurface) {
        e.surfaceTitle.textContent = surface.title;
        e.surfaceSub.textContent = `CORE SAMPLES ${surface.rover.samplesCollected}/${surface.sites.length} • HOLD [SPACE] NEAR MONOLITH TO DRILL • [R] LAUNCH TO ORBIT`;
      }
    }

    const hideChart = isSurface || !state.chartMode || log.expeditionEnded;
    e.chartBanner.classList.toggle('hidden', hideChart);
    e.chartLegend?.classList.toggle('hidden', hideChart);
    e.minimapFrame.classList.toggle('hidden', isSurface || state.chartMode || log.expeditionEnded);

    if (!isSurface && state.chartMode) {
      const wp = findBodyById(sector, ship.waypointBodyId) || findBodyById(sector, 'rift-gate');
      const dist = wp ? Math.round(Math.hypot(wp.x - ship.x, wp.y - ship.y)) : 0;
      e.chartRouteReadout.textContent = wp
        ? `TARGET: ${wp.name.toUpperCase()} (${dist}m) • DIRECT BURN EXCEEDS ΔV — USE AURELIA-V SKIM SLINGSHOT (+22% ΔV)`
        : 'CLICK ANY BODY TO PLOT SLINGSHOT WAYPOINT • DASHED RING SHOWS CURRENT FUEL ENVELOPE';
    } else if (!isSurface && !log.expeditionEnded) {
      const wp = findBodyById(sector, ship.waypointBodyId);
      if (e.minimapCaption) {
        e.minimapCaption.textContent = wp
          ? `WP: ${wp.name.split(' ')[0].toUpperCase()} ${Math.round(Math.hypot(wp.x - ship.x, wp.y - ship.y))}m`
          : 'RADAR • LIVE';
      }
      this.drawMinimap(state, timeSec);
    }

    this.renderProximityPrompt(state, isSurface, landTarget);
    this.renderDiscoveryCard(state, isSurface);

    const upSig = log.upgradesInstalled.join(',');
    if (upSig !== this.lastUpgradesSignature) {
      this.lastUpgradesSignature = upSig;
      this.renderUpgradeChips(log.upgradesInstalled);
    }

    const logSig = log.entries.map((item) => item.id).join(',');
    if (logSig !== this.lastLogSignature) {
      this.lastLogSignature = logSig;
      this.renderDiscoveryLog(log.entries);
    }

    e.titleOverlay.classList.toggle('hidden', !state.showTitle);
    const showDebrief = Boolean(log.expeditionEnded && !state.inspectingAfterDebrief);
    e.debriefOverlay.classList.toggle('hidden', !showDebrief);
    if (showDebrief && !this.lastDebriefShown) {
      this.lastDebriefShown = true;
      this.renderDebrief(state);
    } else if (!showDebrief) {
      this.lastDebriefShown = false;
    }
  }

  renderProximityPrompt(state, isSurface, landTarget) {
    const el = this.els.proximityPrompt;
    let msg = '';
    if (!state.chartMode && !state.log.expeditionEnded && !state.showTitle) {
      if (isSurface) {
        if (state.surface.rover.drilling) msg = 'SPECTRAL CORE DRILL ENGAGED — EXTRACTING PRECURSOR SAMPLE';
      } else {
        const { ship, scanner, sector } = state;
        if (ship.hazardLevel > 0.1) msg = `THERMAL WARNING: ${(ship.hazardSource || 'CORONA').toUpperCase()} — PULL AWAY`;
        else if (ship.skimmingBodyId) msg = `SKIMMING ${findBodyById(sector, ship.skimmingBodyId)?.name.toUpperCase()} — FUEL ΔV RECHARGING (HOLD [E])`;
        else if (landTarget) msg = `ORBITING ${landTarget.name.toUpperCase()} — PRESS [L] TO DEPLOY SURFACE ROVER`;
        else if (scanner.activeSurveyBodyId) {
          const b = findBodyById(sector, scanner.activeSurveyBodyId);
          msg = `ORBITAL SURVEY: ${b?.name.toUpperCase()} (${Math.round((b?.surveyProgress ?? 0) * 100)}%)`;
        }
      }
    }
    el.classList.toggle('hidden', !msg);
    if (msg) el.textContent = msg;
  }

  renderDiscoveryCard(state, isSurface) {
    const card = state.log.activeCard;
    const hide = !card || isSurface || state.log.expeditionEnded || state.showTitle || state.chartMode;
    this.els.discoveryCard.classList.toggle('hidden', hide);
    if (hide) return;

    const sig = JSON.stringify([card.kicker, card.title, card.metaPills, (card.choices || []).map((u) => u.id)]);
    if (sig === this.lastCardSignature) return;
    this.lastCardSignature = sig;

    this.els.cardKicker.textContent = card.kicker;
    this.els.cardTitle.textContent = card.title;
    this.els.cardBody.textContent = card.body;
    this.els.cardMeta.innerHTML = (card.metaPills || []).map((t) => {
      const cls = t.includes('FUEL') ? 'meta-pill emerald' : /CORE|ROVER/.test(t) ? 'meta-pill gold' : 'meta-pill';
      return `<span class="${cls}">${t}</span>`;
    }).join('');

    const choices = card.choices || [];
    this.els.upgradeRack.classList.toggle('hidden', choices.length === 0);
    this.els.upgradeChoices.innerHTML = '';
    choices.forEach((upg, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `upgrade-btn${upg.id === card.featuredUpgradeId ? ' featured' : ''}`;
      btn.innerHTML = `<div><div class="upgrade-btn-name">${upg.name}</div><div class="upgrade-btn-desc">${upg.description}</div></div><span class="upgrade-btn-key">[${idx + 1}]</span>`;
      btn.addEventListener('click', () => this.callbacks.onSelectUpgrade?.(upg.id));
      this.els.upgradeChoices.appendChild(btn);
    });
  }

  renderUpgradeChips(installedIds) {
    const chips = (installedIds || [])
      .map((id) => UPGRADE_CATALOG.find((u) => u.id === id))
      .filter(Boolean)
      .map((u) => `<span class="chip">${u.shortName} (${u.tag})</span>`);
    this.els.upgradeChips.innerHTML = chips.length
      ? chips.join('')
      : '<span class="chip chip-base">ISV MERIDIAN-IV • STOCK DRIVE</span>';
  }

  renderDiscoveryLog(entries) {
    this.els.logCount.textContent = `${entries.length} ${entries.length === 1 ? 'ENTRY' : 'ENTRIES'}`;
    if (!entries.length) {
      this.els.logList.innerHTML = '<li class="log-empty">Press [SPACE] to scan, orbit worlds to chart, or press [L] to deploy surface rover.</li>';
      return;
    }
    this.els.logList.innerHTML = entries.slice(0, 4).map((item) => {
      const mod = item.surface ? ' surface' : item.anomaly ? ' anomaly' : item.fuelSource ? ' fuel' : '';
      return `<li class="log-item${mod}"><div class="log-item-head"><span class="log-item-name">${item.name}</span><span class="log-item-tag">${item.tag}</span></div><div class="log-item-note">${item.summary}</div></li>`;
    }).join('');
  }

  renderDebrief(state) {
    const s = buildDebriefSummary(state.log, state.ship, state.sector);
    this.els.debriefKicker.textContent = `EXPEDITION COMPLETE • ${state.sector.name.toUpperCase()} SECTOR #${state.sector.seed}`;
    this.els.debriefTitle.textContent = s.title;
    this.els.debriefRank.textContent = s.rank;
    const cards = [
      ['WORLDS CHARTED', s.chartedText, ''],
      ['ANOMALIES DECODED', s.anomaliesText, ' gold'],
      ['FUEL EFFICIENCY', s.efficiencyText, ' emerald'],
      ['DATA CORES', s.coresText, ''],
    ];
    this.els.debriefStats.innerHTML = cards
      .map(([lbl, val, mod]) => `<div class="stat-card"><div class="stat-card-label">${lbl}</div><div class="stat-card-value${mod}">${val}</div></div>`)
      .join('');
    this.els.debriefLogList.innerHTML = s.entries.slice(0, 6)
      .map((item) => `<li class="debrief-log-row${item.anomaly ? ' anomaly' : ''}"><strong>${item.name}</strong><span>${item.summary}</span></li>`)
      .join('');
    this.els.debriefUpgradesList.innerHTML = s.installedUpgrades.length
      ? s.installedUpgrades.map((u) => `<li class="debrief-upgrade-row"><strong>${u.name}</strong><span>${u.description}</span></li>`).join('')
      : '<li class="debrief-upgrade-row"><strong>Stock Meridian-IV</strong><span>Completed expedition on stock drive.</span></li>';
    this.els.debriefVerdict.textContent = s.verdict;
  }

  drawMinimap(state, timeSec) {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const size = 144;
    const half = size * 0.5;
    const scale = (half - 10) / state.sector.radius;
    ctx.clearRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(224, 178, 96, 0.24)';
    ctx.lineWidth = 1;
    for (const frac of [0.33, 0.66, 0.95]) {
      ctx.beginPath();
      ctx.arc(half, half, (half - 6) * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    const sweep = (timeSec * 0.9) % (Math.PI * 2);
    ctx.strokeStyle = 'rgba(77, 226, 240, 0.38)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.lineTo(half + Math.cos(sweep) * (half - 6), half + Math.sin(sweep) * (half - 6));
    ctx.stroke();

    ctx.fillStyle = '#ffae42';
    ctx.beginPath();
    ctx.arc(half, half, 4.5, 0, Math.PI * 2);
    ctx.fill();

    for (const p of state.scanner.pulses) {
      ctx.strokeStyle = `rgba(77, 226, 240, ${p.alpha * 0.85})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(half + p.x * scale, half + p.y * scale, p.radius * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const b of state.sector.bodies) {
      ctx.fillStyle = !b.revealed ? 'rgba(176, 122, 255, 0.78)' : b.surveyed ? '#52e3a4' : b.anomaly ? '#f0be64' : b.fuelSource ? '#5ce1e6' : '#dce8ff';
      ctx.beginPath();
      ctx.arc(half + b.x * scale, half + b.y * scale, b.anomaly ? 3.5 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(half + state.ship.x * scale, half + state.ship.y * scale);
    ctx.rotate(state.ship.angle);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#4de2f0';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(5.5, 0);
    ctx.lineTo(-3.5, -3.5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-3.5, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
