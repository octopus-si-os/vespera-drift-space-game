// Offline procedural WebAudio synthesizer for Solis Cinder (user-gesture safe, zero external assets)

export class AudioSynth {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.thrusterGain = null;
    this.thrusterOsc = null;
    this.ready = false;
  }

  unlock() {
    if (this.ready || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.initThrusterBed();
      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  initThrusterBed() {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 54;
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    gain.gain.value = 0.0001;
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    this.thrusterOsc = osc;
    this.thrusterGain = gain;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.thrusterGain && this.ctx && this.muted) {
      this.thrusterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  updateThruster(intensity) {
    if (!this.ready || !this.ctx || !this.thrusterGain || !this.thrusterOsc) return;
    const t = this.ctx.currentTime;
    if (this.muted) {
      this.thrusterGain.gain.setTargetAtTime(0.0001, t, 0.05);
      return;
    }
    const c = Math.max(0, Math.min(1, intensity));
    this.thrusterGain.gain.setTargetAtTime(c > 0.05 ? 0.035 * c : 0.0001, t, 0.06);
    this.thrusterOsc.frequency.setTargetAtTime(50 + c * 38, t, 0.08);
  }

  playTone(type, f0, f1, dur, peak, delay = 0) {
    if (this.muted || !this.ready || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  playChord(type, freqs, dur, peak, step) {
    freqs.forEach((f, i) => this.playTone(type, f, f, dur, peak, i * step));
  }

  playScanPulse() { this.playTone('sine', 740, 240, 0.58, 0.08); }
  playEchoPing(isAnomaly = false) { const f = isAnomaly ? 1046.5 : 880; this.playTone('triangle', f, f * 1.18, 0.3, 0.055); }
  playDiscoveryChord(isAnomaly = false) { this.playChord('sine', isAnomaly ? [329.63, 440, 554.37, 659.25, 880] : [293.66, 369.99, 440, 587.33], 0.9, 0.055, 0.07); }
  playUpgradeInstall() { this.playChord('triangle', [523.25, 659.25, 783.99, 1046.5], 0.42, 0.06, 0.055); }
  playSkimShimmer() { this.playTone('sine', 420, 620, 0.2, 0.024); }
  playRoverHop() { this.playTone('sawtooth', 160, 320, 0.18, 0.04); }
  playCoreDrill() { this.playTone('triangle', 520, 680, 0.14, 0.03); }
}
