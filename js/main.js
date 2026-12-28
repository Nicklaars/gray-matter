import { World, DT } from './sim.js';
import { LEVELS } from './levels.js';
import { bake } from './bake.js';
import { Renderer } from './render.js';
import { Scene } from './scene.js';
import { Audio } from './audio.js';
import { UI, fmt } from './ui.js';
import { store, keyName } from './settings.js';
import { add, mul, mad, lerp3, clamp, quatMul, quatInv, quatYawPitch, quatFromBasis, quatRot, quatRelax, mat4Basis, mat4Dir } from './vec.js';

const $ = id => document.getElementById(id), canvas = $('view');
const srgb = h => [1, 3, 5].map(i => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));

class Input {
  constructor(g) {
    this.g = g; this.down = new Set(); this.hit = new Set(); this.mx = this.my = 0; this.capture = null;
    addEventListener('keydown', e => {
      if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code === 'Escape' ? null : e.code); return; }
      if (g.state === 'play') { if (e.code !== 'F12' && e.code !== 'F11' && e.code !== 'F5') e.preventDefault(); if (e.code === 'Escape' && !document.pointerLockElement) { g.pause(); return; } if (!e.repeat) { this.down.add(e.code); this.hit.add(e.code); } }
      else if (e.code === 'Escape' && g.state === 'pause') { if (g.ui.back) { const b = g.ui.back; g.ui.back = null; g.settingsClosed(); b(); } else g.resume(); }
    });
    addEventListener('keyup', e => this.down.delete(e.code));
    addEventListener('mousedown', e => {
      const c = 'Mouse' + e.button;
      if (this.capture) { e.preventDefault(); e.stopPropagation(); const f = this.capture; this.capture = null; this.swallow = true; f(c); return; }
      if (g.state === 'play') { e.preventDefault(); if (!document.pointerLockElement && !g.noLock) { g.lock(); return; } this.down.add(c); this.hit.add(c); }
    }, true);
    addEventListener('click', e => { if (this.swallow) { this.swallow = false; e.stopPropagation(); e.preventDefault(); } }, true);
    addEventListener('mouseup', e => { this.down.delete('Mouse' + e.button); setTimeout(() => this.swallow = false, 0); });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (g.state === 'play' && (document.pointerLockElement || g.noLock)) { if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) { this.mx += e.movementX; this.my += e.movementY; } } });
    addEventListener('blur', () => { this.clear(); if (g.state === 'play') g.pause(); });
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && g.state === 'play') g.pause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && g.state === 'play') g.pause(); });
  }
  is(a) { return this.down.has(store.keys[a]); }
  was(a) { return this.hit.has(store.keys[a]); }
  clear() { this.down.clear(); this.hit.clear(); this.mx = this.my = 0; }
}

class Game {
  constructor() {
    this.state = 'boot'; this.level = 1; this.inLevel = false; this.acc = 0; this.last = 0; this.fade = 1; this.hurt = 0; this.qOff = [0, 0, 0, 1]; this.vOff = [0, 0, 0]; this.zoom = 0; this.ft = []; this.subs = []; this.subT = 0; this.stepD = 0; this.token = 0;
    this.audio = new Audio(); this.r = new Renderer(canvas);
    if (store.first) store.preset(store.detect(this.r.gpu));
    this.input = new Input(this); this.ui = new UI(this); this.applySettings();
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.state = 'lost'; fatal('The graphics device was reset. Reload the page to continue; your progress is saved.'); });
    this.loop = this.loop.bind(this); requestAnimationFrame(this.loop); this.toTitle();
  }
  applySettings() {
    const s = store.s; this.r.setQuality({ scale: s.scale, msaa: s.msaa, depth: s.depth, steps: s.steps, bloom: s.bloom, shadow: s.shadow, tex: 512 }); this.r.dyn = 1; this.dynWait = 0;
    Object.assign(this.audio.vol, { master: s.master, sfx: s.sfx, music: s.music }); this.audio.apply();
    this.cols = [s.colA, s.colB].map(c => mul(srgb(c), 1.55).map(v => Math.max(v, .03))); if (this.scene) this.scene.colors = this.cols;
    document.documentElement.style.setProperty('--a', s.colA); document.documentElement.style.setProperty('--b', s.colB); $('fps').hidden = !s.showFps;
  }
  async settingsClosed() {
    if (this.scene && store.s.lm !== this.bakedLm) { const w = this.world, tk = this.token, b = await bake(w, this.bakedLm = store.s.lm); if (tk === this.token) { this.r.loadLevel(w, b, this.level, LEVELS.length); const o = this.scene; this.scene = new Scene(w, this.r); this.scene.colors = this.cols; this.scene.walk = o.walk; } }
  }
  async load(n, stat, title) {
    const tk = ++this.token, t0 = performance.now(); this.state = 'loading'; this.input.clear(); $('hud').hidden = true;
    if (!title) { $('load').hidden = false; $('loadStat').textContent = stat || ''; $('loadNum').textContent = String(n).padStart(2, '0'); $('loadName').textContent = LEVELS[n - 1].name; $('loadBar').style.width = '0'; }
    const w = new World(LEVELS[n - 1]), b = await bake(w, this.bakedLm = store.s.lm, f => { $('loadBar').style.width = f * 100 + '%'; });
    const left = (stat ? 1500 : title ? 0 : 500) - (performance.now() - t0); if (left > 0) await new Promise(r => setTimeout(r, left));
    if (tk !== this.token) return false;
    this.level = n; this.world = w; this.r.loadLevel(w, b, n, LEVELS.length); this.scene = new Scene(w, this.r); this.scene.colors = this.cols; this.acc = 0; this.qOff = [0, 0, 0, 1]; this.vOff = [0, 0, 0]; this.fade = 1; this.hurt = 0; $('load').hidden = true; return true;
  }
  async toTitle() {
    this.ui.back = null; this.ui.title(); await this.backdrop();
  }
  async backdrop() {
    this.inLevel = false; if (!await this.load(1, '', true)) return;
    const p = this.world.player; p.pos = [8.2, 4.881, 8.8]; p.yaw = Math.PI - .4; p.prevEye = this.world.eyePos(); this.world.time = 1;      // set dressing for the title view
    this.world.place(0, this.world.castVox([5.5, 5, 20], [0, 0, 1]), [0, 0, 1]); this.world.place(1, this.world.castVox([9, 5, 8.5], [1, 0, 0]), [1, 0, 0]); for (const P of this.world.portals) P.born = 0; this.world.events = []; this.state = 'title';
  }
  async play(n) {
    this.ui.close(); this.lock(); if (!await this.load(n)) return; this.begin();
  }
  begin() {
    this.state = 'play'; this.inLevel = true; this.input.clear(); $('hud').hidden = false; this.subs = [...LEVELS[this.level - 1].text]; this.subT = -.8; $('sub').textContent = ''; this.dynWait = 0; this.ft = [];
    if (!document.pointerLockElement && !this.noLock) this.lock(); if (this.level === 1) this.toast(`${keyName(store.keys.fireA)} and ${keyName(store.keys.fireB)} fire portals`, 7);
  }
  lock() {
    if (document.pointerLockElement || !canvas.requestPointerLock) { if (!canvas.requestPointerLock) this.noLock = true; return; }
    // Chrome refuses for a second after Esc; the next click in the game retries. Embedded pages may never allow it.
    const fail = e => { if (e && e.name === 'WrongDocumentError') this.noLock = true; };
    try { const p = canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(e => { if (e.name === 'NotSupportedError') { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(fail); } else fail(e); }); } catch { try { canvas.requestPointerLock(); } catch { this.noLock = true; } }
  }
  pause() { if (this.state !== 'play') return; this.state = 'pause'; this.input.clear(); $('hud').hidden = true; if (document.pointerLockElement) document.exitPointerLock(); this.ui.back = null; this.ui.pause(); }
  resume() { this.ui.back = null; this.ui.close(); this.state = 'play'; this.input.clear(); $('hud').hidden = false; this.lock(); this.ft = []; }
  restart() {
    this.ui.close(); this.world = new World(LEVELS[this.level - 1]); const o = this.scene; this.scene = new Scene(this.world, this.r); this.scene.colors = this.cols; this.scene.walk = o.walk; this.acc = 0; this.qOff = [0, 0, 0, 1]; this.vOff = [0, 0, 0]; this.fade = 1; this.begin();
  }
  async complete() {
    this.state = 'done'; const n = this.level, t = this.world.time, p = store.prog, old = p.best[n], rec = !old || t < old; if (rec) p.best[n] = t; p.unlocked = Math.max(p.unlocked, Math.min(n + 1, LEVELS.length)); if (n === LEVELS.length) p.done = true; store.save();
    await new Promise(r => setTimeout(r, 900)); if (this.state !== 'done') return;
    if (n === LEVELS.length) { this.state = 'title'; this.inLevel = false; $('hud').hidden = true; if (document.pointerLockElement) document.exitPointerLock(); this.ui.ending(Object.values(p.best).reduce((a, b) => a + b, 0)); await this.backdrop(); return; }
    if (await this.load(n + 1, `Chamber ${n} solved in ${fmt(t)} with ${this.world.shots} portals${rec && old ? '. New best time.' : old && !rec ? `. Best is ${fmt(old)}.` : '.'}`)) this.begin();
  }
  toast(t, s = 2.5) { const e = $('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), s * 1000); }

  // Advance the game. Split from drawing so tests can drive it.
  tick(dt) {
    const w = this.world, p = w.player, I = this.input, s = store.s;
    const zk = 1 - this.zoom * .6, k = .0022 * s.sens * zk; if (!p.dead) { p.yaw -= I.mx * k; p.pitch = clamp(p.pitch - I.my * k * (s.invertY ? -1 : 1), -1.553, 1.553); }
    const sc = this.scene; sc.sway[0] += (clamp(-I.mx * .0009, -.03, .03) - sc.sway[0]) * Math.min(1, dt * 9); sc.sway[1] += (clamp(I.my * .0009, -.03, .03) - sc.sway[1]) * Math.min(1, dt * 9); I.mx = I.my = 0;
    if (I.was('restart')) { this.restart(); return; }
    const inp = { x: (I.is('right') ? 1 : 0) - (I.is('left') ? 1 : 0), z: (I.is('forward') ? 1 : 0) - (I.is('back') ? 1 : 0), jump: I.was('jump'), use: I.was('use'), a: I.was('fireA'), b: I.was('fireB') };
    this.acc += dt; let n = 0; if (this.acc < DT) return;      // keep presses for the next step
    I.hit.clear(); while (this.acc >= DT && n++ < 14) { w.step(inp, DT); inp.jump = inp.use = inp.a = inp.b = false; this.acc -= DT; } if (n >= 14) this.acc = 0;
    this.handle(w.events.splice(0));
  }
  handle(evs) {
    const p = this.world.player; this.scene.events(evs);
    for (const e of evs) {
      this.audio.play(e);
      if (e.type === 'teleport') {
        const { P, Q } = e, rot = v => this.world.xfDir(P, Q, v), qm = quatFromBasis(rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1]));
        // keep the exact transformed view, then ease it upright. p.yaw may have moved since, but only by one frame of mouse.
        this.qOff = quatMul(quatMul(quatMul(qm, this.qOff), quatYawPitch(e.oy, e.op)), quatInv(quatYawPitch(p.yaw, p.pitch))); this.vOff = add(rot(this.vOff), e.off);
      } else if (e.type === 'shift') this.vOff = mad(this.vOff, e.d, -1);
      else if (e.type === 'respawn') { this.qOff = [0, 0, 0, 1]; this.vOff = [0, 0, 0]; this.fade = 1; }
      else if (e.type === 'complete') this.complete();
      else if (e.type === 'checkpoint') this.toast('Checkpoint');
    }
  }
  draw(dt) {
    const w = this.world, p = w.player, s = store.s, title = this.state === 'title' && !this.inLevel, a = clamp(this.acc / DT, 0, 1);
    this.zoom += ((this.state === 'play' && this.input.is('zoom') ? 1 : 0) - this.zoom) * Math.min(1, dt * 12);
    this.qOff = quatRelax(this.qOff, 1 - Math.exp(-dt * 7)); this.vOff = mul(this.vOff, Math.exp(-dt * 11));
    let eye = lerp3(p.prevEye, w.eyePos(), a), q, simEye = eye;
    if (title) { const t = this.scene.time; eye = [4.6 + Math.sin(t * .11) * .5, 6.1 + Math.sin(t * .17) * .15, 6.2]; q = quatYawPitch(Math.PI - .34 + Math.sin(t * .09) * .1, -.07); }
    else {
      const bob = s.bob ? this.scene.bob : 0, wk = this.scene.walk; eye = add(eye, this.vOff); eye = add(eye, [0, -Math.abs(Math.cos(wk)) * .028 * bob + .014 * bob, 0]); q = quatMul(this.qOff, quatYawPitch(p.yaw, p.pitch));
      if (p.dead > 0) eye = add(eye, [0, -Math.min(.9, (1.1 - p.dead) * 2.4), 0]);
    }
    const m = mat4Basis(quatRot(q, [1, 0, 0]), quatRot(q, [0, 1, 0]), quatRot(q, [0, 0, 1]), eye);
    this.scene.update(this.state === 'pause' ? 0 : dt, a, { simEye, m, gun: !title, bobK: s.bob ? 1 : 0 });
    if (this.state === 'play' && p.ground && this.scene.bob > .3) { const k = Math.floor(this.scene.walk / Math.PI); if (k !== this.stepD) { this.stepD = k; this.audio.step(this.scene.bob); } }
    this.fade += ((this.state === 'done' ? 1 : p.dead > 0 && p.dead < .5 ? 1 : 0) - this.fade) * Math.min(1, dt * (this.state === 'done' ? 5 : 7)); this.hurt += ((p.burning || p.dead > 0 ? 1 : (100 - p.hp) / 100) - this.hurt) * Math.min(1, dt * 10);
    // horizontal field of view is given for 16:9, so wide screens see more rather than less
    const fy = 2 * Math.atan(Math.tan(s.fov * Math.PI / 360) * 9 / 16) * (1 - this.zoom * .62); this.r.frame(this.scene, m, title ? 1.0 : fy, { hurt: this.hurt, fade: clamp(this.fade, 0, 1), gamma: s.gamma });
  }
  hud(dt) {
    const w = this.world, p = w.player; $('crossA').classList.toggle('on', !!w.portals[0]); $('crossB').classList.toggle('on', !!w.portals[1]);
    let t = ''; if (!document.pointerLockElement && !this.noLock) t = 'to look around'; else if (p.held) t = 'Drop'; else { const g = w.target(); if (g) t = g.cube ? 'Pick up' : 'Press'; } if (t !== this.pt) { this.pt = t; $('prompt').replaceChildren(...(t ? [Object.assign(document.createElement('b'), { textContent: t === 'to look around' ? 'Click' : keyName(store.keys.use) }), t] : [])); }
    this.subT += dt; if (this.subT > 0 && this.subs.length && !this.line) { this.line = this.subs.shift(); this.subT = 0; } if (this.line) { const n = Math.floor(this.subT * 42); $('sub').textContent = store.s.subtitles ? this.line.slice(0, n) : ''; if (this.subT > this.line.length / 42 + 3.6) { this.line = null; this.subT = -.4; $('sub').textContent = ''; } }
  }
  adapt(ms) {
    if (!store.s.adaptive || this.state !== 'play' || ms > 250) return; this.ft.push(ms); if (this.ft.length < 45) return; const v = this.ft.sort((a, b) => a - b)[28]; this.ft = [];
    if (v > 18.6 && this.r.dyn > .5) { this.r.dyn = Math.max(.5, this.r.dyn - (v > 28 ? .2 : .1)); this.dynWait = 12; } else if (this.r.dyn < 1 && v < 17.4 && --this.dynWait <= 0) { this.r.dyn = Math.min(1, this.r.dyn + .1); this.dynWait = 6; }
  }
  loop(t) {
    requestAnimationFrame(this.loop); const ms = t - this.last, dt = clamp(ms / 1000, 0, .1); this.last = t; if (!this.scene || this.state === 'loading' || this.state === 'lost' || this.manual) return;
    if (this.state === 'play') { this.tick(dt); this.hud(dt); this.adapt(ms); } this.draw(dt);
    if (store.s.showFps) { this.fa = (this.fa || ms) * .95 + ms * .05; if ((this.fc = (this.fc || 0) + 1) % 15 === 0) $('fps').textContent = `${Math.round(1000 / this.fa)} fps  ${this.r.w}x${this.r.h}  ${this.r.views} views`; }
  }
}
function fatal(msg) { const d = document.createElement('div'); d.className = 'sheet'; d.style.cssText = 'height:auto;padding:28px;z-index:9'; d.textContent = msg; document.body.append(d); }
try { window.game = new Game(); }
catch (e) { console.error(e); fatal(/WebGL2/.test(e.message) ? 'Gray Matter needs WebGL 2. Turn on hardware acceleration in your browser settings, or try a current version of Chrome, Edge or Firefox.' : 'The game could not start: ' + e.message); }
