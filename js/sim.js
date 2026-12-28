// Deterministic game simulation. No DOM or WebGL in here, so tests can run it in Node.
import { add, sub, mul, mad, dot, cross, len, norm, clamp, lookDir, wrapAngle } from './vec.js';

export const AIR = 0, WHITE = 1, DARK = 2, LIGHT = 3, GOO = 4;
export const G = 18, DT = 1 / 120;
export const ORG = 6;                         // grid cells with x < 0 exist down to -ORG
export const PHR = 0.6, PHU = 1.0;            // portal half width / half height
export const WALK = 5.5, JUMP = 6.5, VMAX = 30;
const DIRS = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0], '+z': [0, 0, 1], '-z': [0, 0, -1] };
const solidMat = m => m === WHITE || m === DARK || m === LIGHT;
const overlap = (a0, a1, b0, b1, e = 0) => a0[0] < b1[0] - e && a1[0] > b0[0] + e && a0[1] < b1[1] - e && a1[1] > b0[1] + e && a0[2] < b1[2] - e && a1[2] > b0[2] + e;
const lo = b => sub(b.pos, b.half), hi = b => add(b.pos, b.half);

// ------------------------------------------------------------------ level builder
export class Builder {
  constructor(size) {
    this.size = [size[0] + ORG, size[1], size[2]]; const [x, y, z] = this.size;
    this.mat = new Uint8Array(x * y * z).fill(DARK);
    this.cubes = []; this.buttons = []; this.pedestals = []; this.doors = []; this.lasers = []; this.receivers = [];
    this.bridges = []; this.plates = []; this.movers = []; this.fizz = []; this.panes = []; this.checkpoints = [];
    this.lightAreas = []; this.start = { pos: [2, 2, 2], yaw: 0 }; this.finish = null; this.sign = null;
  }
  idx(x, y, z) { return x + ORG + this.size[0] * (y + this.size[1] * z); }
  fill(a, b, m) {
    for (let z = a[2]; z < b[2]; z++) for (let y = a[1]; y < b[1]; y++) for (let x = a[0]; x < b[0]; x++) {
      if (x < -ORG || y < 0 || z < 0 || x >= this.size[0] - ORG || y >= this.size[1] || z >= this.size[2]) throw new Error('fill out of bounds ' + [x, y, z]);
      this.mat[this.idx(x, y, z)] = m;
    }
    return this;
  }
  white(a, b) { return this.fill(a, b, WHITE); }
  dark(a, b) { return this.fill(a, b, DARK); }
  carve(a, b) { return this.fill(a, b, AIR); }
  // Carve a room; ceiling light panels are spread out automatically.
  room(a, b, o = {}) {
    this.carve(a, b);
    if (o.light !== false) this.lightAreas.push({ a, b, step: o.step || 5 });
    return this;
  }
  // Goo pit under a floor: carves down `depth` and fills the last metre.
  goo(a, b, floor, depth = 3) {
    this.carve([a[0], floor - depth, a[1]], [b[0], floor, b[1]]);
    return this.fill([a[0], floor - depth, a[1]], [b[0], floor - depth + 1, b[1]], GOO);
  }
  _alcove(p, dir, depth) {           // p = min corner of a 2x3 opening in the wall layer
    const d = DIRS[dir], z = d[2] !== 0, s = z ? d[2] : d[0], ax = z ? 2 : 0;
    const a = [...p], b = [p[0] + (z ? 2 : 1), p[1] + 3, p[2] + (z ? 1 : 2)];
    if (s > 0) b[ax] = p[ax] + depth; else a[ax] = p[ax] - depth + 1;
    this.carve(a, b);
    return { a, b, ax, s, d, z };
  }
  entry(p, dir) {
    const back = { '+z': '-z', '-z': '+z', '+x': '-x', '-x': '+x' }[dir];
    const c = this._alcove(p, back, 4), d = DIRS[dir];
    const pos = [(c.a[0] + c.b[0]) / 2, p[1], (c.a[2] + c.b[2]) / 2];
    this.start = { pos: mad(pos, d, -0.6), yaw: Math.atan2(-d[0], -d[2]) };
    this._lamp(c, -c.s);
    const side = c.z ? [c.a[0] + 0.012, p[1] + 1.75, pos[2] + d[2] * 0.95] : [pos[0] + d[0] * 0.95, p[1] + 1.75, c.a[2] + 0.012];
    this.sign = { pos: side, n: c.z ? [1, 0, 0] : [0, 0, 1] };
    this.entryBox = c;
    return this;
  }
  exit(p, dir, on) {
    const c = this._alcove(p, dir, 6), mid = p[c.ax] + 0.5;
    const a = [...c.a], b = [...c.b]; a[c.ax] = mid - 0.15; b[c.ax] = mid + 0.15;
    this.doors.push({ min: a, max: b, on: on || null, exit: true, face: mul(c.d, -1) });
    const f0 = [...c.a], f1 = [...c.b];
    if (c.s > 0) f0[c.ax] = p[c.ax] + 2.2; else f1[c.ax] = p[c.ax] - 1.2;
    this.finish = { min: f0, max: f1, d: c.d };
    this._lamp(c, c.s);
    return this;
  }
  _lamp(c, s) {
    const y = c.b[1], a = [c.a[0], y, c.a[2]], b = [c.b[0], y + 1, c.b[2]];
    const m = s > 0 ? c.b[c.ax] - 2 : c.a[c.ax] + 1; a[c.ax] = m; b[c.ax] = m + 1;
    this.fill(a, b, LIGHT);
  }
  door(min, max, on) {
    const ax = max[0] - min[0] < max[2] - min[2] ? 0 : 2, f = [0, 0, 0]; f[ax] = -1;
    const a = [...min], b = [...max], m = (a[ax] + b[ax]) / 2; a[ax] = m - 0.15; b[ax] = m + 0.15;
    this.doors.push({ min: a, max: b, on, face: f }); return this;
  }
  cube(pos, type = 'cube') { this.cubes.push({ pos, type }); return this; }
  button(id, pos) { this.buttons.push({ id, pos }); return this; }
  pedestal(id, pos, time) { this.pedestals.push({ id, pos, time }); return this; }
  laser(pos, dir) { this.lasers.push({ pos, dir: DIRS[dir] }); return this; }
  receiver(id, pos, dir) { this.receivers.push({ id, pos, dir: DIRS[dir] }); return this; }
  bridge(pos, dir, on) { this.bridges.push({ pos, dir: DIRS[dir], on: on || null }); return this; }
  // `to` is where the centre of the body will be when it arrives; `apex` the peak height of that centre.
  plate(pos, to, apex) { this.plates.push({ pos, to, apex }); return this; }
  mover(min, max, delta, speed, on) { this.movers.push({ min, max, delta, speed, on }); return this; }
  fizzler(min, max, on) { this.fizz.push({ min, max, on: on || null }); return this; }
  pane(min, max, type) { this.panes.push({ min, max, type }); return this; }
  checkpoint(min, max, pos, yaw) { this.checkpoints.push({ min, max, pos, yaw }); return this; }
  finishBuild() {
    for (const e of [...this.lasers, ...this.receivers, ...this.bridges]) {
      const c = mad(e.pos, e.dir, -0.5).map(Math.floor);
      this.mat[this.idx(c[0], c[1], c[2])] = DARK;
    }
    for (const r of this.lightAreas) {
      const W = r.b[0] - r.a[0], D = r.b[2] - r.a[2], nx = Math.max(1, Math.round(W / r.step)), nz = Math.max(1, Math.round(D / r.step));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const x = Math.floor(r.a[0] + (i + 0.5) * W / nx - 0.5), z = Math.floor(r.a[2] + (j + 0.5) * D / nz - 0.5);
        for (let k = 0; k < 2; k++) {
          const cx = Math.min(x + k, r.b[0] - 1), q = this.idx(cx, r.b[1], z);
          if (this.mat[q] === DARK && this.mat[this.idx(cx, r.b[1] - 1, z)] === AIR) this.mat[q] = LIGHT;
        }
      }
    }
  }
}

// ------------------------------------------------------------------ world
export class World {
  constructor(level) {
    const b = new Builder(level.size); level.build(b); b.finishBuild();
    this.level = level; this.b = b; this.size = b.size; this.mat = b.mat;
    this.time = 0; this.events = []; this.sig = {}; this.portals = [null, null]; this.portalsVersion = 0;
    this.panes = b.panes; this.sign = b.sign; this.entryBox = b.entryBox;
    this.doors = b.doors.map(d => ({ ...d, open: 0, was: false }));
    this.buttons = b.buttons.map(d => ({ ...d, down: false, press: 0 }));
    this.pedestals = b.pedestals.map(d => ({ ...d, left: 0, press: 0 }));
    this.lasers = b.lasers.map(d => ({ ...d, segs: [] }));
    this.receivers = b.receivers.map(d => ({ ...d, lit: false, glow: 0 }));
    this.bridges = b.bridges.map(d => ({ ...d, segs: [], active: !d.on }));
    this.plates = b.plates.map(d => ({ ...d, kick: 0 }));
    this.movers = b.movers.map(d => ({ ...d, base: d.min, ext: sub(d.max, d.min), t: 0, vel: [0, 0, 0] }));
    this.fizz = b.fizz.map(d => ({ ...d, active: true }));
    this.cubes = b.cubes.map((c, i) => ({
      type: c.type, spawn: add(c.pos, [0, 0.41, 0]), pos: add(c.pos, [0, 0.41, 0]), half: [0.4, 0.4, 0.4], vel: [0, 0, 0],
      eye: 0, yaw: 0, mode: -1, ground: false, id: i, powered: false, dying: 0, age: 1
    }));
    this.finish = b.finish; this.spawn = { ...b.start }; this.done = false; this.deaths = 0; this.shots = 0;
    this.player = {
      isPlayer: true, half: [0.3, 0.88, 0.3], pos: add(b.start.pos, [0, 0.881, 0]), vel: [0, 0, 0], eye: 0.72, yaw: b.start.yaw, pitch: 0,
      mode: -1, ground: false, hp: 100, hurt: 9, held: null, dead: 0, coyote: 0, jumpBuf: 0, lost: 0, launch: 0, teleports: 0
    };
    this.player.prevEye = this.eyePos();
    this.updateSignals(0); this.updateBridges(); this.updateLasers(0);
  }
  at(x, y, z) { x += ORG; const s = this.size; return x < 0 || y < 0 || z < 0 || x >= s[0] || y >= s[1] || z >= s[2] ? DARK : this.mat[x + s[0] * (y + s[1] * z)]; }
  ev(type, o = {}) { this.events.push({ type, ...o }); }
  linked() { return !!(this.portals[0] && this.portals[1]); }
  eyePos() { const p = this.player; return [p.pos[0], p.pos[1] + p.eye, p.pos[2]]; }
  look() { return lookDir(this.player.yaw, this.player.pitch); }
  cond(on) {
    if (!on) return true;
    return on.every(k => k[0] === '!' ? !this.sig[k.slice(1)] : !!this.sig[k]);
  }

  // ---------------------------------------------------------------- rays
  castVox(o, d, max = 200) {
    const c = [Math.floor(o[0]), Math.floor(o[1]), Math.floor(o[2])], st = [0, 0, 0], tm = [0, 0, 0], td = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      st[i] = d[i] > 0 ? 1 : -1;
      td[i] = d[i] ? Math.abs(1 / d[i]) : Infinity;
      tm[i] = d[i] ? ((d[i] > 0 ? c[i] + 1 - o[i] : o[i] - c[i]) * td[i]) : Infinity;
    }
    let t = 0, a = -1;
    for (let n = 0; n < 400; n++) {
      const m = this.at(c[0], c[1], c[2]);
      if (m !== AIR && a >= 0) return { t, axis: a, sign: -st[a], cell: [...c], mat: m, p: mad(o, d, t) };
      if (m !== AIR && n === 0 && solidMat(m)) return { t: 0, axis: 1, sign: 1, cell: [...c], mat: m, p: [...o] };
      a = tm[0] < tm[1] ? (tm[0] < tm[2] ? 0 : 2) : (tm[1] < tm[2] ? 1 : 2);
      t = tm[a]; if (t > max) return null;
      c[a] += st[a]; tm[a] += td[a];
    }
    return null;
  }
  castBox(o, d, mn, mx) {
    let t0 = 0, t1 = Infinity;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return Infinity; continue; }
      let a = (mn[i] - o[i]) / d[i], b = (mx[i] - o[i]) / d[i]; if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return Infinity;
    }
    return t0;
  }
  // Which portal (if any) covers a wall hit point
  portalAt(h) {
    if (!h || !this.linked()) return -1;
    for (let i = 0; i < 2; i++) {
      const P = this.portals[i];
      if (P.a !== h.axis || P.s !== h.sign || Math.abs(h.p[P.a] - P.k) > 0.02) continue;
      const l = sub(h.p, P.c);
      if (Math.abs(dot(l, P.r)) < PHR && Math.abs(dot(l, P.u)) < PHU) return i;
    }
    return -1;
  }
  xfDir(P, Q, v) { const x = -dot(v, P.r), y = dot(v, P.u), z = -dot(v, P.n); return add(add(mul(Q.r, x), mul(Q.u, y)), mul(Q.n, z)); }
  xfPoint(P, Q, p) { return add(Q.c, this.xfDir(P, Q, sub(p, P.c))); }

  // ---------------------------------------------------------------- portal gun
  fire(i) {
    const o = this.eyePos(), d = this.look(), h = this.castVox(o, d);
    let t = h ? h.t : 200, block = null;
    for (const p of this.panes) if (p.type === 'glass') { const k = this.castBox(o, d, p.min, p.max); if (k < t) { t = k; block = 'glass'; } }
    for (const p of this.doors) if (p.open < 0.6) { const k = this.castBox(o, d, p.min, p.max); if (k < t) { t = k; block = 'door'; } }
    for (const p of this.movers) { const k = this.castBox(o, d, p.min, p.max); if (k < t) { t = k; block = 'mover'; } }
    for (const p of this.fizz) if (p.active) { const k = this.castBox(o, d, p.min, p.max); if (k < t) { t = k; block = 'fizz'; } }
    const ok = !block && h && h.mat === WHITE && this.place(i, h, d);
    this.shots++;
    this.ev('shot', { i, from: o, to: mad(o, d, Math.max(0, t - 0.02)), ok: !!ok, block });
    return !!ok;
  }
  place(i, h, look) {
    const n = [0, 0, 0]; n[h.axis] = h.sign;
    let u = [0, 1, 0];
    if (h.axis === 1) u = Math.abs(look[0]) > Math.abs(look[2]) ? [Math.sign(look[0]), 0, 0] : [0, 0, Math.sign(look[2]) || 1];
    const r = cross(u, n), ra = r.findIndex(v => v), ua = u.findIndex(v => v), a = h.axis, k = Math.round(h.p[a]);
    const O = this.portals[1 - i], same = O && O.a === a && O.s === h.sign && O.k === k;
    const ext = (P, ax) => P.ra === ax ? PHR : PHU;
    const valid = (cr, cu) => {
      if (same && Math.abs(O.c[ra] - cr) < ext(O, ra) + PHR - 1e-4 && Math.abs(O.c[ua] - cu) < ext(O, ua) + PHU - 1e-4) return false;
      const c = [0, 0, 0];
      for (let x = Math.floor(cr - PHR + 1e-4); x <= Math.floor(cr + PHR - 1e-4); x++) for (let y = Math.floor(cu - PHU + 1e-4); y <= Math.floor(cu + PHU - 1e-4); y++) {
        c[ra] = x; c[ua] = y;
        c[a] = h.sign > 0 ? k - 1 : k; if (this.at(...c) !== WHITE) return false;
        c[a] = h.sign > 0 ? k : k - 1; if (this.at(...c) !== AIR) return false;
      }
      return true;
    };
    const cand = (p, half, ax) => {
      const l = [p];
      for (let g = Math.floor(p) - 2; g <= Math.floor(p) + 3; g++) l.push(g + half, g - half);
      if (same) l.push(O.c[ax] - ext(O, ax) - half, O.c[ax] + ext(O, ax) + half);
      return l.filter(v => Math.abs(v - p) <= 1.35);
    };
    const pr = h.p[ra], pu = h.p[ua]; let best = null, bd = 1e9;
    for (const cr of cand(pr, PHR, ra)) for (const cu of cand(pu, PHU, ua)) {
      const q = Math.hypot(cr - pr, cu - pu); if (q < bd && valid(cr, cu)) { bd = q; best = [cr, cu]; }
    }
    if (!best) return false;
    if (a !== 1) {                                   // drop flush with the floor when close to it
      const f = Math.floor(best[1] - PHU + 1e-3), gap = best[1] - PHU - f, c = [0, 0, 0];
      c[a] = h.sign > 0 ? k : k - 1; c[ra] = Math.floor(best[0]); c[1] = f - 1;
      if (gap < 0.75 && solidMat(this.at(...c)) && valid(best[0], f + PHU)) best[1] = f + PHU;
    }
    const c = [0, 0, 0]; c[a] = k; c[ra] = best[0]; c[ua] = best[1];
    this.closePortal(i);
    this.portals[i] = { i, c, n, u, r, a, s: h.sign, k, ra, ua, born: this.time };
    this.portalsVersion++;
    return true;
  }
  closePortal(i) {
    const P = this.portals[i]; if (!P) return;
    // Anything halfway through either end gets pushed back out.
    for (const b of [this.player, ...this.cubes]) if (b.mode >= 0) {
      const M = this.portals[b.mode], lim = b.half[M.a] + 0.002, sd = (b.pos[M.a] - M.k) * M.s;
      if (sd < lim) b.pos[M.a] = M.k + M.s * lim;
      b.mode = -1;
    }
    this.portals[i] = null; this.portalsVersion++;
  }
  clearPortals() {
    if (!this.portals[0] && !this.portals[1]) return;
    this.closePortal(0); this.closePortal(1); this.ev('clear');
  }

  // ---------------------------------------------------------------- collision
  gather(b, mn, mx) {
    const out = [], P = b.mode >= 0 ? this.portals[b.mode] : null;
    const push = (a, c, ref) => {
      if (P && (P.s > 0 ? c[P.a] <= P.k + 0.01 : a[P.a] >= P.k - 0.01)) return;
      if (overlap(a, c, mn, mx)) out.push({ min: a, max: c, ref });
    };
    for (let z = Math.floor(mn[2]); z <= Math.floor(mx[2]); z++) for (let y = Math.floor(mn[1]); y <= Math.floor(mx[1]); y++) for (let x = Math.floor(mn[0]); x <= Math.floor(mx[0]); x++)
      if (solidMat(this.at(x, y, z))) push([x, y, z], [x + 1, y + 1, z + 1], null);
    for (const p of this.panes) push(p.min, p.max, p);
    for (const p of this.doors) if (p.open < 0.6) push(p.min, p.max, p);
    for (const p of this.movers) push(p.min, p.max, p);
    for (const br of this.bridges) for (const s of br.segs) push(s.min, s.max, s);
    for (const c of this.cubes) if (c !== b && !c.dying && !(b.isPlayer && b.held === c) && !(this.player.held === b)) push(lo(c), hi(c), c);
    if (!b.isPlayer && this.player.held !== b && !this.player.dead) push(lo(this.player), hi(this.player), this.player);
    if (P) {
      const B = 8, mk = (r0, r1, u0, u1) => {
        const a = [0, 0, 0], c = [0, 0, 0];
        a[P.a] = P.s > 0 ? P.k - B : P.k; c[P.a] = P.s > 0 ? P.k : P.k + B;
        a[P.ra] = r0; c[P.ra] = r1; a[P.ua] = u0; c[P.ua] = u1;
        if (overlap(a, c, mn, mx)) out.push({ min: a, max: c, ref: null });
      };
      const r = P.c[P.ra], u = P.c[P.ua];
      mk(r - B, r - PHR, u - B, u + B); mk(r + PHR, r + B, u - B, u + B); mk(r - PHR, r + PHR, u - B, u - PHU); mk(r - PHR, r + PHR, u + PHU, u + B);
    }
    return out;
  }
  // Exact sweep along one axis. Returns the thing that stopped the body, or null.
  sweep(b, ax, d) {
    if (!d) return null;
    const mn = lo(b), mx = hi(b), smn = [...mn], smx = [...mx];
    if (d > 0) smx[ax] += d; else smn[ax] += d;
    for (let i = 0; i < 3; i++) { smn[i] -= 0.001; smx[i] += 0.001; }
    let allow = Math.abs(d), hit = null; const o1 = (ax + 1) % 3, o2 = (ax + 2) % 3, e = 1e-4;
    for (const s of this.gather(b, smn, smx)) {
      if (s.min[o1] >= mx[o1] - e || s.max[o1] <= mn[o1] + e || s.min[o2] >= mx[o2] - e || s.max[o2] <= mn[o2] + e) continue;
      const gap = d > 0 ? s.min[ax] - mx[ax] : mn[ax] - s.max[ax];
      if (gap < -0.06 || gap >= allow) continue;
      allow = Math.max(0, gap); hit = s;
    }
    b.pos[ax] += Math.sign(d) * allow;
    return hit;
  }
  portalMode(b, dt) {
    if (!this.linked()) return -1;
    let best = -1, bs = 1e9;
    for (let i = 0; i < 2; i++) {
      const P = this.portals[i], pt = [b.pos[0], b.pos[1] + b.eye, b.pos[2]], sd = dot(sub(pt, P.c), P.n);
      if (sd < -0.05) continue;
      const l = sub(b.pos, P.c);
      if (Math.abs(dot(l, P.r)) > PHR || Math.abs(dot(l, P.u)) > PHU) continue;
      const near = dot(l, P.n) - b.half[P.a], vn = dot(b.vel, P.n);
      if (near < 0.1 + Math.max(0, -vn) * dt * 1.5 && sd < bs) { best = i; bs = sd; }
    }
    return best;
  }
  // Help a body that is almost lined up slide into the opening.
  nudge(b, dt) {
    if (b.mode < 0) return;
    const P = this.portals[b.mode], vn = dot(b.vel, P.n), floor = P.a === 1;
    if (!(vn < -0.4) && !(floor && P.s > 0 && vn < 1)) return;
    const fast = vn < -4;
    for (const [ax, h] of [[P.ra, PHR], [P.ua, PHU]]) {
      const l = b.pos[ax] - P.c[ax], ex = Math.abs(l) - (h - b.half[ax]) + 0.002;
      if (ex <= 0) continue;
      if (ax === 1 && ex > 0.5) continue;
      const m = -Math.sign(l) * (fast ? ex : Math.min(ex, 5 * dt));
      this.sweep(b, ax, m);
      if (b.isPlayer && fast) this.ev('shift', { d: ax === 0 ? [m, 0, 0] : ax === 1 ? [0, m, 0] : [0, 0, m] });
    }
  }
  teleport(b) {
    if (b.mode < 0 || !this.linked()) return false;
    const P = this.portals[b.mode], Q = this.portals[1 - b.mode], pt = [b.pos[0], b.pos[1] + b.eye, b.pos[2]];
    if (dot(sub(pt, P.c), P.n) >= 0) return false;
    let q = this.xfPoint(P, Q, pt);
    const sd = dot(sub(q, Q.c), Q.n); if (sd < 0.002) q = mad(q, Q.n, 0.002 - sd);
    const want = [...q], c = [q[0], q[1] - b.eye, q[2]];
    for (const [ax, h] of [[Q.ra, PHR], [Q.ua, PHU]]) { const m = Math.max(0, h - b.half[ax] - 0.001); c[ax] = clamp(c[ax], Q.c[ax] - m, Q.c[ax] + m); }
    b.pos = c; b.vel = this.xfDir(P, Q, b.vel);
    // Always leave with enough speed to clear the rim
    const vout = dot(b.vel, Q.n), min = Q.n[1] > 0.5 ? Math.sqrt(2 * G * (b.eye + b.half[1] + 0.35)) : 0.5;
    if (vout < min) b.vel = mad(b.vel, Q.n, min - vout);
    const from = b.mode; b.mode = 1 - b.mode; b.ground = false;
    if (b.isPlayer) {
      const f = this.xfDir(P, Q, this.look()), up = this.xfDir(P, Q, lookDir(b.yaw, b.pitch + Math.PI / 2)), oy = b.yaw, op = b.pitch;
      const hd = Math.abs(f[1]) < 0.985 ? f : f[1] < 0 ? up : mul(up, -1);
      b.yaw = Math.atan2(-hd[0], -hd[2]); b.pitch = clamp(Math.asin(clamp(f[1], -1, 1)), -1.55, 1.55); b.teleports++;
      const e = this.eyePos(); b.prevEye = e; b.coyote = 0;
      this.ev('teleport', { from, P, Q, oy, op, off: sub(want, e), speed: len(b.vel) });
    } else {
      const f = this.xfDir(P, Q, lookDir(b.yaw, 0)); if (Math.hypot(f[0], f[2]) > 0.3) b.yaw = Math.atan2(-f[0], -f[2]);
      this.ev('cubeport', { pos: [...b.pos], cube: b });
    }
    return true;
  }
  unstick(b) {
    if (b.mode >= 0) return;
    const inside = () => { const a = lo(b), c = hi(b), e = 0.07;
      for (let z = Math.floor(a[2] + e); z <= Math.floor(c[2] - e); z++) for (let y = Math.floor(a[1] + e); y <= Math.floor(c[1] - e); y++) for (let x = Math.floor(a[0] + e); x <= Math.floor(c[0] - e); x++) if (solidMat(this.at(x, y, z))) return true;
      return false; };
    if (!inside()) return;
    const o = [...b.pos];
    for (let d = 0.1; d < 3; d += 0.1) for (const v of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0]]) { b.pos = mad(o, v, d); if (!inside()) return; }
    b.pos = o;
  }

  // ---------------------------------------------------------------- step
  // inp: { x, z (strafe/forward -1..1), jump, jumpHeld, use, a, b } ; yaw/pitch are written straight to player
  step(inp, dt = DT) {
    this.time += dt;
    const p = this.player; p.prevEye = this.eyePos(); for (const c of this.cubes) c.prev = [...c.pos];
    this.updateSignals(dt); this.updateMovers(dt); this.updateBridges();
    if (p.dead > 0) { p.dead -= dt; if (p.dead <= 0) this.respawn(); }
    else {
      if (inp.a) this.fire(0); if (inp.b) this.fire(1);
      if (inp.use) this.use();
      this.stepPlayer(inp, dt);
    }
    for (const c of this.cubes) this.stepCube(c, dt);
    this.updateLasers(dt); this.triggers(dt);
  }
  stepPlayer(inp, dt) {
    const p = this.player, sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    let wx = cy * inp.x - sy * inp.z, wz = -sy * inp.x - cy * inp.z; const wl = Math.hypot(wx, wz);
    if (wl > 1) { wx /= wl; wz /= wl; }
    if (p.ground) p.coyote = 0.09; else p.coyote -= dt;
    p.jumpBuf = inp.jump ? 0.11 : p.jumpBuf - dt; p.launch -= dt;
    if (p.ground) {
      const dx = wx * WALK - p.vel[0], dz = wz * WALK - p.vel[2], d = Math.hypot(dx, dz), m = Math.min(d, 62 * dt);
      if (d > 1e-6) { p.vel[0] += dx / d * m; p.vel[2] += dz / d * m; }
    } else if (wl > 0.01) {
      const along = p.vel[0] * wx + p.vel[2] * wz, m = clamp(WALK - along, 0, (p.launch > 0 ? 3 : 14) * dt);
      p.vel[0] += wx * m; p.vel[2] += wz * m;
      const sp = Math.hypot(p.vel[0], p.vel[2]);            // bleed sideways drift at walking speeds only
      if (sp < WALK + 0.5) { const px = p.vel[0] - along * wx, pz = p.vel[2] - along * wz; p.vel[0] -= px * 2.5 * dt; p.vel[2] -= pz * 2.5 * dt; }
    } else if (Math.hypot(p.vel[0], p.vel[2]) < WALK + 0.5) { p.vel[0] *= 1 - 1.5 * dt; p.vel[2] *= 1 - 1.5 * dt; }
    if (p.jumpBuf > 0 && p.coyote > 0 && p.launch <= 0) { p.vel[1] = JUMP; p.coyote = 0; p.jumpBuf = 0; p.ground = false; this.ev('jump'); }
    p.vel[1] -= G * dt; this.cap(p);
    if (!p.ground && p.vel[1] < -7 && this.linked()) this.funnel(p, wl, dt);
    p.mode = this.portalMode(p, dt); this.nudge(p, dt);
    const s0 = [...p.pos], wasG = p.ground, vy = p.vel[1], mx = p.vel[0] * dt, mz = p.vel[2] * dt;
    let hx = this.sweep(p, 0, mx), hz = this.sweep(p, 2, mz);
    if ((hx || hz) && wasG && vy <= 0) {                     // step up small ledges such as light bridges
      const flat = [...p.pos]; p.pos = [...s0];
      this.sweep(p, 1, 0.3); const h2 = this.sweep(p, 0, mx), h3 = this.sweep(p, 2, mz); this.sweep(p, 1, -0.3);
      if (Math.hypot(p.pos[0] - s0[0], p.pos[2] - s0[2]) > Math.hypot(flat[0] - s0[0], flat[2] - s0[2]) + 1e-4) { hx = h2; hz = h3; } else p.pos = flat;
    }
    for (const [h, ax] of [[hx, 0], [hz, 2]]) if (h) {
      if (h.ref && h.ref.spawn && p.ground) h.ref.vel[ax] = Math.sign(p.vel[ax]) * 2.2;     // shove loose cubes
      p.vel[ax] = 0;
    }
    const hy = this.sweep(p, 1, p.vel[1] * dt);
    p.ground = !!hy && p.vel[1] <= 0 && !(p.mode >= 0 && !hy.ref && Math.hypot(p.vel[0], p.vel[2]) > 8);   // no friction on a portal rim mid-fling
    if (hy) { if (p.ground && !wasG && vy < -4) this.ev('land', { v: -vy }); p.vel[1] = 0; }
    if (!this.teleport(p)) this.unstick(p);
  }
  cap(b) { const l = len(b.vel); if (l > VMAX) b.vel = mul(b.vel, VMAX / l); }
  // Steer a fast faller toward a floor portal below
  funnel(p, wl, dt) {
    for (const P of this.portals) {
      if (P.n[1] < 0.5) continue;
      const h = p.pos[1] - P.k, dx = P.c[0] - p.pos[0], dz = P.c[2] - p.pos[2];
      if (h < 0 || h > 22 || Math.hypot(dx, dz) > 1.6) continue;
      const t = Math.max(h / -p.vel[1], 0.05), k = clamp((wl > 0.1 ? 4 : 10) * dt, 0, 1);
      p.vel[0] += (dx / t - p.vel[0]) * k; p.vel[2] += (dz / t - p.vel[2]) * k;
    }
  }
  images(T, V) {
    const r = [[T, V]];
    if (this.linked()) for (let i = 0; i < 2; i++) { const P = this.portals[i], Q = this.portals[1 - i]; r.push([this.xfPoint(P, Q, T), this.xfDir(P, Q, V)]); }
    return r;
  }
  stepCube(c, dt) {
    c.age += dt;
    if (c.dying > 0) {
      c.dying -= dt; c.pos = mad(c.pos, c.vel, dt * 0.3);
      if (c.dying <= 0) { c.dying = 0; c.pos = [...c.spawn]; c.prev = [...c.pos]; c.vel = [0, 0, 0]; c.yaw = 0; c.mode = -1; c.age = 0; this.ev('spawn', { pos: [...c.pos] }); }
      return;
    }
    const p = this.player, held = p.held === c;
    if (held) {
      // Hug the cube while flying so it fits through portals with you
      const fly = !p.ground && len(p.vel) > 6.6;
      const T = fly ? add(mad(p.pos, lookDir(p.yaw, 0), 0.25), [0, -0.15, 0]) : mad(this.eyePos(), lookDir(p.yaw, clamp(p.pitch, -0.85, 1.1)), 1.55);
      let best = null, bd = 1e9;
      for (const [t, v] of this.images(T, p.vel)) { const d = len(sub(t, c.pos)); if (d < bd) { bd = d; best = [t, v]; } }
      let v = mul(sub(best[0], c.pos), 16); const l = len(v); if (l > 14) v = mul(v, 14 / l);
      c.vel = add(v, best[1]);
      p.lost = bd > 1.3 ? p.lost + dt : 0;
      if (p.lost > 0.35 || bd > 4) this.drop();
      const dy = wrapAngle(p.yaw - c.yaw); if (bd < 1.6 && !(this.linked() && len(sub(c.pos, this.eyePos())) > 3)) c.yaw = wrapAngle(c.yaw + dy * Math.min(1, 14 * dt));
    } else {
      c.vel[1] -= G * dt;
      if (c.ground) {
        const s = Math.hypot(c.vel[0], c.vel[2]), k = s > 0 ? Math.max(0, s - 26 * dt) / s : 0; c.vel[0] *= k; c.vel[2] *= k;
        for (const b of this.buttons) {                      // settle onto button centres
          const dx = b.pos[0] - c.pos[0], dz = b.pos[2] - c.pos[2], d = Math.hypot(dx, dz);
          if (d < 0.85 && d > 0.01 && s < 1.5 && Math.abs(c.pos[1] - 0.4 - b.pos[1]) < 0.3) { const m = Math.min(d, 1.6 * dt); this.sweep(c, 0, dx / d * m); this.sweep(c, 2, dz / d * m); }
        }
        if (c.type !== 'lens') { const t = Math.round(c.yaw / (Math.PI / 2)) * Math.PI / 2; c.yaw += (t - c.yaw) * Math.min(1, 8 * dt); }
      }
    }
    this.cap(c); c.mode = this.portalMode(c, dt); this.nudge(c, dt);
    const vy = c.vel[1], wasG = c.ground;
    for (const ax of [0, 2]) { if (this.sweep(c, ax, c.vel[ax] * dt)) c.vel[ax] = 0; }
    const hy = this.sweep(c, 1, c.vel[1] * dt);
    c.ground = !!hy && c.vel[1] <= 0;
    if (hy) { if (!held && c.ground && !wasG && vy < -2) this.ev('thud', { pos: [...c.pos], v: -vy }); c.vel[1] = 0; }
    if (!this.teleport(c)) this.unstick(c);
  }
  // What would "use" act on right now? Looks through portals.
  target() {
    const p = this.player; if (p.held) return null;
    let o = this.eyePos(), d = this.look(), left = 2.7;
    for (let hop = 0; hop < 2; hop++) {
      const h = this.castVox(o, d, left), wall = h ? h.t : left; let best = null, bt = wall + 0.4;
      for (const pn of this.panes) bt = Math.min(bt, this.castBox(o, d, pn.min, pn.max));
      const limit = bt;
      for (const c of this.cubes) if (!c.dying) { const t = this.castBox(o, d, sub(lo(c), [.1, .1, .1]), add(hi(c), [.1, .1, .1])); if (t < bt) { bt = t; best = { cube: c }; } }
      for (const q of this.pedestals) { const t = this.castBox(o, d, add(q.pos, [-.35, 0, -.35]), add(q.pos, [.35, 1.35, .35])); if (t < bt) { bt = t; best = { pedestal: q }; } }
      if (best) return best;
      const i = this.portalAt(h);
      if (i >= 0) { const P = this.portals[i], Q = this.portals[1 - i]; o = mad(this.xfPoint(P, Q, h.p), Q.n, 0.005); d = this.xfDir(P, Q, d); left -= h.t; continue; }
      if (hop === 0) {                                       // forgiving cone for near misses
        let s = 0.88;
        for (const c of this.cubes) if (!c.dying) { const v = sub(c.pos, o), l = len(v), k = dot(v, d) / l; if (l < 2.3 && k > s && l < limit + 0.4) { s = k; best = { cube: c }; } }
      }
      return best;
    }
    return null;
  }
  use() {
    const p = this.player;
    if (p.held) { this.drop(); return; }
    const t = this.target(); if (!t) { this.ev('nope'); return; }
    if (t.cube) { p.held = t.cube; p.lost = 0; this.ev('grab'); }
    else { t.pedestal.left = t.pedestal.time; t.pedestal.press = 1; this.ev('press', { pos: t.pedestal.pos }); }
  }
  drop() {
    const c = this.player.held; if (!c) return; this.player.held = null;
    const s = Math.min(len(c.vel), Math.max(1.5, len(this.player.vel))); c.vel = mul(norm(c.vel), s);
    if (c.type === 'lens') { const q = Math.PI / 2, t = Math.round(c.yaw / q) * q; if (Math.abs(wrapAngle(t - c.yaw)) < 0.24) c.yaw = t; }
    this.ev('drop');
  }
  kill(why) { const p = this.player; if (p.dead > 0 || this.done) return; if (p.held) this.drop(); p.dead = 1.1; p.vel = [0, 0, 0]; this.deaths++; this.ev('die', { why }); }
  respawn() {
    const p = this.player; p.pos = add(this.spawn.pos, [0, 0.881, 0]); p.vel = [0, 0, 0]; p.yaw = this.spawn.yaw; p.pitch = 0; p.hp = 100; p.dead = 0; p.mode = -1; p.launch = 0;
    p.prevEye = this.eyePos(); this.ev('respawn');
  }
  fizzleCube(c) { if (c.dying) return; if (this.player.held === c) this.player.held = null; c.dying = 0.7; this.ev('fizzle', { pos: [...c.pos] }); }

  // ---------------------------------------------------------------- machinery
  updateSignals(dt) {
    for (const b of this.buttons) {
      const mn = [b.pos[0] - 0.55, b.pos[1] - 0.05, b.pos[2] - 0.55], mx = [b.pos[0] + 0.55, b.pos[1] + 0.2, b.pos[2] + 0.55];
      const on = [this.player, ...this.cubes].some(o => !(o.isPlayer && o.dead > 0) && !o.dying && this.player.held !== o && overlap(lo(o), hi(o), mn, mx, 0.02));
      if (on !== b.down) { b.down = on; if (this.time > 0.2) this.ev(on ? 'btnOn' : 'btnOff', { pos: b.pos }); }
      b.press += ((on ? 1 : 0) - b.press) * Math.min(1, dt * 14); this.sig[b.id] = on;
    }
    for (const q of this.pedestals) {
      const was = q.left; q.left = Math.max(0, q.left - dt); q.press = Math.max(0, q.press - dt * 3); this.sig[q.id] = q.left > 0;
      if (q.left > 0 && Math.ceil(q.left * 2) !== Math.ceil(was * 2)) this.ev('tick', { last: q.left < 1.5 });
      if (was > 0 && q.left === 0) this.ev('timeout');
    }
    for (const r of this.receivers) { this.sig[r.id] = r.lit; r.glow += ((r.lit ? 1 : 0) - r.glow) * Math.min(1, dt * 8); }
    for (const d of this.doors) {
      const on = this.cond(d.on); if (on !== d.was) { d.was = on; if (this.time > 0.05) this.ev(on ? 'doorOpen' : 'doorClose', { pos: d.min }); }
      if (!on && d.open < 0.95 && d.open > 0.3 && [this.player, ...this.cubes].some(o => overlap(lo(o), hi(o), d.min, d.max))) continue;
      d.open = clamp(d.open + (on ? 1 : -1) * dt * 2.6, 0, 1);
    }
    for (const f of this.fizz) f.active = this.cond(f.on);
  }
  updateMovers(dt) {
    for (const m of this.movers) {
      const L = len(m.delta), on = this.cond(m.on), nt = clamp(m.t + (on ? 1 : -1) * m.speed * dt / L, 0, 1); m.vel = [0, 0, 0];
      if (nt === m.t) { m.moving = false; continue; }
      if (!m.moving) { m.moving = true; this.ev('mover'); }
      const np = mad(m.base, m.delta, nt), d = sub(np, m.min), nmx = add(np, m.ext); let blocked = false; const riders = [];
      for (const b of [this.player, ...this.cubes]) {
        if (b.dying || this.player.held === b) continue;
        const f = b.pos[1] - b.half[1], over = b.pos[0] + b.half[0] > m.min[0] && b.pos[0] - b.half[0] < m.max[0] && b.pos[2] + b.half[2] > m.min[2] && b.pos[2] - b.half[2] < m.max[2];
        if (over && Math.abs(f - m.max[1]) < 0.06) riders.push(b);
        else if (overlap(lo(b), hi(b), np, nmx, 0.01)) blocked = true;
      }
      if (blocked) continue;
      m.min = np; m.max = nmx; m.t = nt; m.vel = mul(d, 1 / dt);
      for (const b of riders) { if (d[1] > 0) b.pos[1] = m.max[1] + b.half[1] + 1e-4; else b.pos[1] += d[1]; this.sweep(b, 0, d[0]); this.sweep(b, 2, d[2]); }
    }
  }
  updateBridges() {
    for (const B of this.bridges) {
      const on = this.cond(B.on); if (on !== B.active) { B.active = on; this.ev(on ? 'bridgeOn' : 'bridgeOff'); }
      B.segs = []; if (!on) continue;
      let o = mad(B.pos, B.dir, 0.001), d = B.dir, up = [0, 1, 0];
      for (let n = 0; n < 5; n++) {
        const h = this.castVox(o, d); let t = h ? h.t : 100, i = this.portalAt(h);
        for (const p of this.panes) { const k = this.castBox(o, d, p.min, p.max); if (k < t) { t = k; i = -1; } }
        for (const p of this.doors) if (p.open < 0.6) { const k = this.castBox(o, d, p.min, p.max); if (k < t) { t = k; i = -1; } }
        const e = mad(o, d, t), w = cross(d, up), mn = [0, 0, 0], mx = [0, 0, 0];
        for (let a = 0; a < 3; a++) { const x = Math.abs(w[a]) * 0.6 + Math.abs(up[a]) * 0.05; mn[a] = Math.min(o[a], e[a]) - x; mx[a] = Math.max(o[a], e[a]) + x; }
        B.segs.push({ min: mn, max: mx, a: o, b: e, d, up, w });
        if (i < 0) break;
        const P = this.portals[i], Q = this.portals[1 - i];
        o = mad(this.xfPoint(P, Q, e), Q.n, 0.001); d = this.xfDir(P, Q, d).map(Math.round); up = this.xfDir(P, Q, up).map(Math.round);
      }
    }
  }
  updateLasers(dt) {
    for (const r of this.receivers) r.hit = false;
    for (const c of this.cubes) c.powered = false;
    let burn = false;
    for (const L of this.lasers) {
      L.segs = []; let o = mad(L.pos, L.dir, 0.001), d = L.dir, skip = null;
      for (let n = 0; n < 24; n++) {
        const h = this.castVox(o, d); let t = h ? h.t : 100, i = this.portalAt(h), cube = null, wall = true;
        for (const p of this.doors) if (p.open < 0.6) { const k = this.castBox(o, d, p.min, p.max); if (k < t) { t = k; i = -1; wall = false; } }
        for (const p of this.movers) { const k = this.castBox(o, d, p.min, p.max); if (k < t) { t = k; i = -1; wall = false; } }
        for (const c of this.cubes) if (c !== skip && !c.dying) { const k = this.castBox(o, d, lo(c), hi(c)); if (k < t) { t = k; cube = c; i = -1; wall = false; } }
        const e = mad(o, d, t), end = cube && cube.type === 'lens' ? cube.pos : e;
        if (!this.player.dead && this.castBox(o, d, lo(this.player), hi(this.player)) < t) burn = true;
        L.segs.push({ a: o, b: end, stop: i < 0 && !(cube && cube.type === 'lens'), n: h && wall ? [0, 1, 2].map(a => a === h.axis ? h.sign : 0) : mul(d, -1) });
        if (cube && cube.type === 'lens') {
          if (cube.powered) break;
          cube.powered = true; skip = cube; o = [...cube.pos]; d = this.lensDir(cube); continue;
        }
        if (i >= 0) { const P = this.portals[i], Q = this.portals[1 - i]; o = mad(this.xfPoint(P, Q, e), Q.n, 0.001); d = norm(this.xfDir(P, Q, d)); skip = null; continue; }
        if (wall) for (const r of this.receivers) if (dot(r.dir, d) < -0.2 && len(sub(e, r.pos)) < 0.5) { r.hit = true; L.segs[L.segs.length - 1].b = r.pos; }
        break;
      }
    }
    for (const r of this.receivers) if (r.hit !== r.lit) { r.lit = r.hit; this.ev(r.lit ? 'rcvOn' : 'rcvOff', { pos: r.pos }); }
    const p = this.player; p.burning = burn;
    if (burn) { p.hp -= 110 * dt; if (p.hurt > 0.25) { this.ev('hurt'); p.hurt = 0; } if (p.hp <= 0) this.kill('laser'); }
    p.hurt += dt; if (p.hurt > 1 && !p.dead) p.hp = Math.min(100, p.hp + 45 * dt);
  }
  // Beam direction out of a lens cube, with a small snap toward a receiver it nearly points at.
  lensDir(c) {
    const f = lookDir(c.yaw, 0); let best = f, k = 0.9945;
    for (const r of this.receivers) { const v = sub(r.pos, c.pos), n = norm(v), q = dot(n, f); if (q > k && Math.abs(v[1]) < 0.6 && dot(n, r.dir) < -0.2) { k = q; best = n; } }
    return best;
  }
  triggers(dt) {
    const p = this.player, bodies = [...(p.dead > 0 ? [] : [p]), ...this.cubes.filter(c => !c.dying)];
    for (const b of bodies) {
      const f = [b.pos[0], b.pos[1] - b.half[1] * 0.6, b.pos[2]].map(Math.floor);
      if (this.at(...f) === GOO) { if (b.isPlayer) this.kill('goo'); else { this.ev('splash', { pos: [...b.pos] }); this.fizzleCube(b); } }
      for (const q of this.fizz) if (q.active && overlap(lo(b), hi(b), q.min, q.max)) { if (b.isPlayer) this.clearPortals(); else this.fizzleCube(b); }
      for (const q of this.plates) {
        if (this.player.held === b) continue;
        const feet = b.pos[1] - b.half[1];
        if (Math.abs(b.pos[0] - q.pos[0]) < 0.75 && Math.abs(b.pos[2] - q.pos[2]) < 0.75 && Math.abs(feet - q.pos[1]) < 0.12 && b.vel[1] <= 0.1) {
          const ox = q.pos[0] - b.pos[0], oz = q.pos[2] - b.pos[2]; if (b.isPlayer) this.ev('shift', { d: [ox, 0, oz] }); b.pos[0] += ox; b.pos[2] += oz;
          const vy = Math.sqrt(2 * G * Math.max(0.1, q.apex - b.pos[1])), t = vy / G + Math.sqrt(2 * Math.max(0, q.apex - q.to[1]) / G);
          b.vel = [(q.to[0] - b.pos[0]) / t, vy, (q.to[2] - b.pos[2]) / t]; b.ground = false; if (b.isPlayer) { p.launch = t * 0.9; p.coyote = 0; }
          q.kick = 1; this.ev('launch', { pos: q.pos });
        }
      }
    }
    for (const q of this.plates) q.kick = Math.max(0, q.kick - dt * 1.6);
    if (p.dead > 0) return;
    for (const c of this.b.checkpoints) if (!c.hit && overlap(lo(p), hi(p), c.min, c.max)) { c.hit = true; this.spawn = { pos: c.pos, yaw: c.yaw }; this.ev('checkpoint'); }
    const f = this.finish;
    if (!this.done && f && overlap(p.pos, p.pos, f.min, f.max)) { this.done = true; this.ev('complete'); }
  }
}
