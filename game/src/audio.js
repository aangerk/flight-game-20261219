// Emberwing Post — every sound is synthesised with WebAudio: the little
// radial engine, slipstream wind, beacon chimes and the hangar piano.
// No audio files, no network.
export class SoundBank {
  constructor() {
    this.ctx = null; this.muted = false;
    this.engineOsc = null; this.engineGain = null;
    this.windGain = null;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    // Engine: two detuned saws through a lowpass, pitch follows RPM.
    this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 2;
    this.engineOsc = this.ctx.createOscillator(); this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = this.ctx.createOscillator(); this.engineOsc2.type = 'square';
    const g2 = this.ctx.createGain(); g2.gain.value = 0.35;
    this.engineOsc.connect(lp); this.engineOsc2.connect(g2); g2.connect(lp);
    lp.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();
    // Wind: looping filtered noise, gain follows airspeed.
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
    this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0;
    src.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master);
    src.start();
  }
  setFlight(rpm01, speed01, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 42 + rpm01 * 95;
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(f * 1.5 + 2, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + rpm01 * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(flying ? speed01 * 0.11 : 0, t, 0.2);
  }
  tone(freq, dur, type = 'sine', vol = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  ring(perfect) { // beacon chime: two bright notes, a third if centred
    this.tone(880, 0.5, 'sine', 0.18);
    this.tone(1318, 0.65, 'sine', 0.16, 0.09);
    if (perfect) this.tone(1760, 0.8, 'triangle', 0.16, 0.18);
  }
  warn() { this.tone(196, 0.22, 'square', 0.07); }
  click() { this.tone(660, 0.09, 'triangle', 0.1); }
  thump() { this.tone(72, 0.35, 'sine', 0.3, 0, 38); }
  crash() {
    this.tone(110, 0.9, 'sawtooth', 0.22, 0, 30);
    this.tone(55, 1.1, 'sine', 0.32, 0, 26);
  }
  fanfare() { // dawn-mail arpeggio in D major
    [587, 740, 880, 1175, 880, 1175].forEach((f, i) =>
      this.tone(f, 0.85, 'triangle', 0.15, i * 0.14));
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
