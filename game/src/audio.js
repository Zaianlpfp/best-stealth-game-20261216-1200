// audio.js — procedural WebAudio: a slow nocturne pad, an alert pulse, and every sound effect.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.alertLevel = 0;       // 0 calm .. 1 hunted; drives the pulse layer
    this.chordTimer = 0;
    this.chordStep = 0;
    this.pulseTimer = 0;
    this.keyRoot = 110;        // A2; each mission retunes the pad
  }

  ensureStarted() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    this.padGain = this.ctx.createGain();
    this.padGain.gain.value = 0.16;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    this.padGain.connect(filter).connect(this.master);
    this.padFilter = filter;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.9;
  }

  setMissionKey(rootHz) { this.keyRoot = rootHz; }

  // Called every frame; schedules pad chords and the alert heartbeat.
  update(dt) {
    if (!this.ctx || this.muted) return;
    this.chordTimer -= dt;
    if (this.chordTimer <= 0) {
      this.chordTimer = 4.6;
      this.playPadChord();
    }
    if (this.alertLevel > 0.05) {
      this.pulseTimer -= dt;
      if (this.pulseTimer <= 0) {
        this.pulseTimer = 0.95 - this.alertLevel * 0.45;
        this.tone(this.keyRoot / 2, 0.16, "sine", 0.20 + this.alertLevel * 0.22);
        this.tone(this.keyRoot * 3, 0.05, "triangle", 0.03 + this.alertLevel * 0.05);
      }
    }
    if (this.padFilter) this.padFilter.frequency.value = 750 + this.alertLevel * 1400;
  }

  playPadChord() {
    // A minor nocturne: i – VI – III – VII, voiced as soft detuned triangles.
    const progressions = [[0, 3, 7, 12], [-4, 0, 3, 8], [3, 7, 10, 15], [-2, 2, 5, 10]];
    const chord = progressions[this.chordStep % progressions.length];
    this.chordStep += 1;
    const now = this.ctx.currentTime;
    for (const semis of chord) {
      const freq = this.keyRoot * Math.pow(2, semis / 12);
      for (const detune of [-4, 4]) {
        const osc = this.ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.value = freq;
        osc.detune.value = detune;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(0.05, now + 1.4);
        g.gain.linearRampToValueAtTime(0.0001, now + 5.4);
        osc.connect(g).connect(this.padGain);
        osc.start(now);
        osc.stop(now + 5.6);
      }
    }
  }

  tone(freq, dur, type = "sine", vol = 0.15, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  noise(dur, vol, filterFreq, type = "lowpass", delay = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(filter).connect(g).connect(this.master);
    src.start(now);
  }

  // ---- named effects -------------------------------------------------------
  uiClick() { this.tone(660, 0.07, "triangle", 0.08); }
  uiBack() { this.tone(392, 0.09, "triangle", 0.08); }
  step(sneaking, sprinting) {
    this.noise(0.06, sneaking ? 0.012 : sprinting ? 0.07 : 0.035, sneaking ? 500 : 900);
  }
  splash() { this.noise(0.16, 0.09, 1400, "bandpass"); }
  throwStone() { this.noise(0.12, 0.05, 2400, "highpass"); }
  stoneLand() { this.tone(190, 0.08, "square", 0.06, 90); this.noise(0.05, 0.08, 1800); }
  decoyBeep() { this.tone(1244, 0.09, "square", 0.07); }
  smokePop() { this.noise(0.5, 0.16, 700); }
  empZap() { this.tone(1800, 0.28, "sawtooth", 0.10, 120); this.noise(0.22, 0.10, 3200, "highpass"); }
  takedown() { this.noise(0.14, 0.20, 420); this.tone(82, 0.22, "sine", 0.28, 48); }
  bodyDrag() { this.noise(0.2, 0.05, 380); }
  pickup() { this.tone(880, 0.12, "triangle", 0.12); this.tone(1318, 0.18, "triangle", 0.12, null, 0.09); }
  keycard() { this.tone(1046, 0.08, "square", 0.06); this.tone(1568, 0.12, "square", 0.06, null, 0.08); }
  doorOpen() { this.noise(0.28, 0.06, 600); }
  lockedBuzz() { this.tone(140, 0.16, "square", 0.10); }
  hackTick() { this.tone(900 + Math.random() * 700, 0.04, "square", 0.035); }
  hackDone() { [660, 880, 1108, 1318].forEach((f, i) => this.tone(f, 0.14, "triangle", 0.11, null, i * 0.08)); }
  sabotageBoom() { this.noise(0.7, 0.30, 240); this.tone(58, 0.7, "sine", 0.34, 34); }
  suspicious() { this.tone(523, 0.12, "triangle", 0.10); this.tone(659, 0.14, "triangle", 0.10, null, 0.1); }
  spotted() { this.tone(988, 0.16, "sawtooth", 0.14); this.tone(988, 0.2, "sawtooth", 0.14, null, 0.18); }
  alarmBell() { for (let i = 0; i < 3; i++) this.tone(1174, 0.3, "triangle", 0.12, null, i * 0.34); }
  laserTrip() { this.tone(1568, 0.3, "square", 0.10, 784); }
  caught() { this.tone(220, 0.7, "sawtooth", 0.16, 55); this.noise(0.4, 0.14, 500); }
  missionClear() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.34, "triangle", 0.13, null, i * 0.13)); }
  gradeSting(grade) {
    const base = { S: 1046, A: 880, B: 659, C: 523, D: 392 }[grade] || 523;
    this.tone(base, 0.5, "triangle", 0.16);
    this.tone(base * 1.5, 0.6, "triangle", 0.12, null, 0.12);
  }
}
