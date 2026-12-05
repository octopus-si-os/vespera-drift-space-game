// Diegetic HUD, astrolabe minimap, Discovery Log, upgrade cards, and Cartographer's Dossier debrief

import { UPGRADE_CATALOG, buildDebriefSummary } from './discoveryLog.js';
import { findBodyById } from './sectorGenerator.js';

export class HudRenderer {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.els = {
      sectorSubtitle: document.getElementById('sector-subtitle'),
      valFuel: document.getElementById('val-fuel'),
      barFuel: document.getElementById('bar-fuel'),
      valHull: document.getElementById('val-hull'),
      barHull: document.getElementById('bar-hull'),
      valCores: document.getElementById('val-cores'),
      valCharted: document.getElementById('val-charted'),
      valCycles: document.getElementById('val-cycles'),
      valSpeed: document.getElementById('val-speed'),
      btnChart: document.getElementById('btn-chart'),
      btnScan: document.getElementById('btn-scan'),
      btnMute: document.getElementById('btn-mute'),
      minimapFrame: document.getElementById('minimap-frame'),
      minimapCanvas: document.getElementById('minimap-canvas'),
      minimapCaption: document.getElementById('minimap-caption'),
      chartBanner: document.getElementById('chart-banner'),
      chartRouteReadout: document.getElementById('chart-route-readout'),
      chartLegend: document.getElementById('chart-legend'),
      discoveryCard: document.getElementById('discovery-card'),
      cardKicker: document.getElementById('card-kicker'),
      cardTitle: document.getElementById('card-title'),
      cardBody: document.getElementById('card-body'),
      cardMeta: document.getElementById('card-meta'),
      upgradeRack: document.getElementById('upgrade-rack'),
      upgradeChoices: document.getElementById('upgrade-choices'),
      proximityPrompt: document.getElementById('proximity-prompt'),
      upgradeChips: document.getElementById('upgrade-chips'),
      logCount: document.getElementById('log-count'),
      logList: document.getElementById('log-list'),
      titleOverlay: document.getElementById('title-overlay'),
      debriefOverlay: document.getElementById('debrief-overlay'),
      debriefKicker: document.getElementById('debrief-kicker'),
      debriefTitle: document.getElementById('debrief-title'),
      debriefRank: document.getElementById('debrief-rank'),
      debriefStats: document.getElementById('debrief-stats'),
      debriefLogList: document.getElementById('debrief-log-list'),
      debriefUpgradesList: document.getElementById('debrief-upgrades-list'),
      debriefVerdict: document.getElementById('debrief-verdict'),
    };
    this.minimapCtx = this.els.minimapCanvas ? this.els.minimapCanvas.getContext('2d') : null;
    this.lastLogSignature = '';
    this.lastCardSignature = '';
    this.lastUpgradesSignature = '';
    this.lastDebriefShown = false;
  }

  update(state, timeSec) {
    const { ship, sector, log, scanner } = state;

    if (this.els.sectorSubtitle) {
      this.els.sectorSubtitle.textContent = `${sector.name.toUpperCase()} • SECTOR #${sector.seed}`;
    }

    // Fuel & Hull bars
    const fuelPct = Math.max(0, Math.min(100, Math.round((ship.fuel / ship.maxFuel) * 100)));
    const hullPct = Math.max(0, Math.min(100, Math.round((ship.hull / ship.maxHull) * 100)));
    this.els.valFuel.textContent = `${fuelPct}%`;
    this.els.barFuel.style.width = `${fuelPct}%`;
    this.els.barFuel.classList.toggle('low', fuelPct <= 25);

    this.els.valHull.textContent = `${hullPct}%`;
    this.els.barHull.style.width = `${hullPct}%`;
    this.els.barHull.classList.toggle('warn', hullPct <= 60 && hullPct > 30);
    this.els.barHull.classList.toggle('low', hullPct <= 30);

    // Data Cores & Cycles
    this.els.valCores.textContent = `${log.coresCollected} / ${sector.totalCoresPossible}`;
    this.els.valCharted.textContent = `${log.worldsCharted} / ${sector.bodies.length} CHARTED`;
    this.els.valCycles.textContent = `${ship.cycles.toFixed(1)} / ${sector.maxCycles}`;
    const speed = Math.hypot(ship.vx, ship.vy);
    this.els.valSpeed.textContent = `VEL ${speed.toFixed(0)} m/s`;

    // Button states
    this.els.btnChart.classList.toggle('active', state.chartMode);
    this.els.btnMute.classList.toggle('active', !state.muted);
    this.els.btnMute.innerHTML = `<span class="kbd">N</span> ${state.muted ? 'MUTE' : 'SFX'}`;

    // Chart mode banner & minimap visibility
    this.els.chartBanner.classList.toggle('hidden', !state.chartMode || log.expeditionEnded);
    if (this.els.chartLegend) {
      this.els.chartLegend.classList.toggle('hidden', !state.chartMode || log.expeditionEnded);
    }
    this.els.minimapFrame.classList.toggle('hidden', state.chartMode || log.expeditionEnded);
    if (state.chartMode) {
      const wp = findBodyById(sector, ship.waypointBodyId) || findBodyById(sector, 'rift-gate');
      const dist = wp ? Math.round(Math.hypot(wp.x - ship.x, wp.y - ship.y)) : 0;
      const estFuel = Math.min(99, Math.max(8, Math.round(dist * 0.028)));
      this.els.chartRouteReadout.textContent = wp
        ? `PLOTTED ROUTE: ${wp.name.toUpperCase()} • DIST ${dist}m • EST ΔV ~${estFuel}% • CLICK ANY BODY TO RE-PLOT`
        : 'CLICK ANY BODY TO PLOT SLINGSHOT WAYPOINT • DASHED RING SHOWS CURRENT FUEL ENVELOPE';
    } else if (!log.expeditionEnded) {
      const wp = findBodyById(sector, ship.waypointBodyId);
      if (this.els.minimapCaption) {
        if (wp) {
          const dist = Math.round(Math.hypot(wp.x - ship.x, wp.y - ship.y));
          this.els.minimapCaption.textContent = `WP: ${wp.name.split(' ')[0].toUpperCase()} ${dist}m`;
        } else {
          this.els.minimapCaption.textContent = 'RADAR • LIVE';
        }
      }
      this.drawMinimap(state, timeSec);
    }

    // Proximity action prompt
    this.renderProximityPrompt(state);

    // Discovery & Upgrade card
    this.renderDiscoveryCard(state);

    // Installed upgrades chips
    const upSig = log.upgradesInstalled.join(',');
    if (upSig !== this.lastUpgradesSignature) {
      this.lastUpgradesSignature = upSig;
      this.renderUpgradeChips(log.upgradesInstalled);
    }

    // Discovery log list
    const logSig = log.entries.map((e) => e.id).join(',');
    if (logSig !== this.lastLogSignature) {
      this.lastLogSignature = logSig;
      this.renderDiscoveryLog(log.entries);
    }

    // Title & Debrief modals
    this.els.titleOverlay.classList.toggle('hidden', !state.showTitle);
    const shouldShowDebrief = Boolean(log.expeditionEnded && !state.inspectingAfterDebrief);
    this.els.debriefOverlay.classList.toggle('hidden', !shouldShowDebrief);
    if (shouldShowDebrief && !this.lastDebriefShown) {
      this.lastDebriefShown = true;
      this.renderDebrief(state);
    } else if (!shouldShowDebrief) {
      this.lastDebriefShown = false;
    }
  }

  renderProximityPrompt(state) {
    const el = this.els.proximityPrompt;
    if (state.chartMode || state.log.expeditionEnded || state.showTitle) {
      el.classList.add('hidden');
      return;
    }
    const { ship, scanner, sector } = state;
    if (ship.hazardLevel > 0.1) {
      el.textContent = `THERMAL WARNING: ${ship.hazardSource?.toUpperCase() || 'CORONA'} — PULL AWAY OR INSTALL THERMAL PLATING`;
      el.classList.remove('hidden');
      return;
    }
    if (ship.skimmingBodyId) {
      const b = findBodyById(sector, ship.skimmingBodyId);
      el.textContent = `SKIMMING ${b?.name.toUpperCase()} ATMOSPHERE — FUEL ΔV RECHARGING (HOLD [E] TO BOOST)`;
      el.classList.remove('hidden');
      return;
    }
    if (scanner.activeSurveyBodyId) {
      const b = findBodyById(sector, scanner.activeSurveyBodyId);
      const pct = Math.round((b?.surveyProgress ?? 0) * 100);
      el.textContent = `ORBITAL SURVEY LOCKED: ${b?.name.toUpperCase()} (${pct}%) — HOLD [E] TO ACCELERATE`;
      el.classList.remove('hidden');
      return;
    }
    const gate = findBodyById(sector, 'rift-gate');
    if (gate && gate.revealed && Math.hypot(ship.x - gate.x, ship.y - gate.y) <= gate.surveyRadius) {
      const req = gate.requiredCoresToActivate ?? 4;
      const need = Math.max(0, req - state.log.coresCollected);
      if (need > 0) {
        el.textContent = `OUTER RIFT JUMP GATE — COLLECT ${need} MORE DATA CORE${need > 1 ? 'S' : ''} TO IGNITE`;
        el.classList.remove('hidden');
        return;
      }
    }
    el.classList.add('hidden');
  }

  renderDiscoveryCard(state) {
    const card = state.log.activeCard;
    const hide = !card || state.log.expeditionEnded || state.showTitle || state.chartMode;
    this.els.discoveryCard.classList.toggle('hidden', hide);
    if (hide) return;

    const sig = JSON.stringify({
      k: card.kicker,
      t: card.title,
      m: card.metaPills,
      c: (card.choices || []).map((u) => u.id),
    });
    if (sig === this.lastCardSignature) return;
    this.lastCardSignature = sig;

    this.els.cardKicker.textContent = card.kicker;
    this.els.cardTitle.textContent = card.title;
    this.els.cardBody.textContent = card.body;

    this.els.cardMeta.innerHTML = '';
    for (const pillText of card.metaPills || []) {
      const span = document.createElement('span');
      const cls = pillText.includes('FUEL') ? 'meta-pill emerald' : pillText.includes('CORE') ? 'meta-pill gold' : 'meta-pill';
      span.className = cls;
      span.textContent = pillText;
      this.els.cardMeta.appendChild(span);
    }

    const choices = card.choices || [];
    this.els.upgradeRack.classList.toggle('hidden', choices.length === 0);
    this.els.upgradeChoices.innerHTML = '';
    choices.forEach((upg, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `upgrade-btn${upg.id === card.featuredUpgradeId ? ' featured' : ''}`;
      btn.innerHTML = `
        <div>
          <div class="upgrade-btn-name">${upg.name}</div>
          <div class="upgrade-btn-desc">${upg.description}</div>
        </div>
        <span class="upgrade-btn-key">[${idx + 1}]</span>
      `;
      btn.addEventListener('click', () => {
        if (this.callbacks.onSelectUpgrade) {
          this.callbacks.onSelectUpgrade(upg.id);
        }
      });
      this.els.upgradeChoices.appendChild(btn);
    });
  }

  renderUpgradeChips(installedIds) {
    this.els.upgradeChips.innerHTML = '';
    if (!installedIds || installedIds.length === 0) {
      const base = document.createElement('span');
      base.className = 'chip chip-base';
      base.textContent = 'ISV MERIDIAN-IV • STOCK DRIVE';
      this.els.upgradeChips.appendChild(base);
      return;
    }
    for (const id of installedIds) {
      const spec = UPGRADE_CATALOG.find((u) => u.id === id);
      if (!spec) continue;
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = `${spec.shortName} (${spec.tag})`;
      this.els.upgradeChips.appendChild(chip);
    }
  }

  renderDiscoveryLog(entries) {
    this.els.logCount.textContent = `${entries.length} ${entries.length === 1 ? 'ENTRY' : 'ENTRIES'}`;
    this.els.logList.innerHTML = '';
    if (entries.length === 0) {
      const li = document.createElement('li');
      li.className = 'log-empty';
      li.textContent = 'Press [SPACE] to emit a spectral scan pulse, then orbit sites to chart discoveries.';
      this.els.logList.appendChild(li);
      return;
    }
    const visible = entries.slice(0, 4);
    for (const item of visible) {
      const li = document.createElement('li');
      li.className = `log-item${item.anomaly ? ' anomaly' : item.fuelSource ? ' fuel' : ''}`;
      li.innerHTML = `
        <div class="log-item-body">
          <div class="log-item-head">
            <span class="log-item-name">${item.name}</span>
            <span class="log-item-tag">${item.tag}</span>
          </div>
          <div class="log-item-note">${item.summary}</div>
        </div>
      `;
      this.els.logList.appendChild(li);
    }
  }

  renderDebrief(state) {
    const summary = buildDebriefSummary(state.log, state.ship, state.sector);
    this.els.debriefKicker.textContent = `EXPEDITION COMPLETE • ${state.sector.name.toUpperCase()} SECTOR #${state.sector.seed}`;
    this.els.debriefTitle.textContent = summary.title;
    this.els.debriefRank.textContent = summary.rank;

    this.els.debriefStats.innerHTML = `
      <div class="stat-card">
        <div class="stat-card-label">WORLDS CHARTED</div>
        <div class="stat-card-value">${summary.chartedText}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">ANOMALIES DECODED</div>
        <div class="stat-card-value gold">${summary.anomaliesText}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">FUEL EFFICIENCY</div>
        <div class="stat-card-value emerald">${summary.efficiencyText}</div>
      </div>
      <div class="stat-card">
        <div class="stat-card-label">DATA CORES / CYCLES</div>
        <div class="stat-card-value">${summary.coresText}</div>
      </div>
    `;

    this.els.debriefLogList.innerHTML = '';
    const logSlice = summary.entries.slice(0, 6);
    for (const item of logSlice) {
      const li = document.createElement('li');
      li.className = `debrief-log-row${item.anomaly ? ' anomaly' : ''}`;
      li.innerHTML = `<strong>${item.name}</strong><span>${item.summary}</span>`;
      this.els.debriefLogList.appendChild(li);
    }

    this.els.debriefUpgradesList.innerHTML = '';
    if (summary.installedUpgrades.length === 0) {
      const li = document.createElement('li');
      li.className = 'debrief-upgrade-row';
      li.innerHTML = '<strong>Stock Meridian-IV Hull</strong><span>Completed expedition without field retrofits.</span>';
      this.els.debriefUpgradesList.appendChild(li);
    } else {
      for (const upg of summary.installedUpgrades) {
        const li = document.createElement('li');
        li.className = 'debrief-upgrade-row';
        li.innerHTML = `<strong>${upg.name}</strong><span>${upg.description}</span>`;
        this.els.debriefUpgradesList.appendChild(li);
      }
    }

    this.els.debriefVerdict.textContent = summary.verdict;
  }

  drawMinimap(state, timeSec) {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const size = 144;
    const half = size * 0.5;
    const scale = (half - 10) / state.sector.radius;

    ctx.clearRect(0, 0, size, size);

    // Concentric astrolabe rings
    ctx.strokeStyle = 'rgba(77, 226, 240, 0.2)';
    ctx.lineWidth = 1;
    for (const frac of [0.33, 0.66, 0.95]) {
      ctx.beginPath();
      ctx.arc(half, half, (half - 6) * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle sweeping radar hand
    const sweepAngle = (timeSec * 0.9) % (Math.PI * 2);
    ctx.strokeStyle = 'rgba(77, 226, 240, 0.35)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.lineTo(half + Math.cos(sweepAngle) * (half - 6), half + Math.sin(sweepAngle) * (half - 6));
    ctx.stroke();

    // Central star dot
    ctx.fillStyle = '#ffae42';
    ctx.beginPath();
    ctx.arc(half, half, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Active scan pulses on radar
    for (const pulse of state.scanner.pulses) {
      ctx.strokeStyle = `rgba(77, 226, 240, ${pulse.alpha * 0.85})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(half + pulse.x * scale, half + pulse.y * scale, pulse.radius * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Bodies
    for (const body of state.sector.bodies) {
      const bx = half + body.x * scale;
      const by = half + body.y * scale;
      if (!body.revealed) {
        ctx.fillStyle = 'rgba(164, 114, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.fillStyle = body.surveyed ? '#52e3a4' : body.anomaly ? '#f0be64' : body.fuelSource ? '#5ce1e6' : '#dce8ff';
      ctx.beginPath();
      ctx.arc(bx, by, body.anomaly ? 3.5 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ship directional chevron on radar
    const sx = half + state.ship.x * scale;
    const sy = half + state.ship.y * scale;
    ctx.save();
    ctx.translate(sx, sy);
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
