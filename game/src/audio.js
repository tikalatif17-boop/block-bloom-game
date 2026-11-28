// All sound is synthesised with WebAudio while you play: filtered noise for digging and placing,
// arpeggios when something blooms, chimes for harvests, a low swell at the Beacon. No audio files
// ship with the game and nothing is fetched.
const MASTER_GAIN = 0.34;
const SILENCE = 0.0001;

export class SoundBoard {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.noise = null;
  }

  // Browsers only start audio after a gesture: Start and every click call this.
  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) {
        this.enabled = false;
        return;
      }
      try {
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = MASTER_GAIN;
        this.master.connect(this.ctx.destination);
        this.noise = this.makeNoiseBuffer();
      } catch {
        // A locked-down browser can refuse an audio context: carry on in silence.
        this.enabled = false;
        this.ctx = null;
        this.master = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  makeNoiseBuffer() {
    const length = Math.floor(this.ctx.sampleRate * 0.5);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  // A browser can close the context (a page restored from the back/forward cache); every sound
  // checks this so a stale board falls silent instead of throwing.
  get ready() {
    return Boolean(this.ctx && this.master && this.ctx.state !== 'closed');
  }

  get now() {
    return this.ready ? this.ctx.currentTime : 0;
  }

  tone({ freq, to, type = 'sine', duration = 0.18, gain = 0.3, delay = 0 }) {
    if (!this.ready || !(duration > 0)) return;
    // Exponential ramps cannot touch zero, so the floor keeps quiet sounds legal.
    const peak = Math.max(0.0002, gain);
    const t0 = this.now + Math.max(0, delay);
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + duration);
    env.gain.setValueAtTime(SILENCE, t0);
    env.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(SILENCE, t0 + duration);
    osc.connect(env).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  burst({ duration = 0.16, gain = 0.28, filter = 1400, sweep = 0, delay = 0 }) {
    if (!this.ready || !this.noise || !(duration > 0)) return;
    const t0 = this.now + Math.max(0, delay);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(filter, t0);
    if (sweep) band.frequency.exponentialRampToValueAtTime(Math.max(80, filter + sweep), t0 + duration);
    band.Q.value = 1.2;
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(Math.max(0.0002, gain), t0);
    env.gain.exponentialRampToValueAtTime(SILENCE, t0 + duration);
    src.connect(band).connect(env).connect(this.master);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  breakBlock(id) {
    const pitch = id === 8 ? 2200 : 700 + (id % 5) * 120;
    this.burst({ filter: pitch, gain: 0.24, duration: 0.14, sweep: -400 });
    this.tone({ freq: 180 + (id % 4) * 40, to: 90, type: 'triangle', duration: 0.1, gain: 0.1 });
  }

  placeBlock() {
    this.burst({ filter: 900, gain: 0.2, duration: 0.09, sweep: 500 });
    this.tone({ freq: 300, to: 420, type: 'square', duration: 0.07, gain: 0.07 });
  }

  sprout() {
    this.tone({ freq: 520, to: 760, type: 'sine', duration: 0.16, gain: 0.12 });
  }

  bloomFlower() {
    [660, 880, 1180].forEach((f, i) => this.tone({ freq: f, type: 'sine', duration: 0.22, gain: 0.14, delay: i * 0.07 }));
  }

  bloomTree() {
    [330, 494, 660, 880].forEach((f, i) => {
      this.tone({ freq: f, type: 'triangle', duration: 0.4, gain: 0.13, delay: i * 0.09 });
    });
  }

  harvest(points) {
    const base = points >= 15 ? 990 : 720;
    this.tone({ freq: base, to: base * 1.5, type: 'sine', duration: 0.12, gain: 0.16 });
    this.tone({ freq: base * 2, type: 'sine', duration: 0.18, gain: 0.07, delay: 0.05 });
  }

  crystal() {
    [1046, 1318, 1568, 2093].forEach((f, i) => this.tone({ freq: f, type: 'sine', duration: 0.3, gain: 0.12, delay: i * 0.06 }));
  }

  jump() {
    this.tone({ freq: 260, to: 420, type: 'sine', duration: 0.11, gain: 0.06 });
  }

  hurt() {
    this.tone({ freq: 220, to: 70, type: 'sawtooth', duration: 0.28, gain: 0.16 });
    this.burst({ filter: 500, gain: 0.18, duration: 0.2, sweep: -300 });
  }

  win() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone({ freq: f, type: 'triangle', duration: 0.5, gain: 0.16, delay: i * 0.13 }));
  }

  lose() {
    [392, 311, 247, 175].forEach((f, i) => this.tone({ freq: f, to: f * 0.92, type: 'sine', duration: 0.55, gain: 0.16, delay: i * 0.16 }));
  }

  beacon() {
    this.tone({ freq: 132, to: 164, type: 'sine', duration: 1.4, gain: 0.1 });
    this.tone({ freq: 264, type: 'sine', duration: 1.1, gain: 0.06, delay: 0.1 });
  }
}
