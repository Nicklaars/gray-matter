// All sound is synthesised, so there is nothing to download.
export class Audio {
  constructor() { this.ctx = null; this.vol = { master: .8, sfx: .9, music: .5 }; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.ctx = new C(); this.master = c.createGain(); const lim = c.createDynamicsCompressor(); this.master.connect(lim); lim.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master); this.music = c.createGain(); this.music.connect(this.master);
    // small-room echo shared by effects
    const len = c.sampleRate * 1.1, ir = c.createBuffer(2, len, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4); }
    const rv = c.createConvolver(); rv.buffer = ir; const rg = c.createGain(); rg.gain.value = .22; this.sfx.connect(rv); rv.connect(rg); rg.connect(this.master);
    const nb = this.nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.apply(); this.ambience();
  }
  apply() { if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(this.vol.master, t, .03); this.sfx.gain.setTargetAtTime(this.vol.sfx, t, .03); this.music.gain.setTargetAtTime(this.vol.music, t, .03); }
  tone(f0, f1, d, o = {}) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (o.at || 0), g = c.createGain(), s = c.createOscillator(); s.type = o.type || 'sine'; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + d);
    const v = o.v ?? .2; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + (o.a ?? .005)); g.gain.exponentialRampToValueAtTime(.0004, t + d); s.connect(g); g.connect(o.out || this.sfx); s.start(t); s.stop(t + d + .02);
  }
  noise(f0, f1, d, o = {}) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (o.at || 0), g = c.createGain(), s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = this.nb; s.loop = true; f.type = o.type || 'bandpass'; f.Q.value = o.q ?? 1; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d);
    const v = o.v ?? .2; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + (o.a ?? .004)); g.gain.exponentialRampToValueAtTime(.0004, t + d); s.connect(f); f.connect(g); g.connect(this.sfx); s.start(t, Math.random()); s.stop(t + d + .02);
  }
  ambience() {
    const c = this.ctx, lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320; lp.connect(this.music);
    const hum = c.createGain(); hum.gain.value = .10; hum.connect(lp); for (const f of [49, 49.4, 98.2, 146.6]) { const o = c.createOscillator(); o.type = f > 90 ? 'sine' : 'triangle'; o.frequency.value = f; const g = c.createGain(); g.gain.value = f > 90 ? .25 : .7; o.connect(g); g.connect(hum); o.start(); }
    const n = c.createBufferSource(); n.buffer = this.nb; n.loop = true; const nf = c.createBiquadFilter(); nf.type = 'lowpass'; nf.frequency.value = 210; const ng = c.createGain(); ng.gain.value = .11; n.connect(nf); nf.connect(ng); ng.connect(this.music); n.start();
    const chords = [[220, 261.6, 329.6], [196, 246.9, 293.7], [174.6, 220, 329.6], [164.8, 246.9, 293.7]]; let k = 0;
    const pad = () => { if (this.ctx.state === 'running') { const t = c.currentTime; for (const f of chords[k % 4]) for (const det of [-.6, .7]) { const o = c.createOscillator(), g = c.createGain(), lf = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f / 2 + det * .4; lf.type = 'lowpass'; lf.frequency.setValueAtTime(140, t); lf.frequency.linearRampToValueAtTime(520, t + 6); lf.frequency.linearRampToValueAtTime(140, t + 13); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.035, t + 5); g.gain.linearRampToValueAtTime(0, t + 13.5); o.connect(lf); lf.connect(g); g.connect(this.music); o.start(t); o.stop(t + 14); }
      if (Math.random() < .8) { const f = chords[k % 4][Math.floor(Math.random() * 3)] * 2; this.tone(f, f, 4, { v: .035, a: .02, at: 2 + Math.random() * 5, out: this.music }); } k++; } };
    pad(); this.padTimer = setInterval(pad, 9500);
  }
  step(k) { this.noise(420 + Math.random() * 200, 160, .07, { v: .09 * k, q: .8 }); this.tone(105, 60, .06, { v: .07 * k }); }
  play(e) {
    switch (e.type) {
      case 'shot': { const b = e.i ? .8 : 1; this.tone(900 * b, 160 * b, .2, { type: 'sawtooth', v: .1 }); this.noise(3000 * b, 500, .16, { v: .16 }); if (e.ok) { this.tone(180 * b, 420 * b, .35, { v: .16, at: .05 }); this.tone(360 * b, 840 * b, .3, { v: .06, at: .06, type: 'triangle' }); } else this.noise(5000, 1200, .22, { v: .12, at: .05, q: 3 }); break; }
      case 'teleport': this.noise(500, 2600, .22, { v: .18, q: .8 }); this.tone(320, 620, .2, { v: .09 }); if (e.speed > 14) this.noise(700, 260, .7, { v: .22, q: .5 }); break;
      case 'cubeport': this.noise(700, 2200, .15, { v: .1 }); break;
      case 'jump': this.noise(500, 900, .08, { v: .06 }); break;
      case 'land': this.tone(110, 45, .16, { v: Math.min(.4, .05 * e.v) }); this.noise(500, 120, .13, { v: Math.min(.25, .025 * e.v) }); break;
      case 'thud': this.tone(150, 55, .16, { v: Math.min(.4, .06 * e.v), type: 'triangle' }); this.noise(900, 200, .09, { v: .12 }); break;
      case 'grab': this.tone(300, 520, .11, { v: .1, type: 'triangle' }); break;
      case 'drop': this.tone(480, 260, .11, { v: .08, type: 'triangle' }); break;
      case 'nope': this.tone(170, 150, .09, { v: .07, type: 'square' }); break;
      case 'btnOn': this.tone(130, 80, .14, { v: .3 }); this.tone(523, 523, .14, { v: .07, at: .06, type: 'triangle' }); this.tone(784, 784, .22, { v: .07, at: .15, type: 'triangle' }); break;
      case 'btnOff': this.tone(100, 130, .12, { v: .2 }); this.tone(523, 392, .22, { v: .07, at: .05, type: 'triangle' }); break;
      case 'press': this.tone(1100, 700, .05, { v: .12, type: 'square' }); break;
      case 'tick': this.tone(e.last ? 1500 : 1050, e.last ? 1500 : 1050, .035, { v: .06, type: 'square' }); break;
      case 'timeout': this.tone(400, 200, .3, { v: .12, type: 'square' }); break;
      case 'doorOpen': this.noise(260, 900, .4, { v: .22, q: 2 }); this.tone(70, 120, .35, { v: .16, type: 'sawtooth' }); break;
      case 'doorClose': this.noise(900, 220, .4, { v: .22, q: 2 }); this.tone(75, 45, .2, { v: .3, at: .34 }); break;
      case 'rcvOn': for (const [i, f] of [392, 494, 587, 784].entries()) this.tone(f, f, .3, { v: .06, at: i * .06, type: 'triangle' }); break;
      case 'rcvOff': this.tone(587, 294, .35, { v: .08, type: 'triangle' }); break;
      case 'bridgeOn': this.tone(200, 800, .4, { v: .1, type: 'triangle' }); break;
      case 'bridgeOff': this.tone(700, 160, .35, { v: .1, type: 'triangle' }); break;
      case 'mover': this.tone(60, 90, .8, { v: .2, type: 'sawtooth', a: .1 }); this.noise(200, 350, .8, { v: .1, a: .1 }); break;
      case 'launch': this.tone(90, 420, .3, { v: .3, type: 'triangle' }); this.noise(400, 2600, .4, { v: .28 }); break;
      case 'fizzle': this.noise(6000, 900, .7, { v: .2, q: 2 }); this.tone(1400, 200, .6, { v: .06, type: 'sawtooth' }); break;
      case 'clear': this.noise(3500, 700, .35, { v: .14, q: 2 }); this.tone(600, 150, .3, { v: .1 }); break;
      case 'splash': this.noise(900, 200, .45, { v: .3 }); break;
      case 'spawn': this.tone(260, 520, .25, { v: .1 }); break;
      case 'hurt': this.noise(2600, 1500, .16, { v: .22, q: 3 }); break;
      case 'die': this.tone(320, 40, .8, { v: .25, type: 'sawtooth' }); this.noise(800, 100, .6, { v: .25 }); break;
      case 'checkpoint': this.tone(660, 660, .15, { v: .06, type: 'triangle' }); this.tone(880, 880, .25, { v: .06, at: .1, type: 'triangle' }); break;
      case 'complete': for (const [i, f] of [392, 523, 659, 784].entries()) this.tone(f, f, .7, { v: .08, at: i * .09, type: 'triangle' }); break;
      case 'ui': this.tone(720, 640, .035, { v: .05, type: 'triangle' }); break;
    }
  }
}
