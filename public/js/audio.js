class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.nitroGain = null;
    this.nitroFilter = null;
    this.running = false;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted && this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      if (this.nitroGain) this.nitroGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    }
  }

  startEngine(soundType = 'v8') {
    this.unlock();
    if (!this.ctx || this.running) return;

    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    const profiles = {
      i4: { w1: 'sawtooth', w2: 'triangle', ratio: 2.0, freq: 58 },
      v6: { w1: 'sawtooth', w2: 'sawtooth', ratio: 1.5, freq: 52 },
      v8: { w1: 'sawtooth', w2: 'square', ratio: 0.5, freq: 38 },
      v10: { w1: 'sawtooth', w2: 'sawtooth', ratio: 2.02, freq: 55 },
      funny: { w1: 'sawtooth', w2: 'square', ratio: 0.52, freq: 32 },
      hyper: { w1: 'sawtooth', w2: 'triangle', ratio: 2.5, freq: 64 },
    };
    const p = profiles[soundType] || profiles.v8;

    osc1.type = p.w1;
    osc2.type = p.w2;
    osc1.frequency.setValueAtTime(p.freq, now);
    osc2.frequency.setValueAtTime(p.freq * p.ratio, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, now);
    filter.Q.setValueAtTime(2.6, now);

    gain.gain.setValueAtTime(0.0001, now);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    osc1.start(now);
    osc2.start(now);

    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;
    this.engineFilter = filter;
    this.engineGain = gain;
    this.engineProfile = p;

    // Continuous nitro jet noise node
    const bufSize = this.ctx.sampleRate * 1.5;
    const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;

    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.setValueAtTime(700, now);
    nFilter.Q.setValueAtTime(0.8, now);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);

    noise.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.ctx.destination);
    noise.start(now);

    this.nitroSource = noise;
    this.nitroFilter = nFilter;
    this.nitroGain = nGain;
    this.running = true;
  }

  updateEngine(rpm, throttle, nitroActive, active) {
    if (!this.running || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.muted || !active) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      this.nitroGain.gain.setTargetAtTime(0.0001, now, 0.06);
      return;
    }

    const base = this.engineProfile.freq;
    const freq = base * (1 + rpm * 3.1 + (nitroActive ? 0.45 : 0));
    this.engineOsc1.frequency.setTargetAtTime(freq, now, 0.03);
    this.engineOsc2.frequency.setTargetAtTime(freq * this.engineProfile.ratio, now, 0.03);
    this.engineFilter.frequency.setTargetAtTime(280 + rpm * 1450 + throttle * 420 + (nitroActive ? 900 : 0), now, 0.04);
    this.engineGain.gain.setTargetAtTime(0.025 + throttle * 0.048 + rpm * 0.022, now, 0.04);

    if (nitroActive) {
      this.nitroGain.gain.setTargetAtTime(0.095, now, 0.05);
      this.nitroFilter.frequency.setTargetAtTime(950 + rpm * 700, now, 0.06);
    } else {
      this.nitroGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }
  }

  stopEngine() {
    if (!this.running) return;
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.nitroSource?.stop();
    } catch {
      // ignore
    }
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.nitroSource = null;
    this.nitroFilter = null;
    this.nitroGain = null;
    this.running = false;
  }

  playTone(freq, dur, type = 'sine', vol = 0.09, endFreq = null) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  beep(isGo = false) {
    if (isGo) {
      this.playTone(880, 0.28, 'triangle', 0.14, 1180);
      setTimeout(() => this.playTone(1320, 0.22, 'sine', 0.1), 50);
    } else {
      this.playTone(440, 0.14, 'triangle', 0.11, 390);
    }
  }

  shiftPop(perfect = false) {
    // Exhaust pop + turbo flutter
    this.playTone(perfect ? 190 : 120, 0.08, 'sawtooth', 0.09, 55);
    if (perfect) {
      setTimeout(() => this.playTone(760, 0.12, 'triangle', 0.09, 1220), 25);
    }
  }

  launchScreech(perfect = false) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // Filtered noise tire chirp/burnout
    const len = Math.floor(this.ctx.sampleRate * (perfect ? 0.42 : 0.28));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(perfect ? 1900 : 1400, now);
    f.Q.setValueAtTime(4.5, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(perfect ? 0.14 : 0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (perfect ? 0.42 : 0.28));
    src.connect(f); f.connect(g); g.connect(this.ctx.destination);
    src.start(now);

    if (perfect) {
      // Sub-bass torque hook punch + bright perfect chime
      this.playTone(135, 0.26, 'sine', 0.22, 46);
      setTimeout(() => this.playTone(880, 0.2, 'triangle', 0.11, 1320), 40);
    } else {
      this.playTone(300, 0.18, 'triangle', 0.07, 190);
    }
  }

  wheelieLand() {
    this.playTone(95, 0.14, 'sine', 0.14, 42);
  }

  nitroBurst() {
    this.playTone(180, 0.25, 'sawtooth', 0.1, 680);
  }

  victory() {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.22, 'triangle', 0.11), i * 85);
    });
  }

  defeat() {
    [360, 310, 245].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.24, 'sawtooth', 0.065), i * 110);
    });
  }

  click() {
    this.playTone(620, 0.05, 'triangle', 0.06, 820);
  }

  cardReveal(rarity = 'common') {
    const map = { common: 520, rare: 660, epic: 820, legendary: 1040 };
    const f = map[rarity] || 520;
    this.playTone(f, 0.18, 'triangle', 0.11, f * 1.25);
    if (rarity === 'epic' || rarity === 'legendary') {
      setTimeout(() => this.playTone(f * 1.5, 0.28, 'sine', 0.09), 70);
    }
  }

  upgrade() {
    [440, 554, 659, 880].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.18, 'triangle', 0.1), i * 60);
    });
  }
}

export const sound = new SoundEngine();
