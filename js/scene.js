// Turns simulation state into things the renderer can draw: instances, beams, bridges, particles.
import { add, sub, mul, mad, dot, cross, norm, lerp3, mat4Mul, mat4Basis, mat4Trans, mat4YawScale, mat4Dir, clamp } from './vec.js';
import { Renderer } from './render.js';

const RED = [1.0, .16, .05], ORANGE = [1, .42, .08], CYAN = [.25, .75, 1], WHITEG = [.9, .95, 1];
const facing = (p, d) => { const up = Math.abs(d[1]) > .5 ? [0, 0, 1] : [0, 1, 0], x = norm(cross(up, d)); return mat4Basis(x, cross(d, x), d, p); };   // local +z -> d
const rotX = a => mat4Basis([1, 0, 0], [0, Math.cos(a), Math.sin(a)], [0, -Math.sin(a), Math.cos(a)], [0, 0, 0]);
const NP = 400;

export class Scene {
  constructor(world, rend) {
    this.w = world; this.r = rend; this.M = rend.models; this.bk = rend.lv.bk; this.time = 0; this.pts = new Float32Array(NP * 8); this.ptN = 0; this.parts = []; this.sprites = [];
    this.portals = [null, null]; this.pscale = [0, 0]; this.colors = [[.1, .5, 1.6], [1.6, .55, .06]]; this.occ = []; this.fx = []; this.insts = []; this.linked = false; this.gunKick = 0; this.lastFired = 0; this.walk = 0; this.bob = 0; this.sway = [0, 0]; this.thirdPerson = false;
    const pr = (p, d) => this.bk.probe(d ? mad(p, d, .3) : p), S = this.stat = [];
    world.lasers.forEach(l => S.push({ mesh: this.M.emitter, m: facing(l.pos, l.dir), probe: pr(l.pos, l.dir), glow: mul(RED, 3) }));
    this.rcv = world.receivers.map(r => ({ mesh: this.M.receiver, m: facing(r.pos, r.dir), probe: pr(r.pos, r.dir) }));
    this.brg = world.bridges.map(b => ({ mesh: this.M.bridgeEm, m: facing(b.pos, b.dir), probe: pr(b.pos, b.dir) }));
    this.btn = world.buttons.map(b => { const q = pr(add(b.pos, [0, .4, 0])); return [{ mesh: this.M.btnBase, m: mat4Trans(b.pos), probe: q }, { mesh: this.M.btnTop, m: null, probe: q }]; });
    this.ped = world.pedestals.map(b => { const q = pr(add(b.pos, [0, 1, 0])); return [{ mesh: this.M.ped, m: mat4Trans(b.pos), probe: q }, { mesh: this.M.pedBtn, m: null, probe: q }]; });
    this.plt = world.plates.map(b => { const q = pr(add(b.pos, [0, .4, 0])), d = [b.to[0] - b.pos[0], 0, b.to[2] - b.pos[2]], yaw = Math.atan2(-d[0], -d[2]); return [{ mesh: this.M.plateBase, m: mat4YawScale(b.pos, yaw), probe: q, glow: mul(CYAN, 1.6) }, { mesh: this.M.plateTop, yaw, m: null, probe: q, glow: mul(CYAN, 2.2) }]; });
    this.dr = world.doors.map(d => {
      const ax = d.max[0] - d.min[0] < d.max[2] - d.min[2] ? 0 : 2, c = mul(add(d.min, d.max), .5), yaw = ax === 2 ? 0 : Math.PI / 2, f = d.face, q = pr(mad(c, f, .75)), lat = ax === 2 ? [1, 0, 0] : [0, 0, 1];
      S.push({ mesh: this.M.doorFrame, m: mat4YawScale(c, yaw), probe: q });
      const conds = d.on || [], lamps = conds.map((k, i) => { const p = add(add(mad(c, f, .515), [0, 1.98, 0]), mul(lat, (i - (conds.length - 1) / 2) * .34)); return { k, i: { mesh: this.M.lamp, m: facing(p, f), probe: q } }; });
      return { L: { mesh: this.M.doorL, probe: q }, R: { mesh: this.M.doorL, probe: q }, c, yaw, lat, lamps };
    });
    this.mv = world.movers.map((m, i) => ({ mesh: rend.lv.movers[i], probe: pr(add(m.min, [m.ext[0] / 2, .6, m.ext[2] / 2])) }));
    world.panes.forEach((p, i) => { const thin = p.max[0] - p.min[0] < p.max[2] - p.min[2] ? [-.6, 0, 0] : [0, 0, -.6]; S.push({ mesh: rend.lv.panes[i], m: mat4Trans([0, 0, 0]), probe: pr(add(mul(add(p.min, p.max), .5), thin)) }); });
    world.fizz.forEach(f => {
      const ax = f.max[0] - f.min[0] < f.max[2] - f.min[2] ? 0 : 2, u = 2 - ax, c = mul(add(f.min, f.max), .5); f.vis = { c, u: u === 0 ? [1, 0, 0] : [0, 0, 1], hu: (f.max[u] - f.min[u]) / 2, hy: (f.max[1] - f.min[1]) / 2 };
      for (const s of [-1, 1]) { const m = mat4YawScale(mad(c, f.vis.u, s * (f.vis.hu - .06)), ax === 2 ? 0 : Math.PI / 2); for (let i = 4; i < 7; i++) m[i] *= f.vis.hy; S.push({ mesh: this.M.fizzPost, m, probe: pr(add(c, ax === 2 ? [0, 0, -.6] : [-.6, 0, 0])), glow: mul(CYAN, 1.5) }); }
    });
    this.cubes = world.cubes.map(c => ({ probe: null, at: [1e9, 0, 0], glow: 0 })); this.me = { probe: null, at: [1e9, 0, 0] };
    const s = world.sign; if (s) { const lat = Math.abs(s.n[0]) > .5 ? [0, 0, -s.n[0]] : [s.n[2], 0, 0], e = pr(add(s.pos, mul(s.n, .3))), k = Math.abs(s.n[0]) > .5 ? 0 : 4; this.sign = { c: s.pos, u: mul(lat, .5), v: [0, .75, 0], l: clamp(e[k * 3 + 1] * .9, .25, 1.2) }; }
  }
  // Keep a smoothed ambient cube for something that moves
  track(o, p, dt) {
    const d = Math.hypot(p[0] - o.at[0], p[1] - o.at[1], p[2] - o.at[2]);
    if (d > .35) { o.want = this.bk.probe(p); o.at = [...p]; if (!o.probe || d > 3) o.probe = o.want.slice(); }
    const k = Math.min(1, dt * 10); for (let i = 0; i < 18; i++) o.probe[i] += (o.want[i] - o.probe[i]) * k; return o.probe;
  }
  spark(p, n, col, count, sp = 3, size = .03, life = .6, g = 6) {
    for (let i = 0; i < count; i++) { if (this.parts.length >= NP) this.parts.shift(); const v = norm([Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1]); this.parts.push({ p: [...p], v: mul(add(v, mul(n, .9)), sp * (.3 + Math.random())), col, life: life * (.5 + Math.random()), t: 0, size, g }); }
  }
  events(evs) {
    for (const e of evs) {
      if (e.type === 'shot') {
        this.lastFired = e.i; this.gunKick = 1; const d = norm(sub(e.to, e.from)), l = Math.hypot(...sub(e.to, e.from)); this.shotFx = { a: e.from, b: e.to, t: 0, i: e.i, d, l, ok: e.ok };
        this.spark(mad(e.to, d, -.05), mul(d, -1), this.colors[e.i], e.ok ? 26 : 14, e.ok ? 3.5 : 2, .035, .5);
      } else if (e.type === 'fizzle') this.spark(e.pos, [0, .5, 0], [1.2, 1.5, 1.8], 50, 1.4, .04, .9, -1);
      else if (e.type === 'launch') this.spark(add(e.pos, [0, .1, 0]), [0, 1.5, 0], CYAN, 20, 3, .03, .5);
      else if (e.type === 'splash') this.spark(e.pos, [0, 1.5, 0], [.5, .55, .15], 40, 3, .06, .8, 9);
      else if (e.type === 'cubeport') this.spark(e.pos, [0, 0, 0], WHITEG, 8, 1.5, .02, .4);
      else if (e.type === 'clear') this.colors.forEach((c, i) => { const P = this.portals[i]; if (P) this.spark(P.c, P.n, c, 40, 2.5, .04, .7, 1); });
    }
  }
  update(dt, alpha, cam) {
    const w = this.w, I = this.insts = [...this.stat], F = this.fx = []; this.time += dt; const T = this.time;
    this.portals = w.portals; this.linked = w.linked(); this.occ = [];
    for (let i = 0; i < 2; i++) { const P = w.portals[i]; this.pscale[i] = P ? 1 - Math.pow(1 - clamp((w.time - P.born) / .28, 0, 1), 3) : 0; if (P && this.pscale[i] < .02) this.pscale[i] = .02; }
    // machinery
    w.receivers.forEach((r, i) => { const o = this.rcv[i]; o.glow = mul(ORANGE, .12 + r.glow * 3.2); I.push(o); if (r.glow > .05) F.push({ mode: 0, c: mad(r.pos, r.dir, .16), r: 1.1, col: ORANGE, a: r.glow * .5 }); });
    w.bridges.forEach((b, i) => { const o = this.brg[i]; o.glow = mul(CYAN, b.active ? 2.6 : .1); I.push(o); for (const s of b.segs) { const l = sub(s.b, s.a), h = Math.hypot(...l) / 2; for (const k of [-.05, .05]) F.push({ mode: 4, c: add(mul(add(s.a, s.b), .5), mul(s.up, k)), u: mul(l, .5), v: mul(s.w, .6), col: [.22, .62, 1], len: [h, .6] }); } });
    w.buttons.forEach((b, i) => { const [a, t] = this.btn[i]; a.glow = b.down ? mul(ORANGE, 2.4) : mul(WHITEG, .5); t.m = mat4Trans(add(b.pos, [0, .02 - b.press * .075, 0])); I.push(a, t); });
    w.pedestals.forEach((b, i) => { const [a, t] = this.ped[i]; a.glow = b.left > 0 ? mul(ORANGE, 1.6 + Math.sin(T * (b.left < 1.5 ? 24 : 10))) : mul(WHITEG, .5); t.m = mat4Trans(add(b.pos, [0, 1.09 - b.press * .045, 0])); I.push(a, t); });
    w.plates.forEach((b, i) => { const [a, t] = this.plt[i], k = b.kick > .75 ? (1 - b.kick) * 4 : b.kick / .75, r = -k * .75; t.m = mat4Mul(mat4Mul(mat4YawScale(b.pos, t.yaw), mat4Trans([0, 0, -.68])), mat4Mul(rotX(-r), mat4Trans([0, 0, .68]))); I.push(a, t); });
    w.doors.forEach((d, i) => {
      const o = this.dr[i], e = d.open * d.open * (3 - 2 * d.open), g = mul(d.was ? CYAN : ORANGE, 1.7), a = o.yaw;
      o.L.m = mat4YawScale(mad(o.c, o.lat, -.5 - e * .98), a); o.R.m = mat4YawScale(mad(o.c, o.lat, .5 + e * .98), a + Math.PI); if (a) { const t = o.L.m; o.L.m = mat4YawScale(mad(o.c, o.lat, .5 + e * .98), a); o.R.m = mat4YawScale(mad(o.c, o.lat, -.5 - e * .98), a + Math.PI); }
      o.L.glow = o.R.glow = g; if (d.open < .995) I.push(o.L, o.R);
      for (const l of o.lamps) { l.i.glow = w.sig[l.k] ? mul(ORANGE, 3) : [.02, .025, .03]; I.push(l.i); }
    });
    w.movers.forEach((m, i) => { const o = this.mv[i], c = add(m.min, mul(m.ext, .5)); o.m = mat4Trans(c); o.glow = mul(w.cond(m.on) ? CYAN : ORANGE, 1.6); I.push(o); });
    for (const f of w.fizz) if (f.active) { const v = f.vis; F.push({ mode: 5, c: v.c, u: mul(v.u, v.hu), v: [0, v.hy, 0], col: [.35, .75, 1], len: [v.hu, v.hy] }); }
    for (const p of w.panes) if (p.type === 'glass') { const ax = p.max[0] - p.min[0] < p.max[2] - p.min[2] ? 0 : 2, u = 2 - ax, hu = (p.max[u] - p.min[u]) / 2, hy = (p.max[1] - p.min[1]) / 2; F.push({ mode: 6, c: mul(add(p.min, p.max), .5), u: u === 0 ? [hu, 0, 0] : [0, 0, hu], v: [0, hy, 0], col: [1, 1, 1], len: [hu, hy] }); }
    // cubes, duplicated on the far side while they straddle a portal
    w.cubes.forEach((c, i) => {
      const o = this.cubes[i], tele = c.prev && Math.hypot(...sub(c.prev, c.pos)) > 1, p = c.prev && !tele ? lerp3(c.prev, c.pos, alpha) : c.pos, pr = this.track(o, p, dt);
      o.glow += ((c.powered ? 1 : 0) - o.glow) * Math.min(1, dt * 12); const lens = c.type === 'lens', on = w.buttons.some(b => b.down && Math.hypot(b.pos[0] - p[0], b.pos[2] - p[2]) < .7);
      const inst = { mesh: this.M[c.type === 'lens' ? 'lens' : 'cube'], m: mat4YawScale(p, c.yaw), probe: pr, glow: lens ? add(mul(RED, o.glow * 3), mul(CYAN, .55 * (1 - o.glow))) : on ? mul(ORANGE, 2) : mul(CYAN, .9), fade: c.dying ? clamp(1 - c.dying / .7, .02, 1) : 0 };
      I.push(inst); this.ghost(c, inst); if (!c.dying) this.addOcc(p, .5, c);
    });
    // the player, seen only through portals
    const P = w.player; if (!P.dead) {
      const e = cam.simEye, feet = [e[0], e[1] - P.eye - P.half[1], e[2]], pr = this.track(this.me, [e[0], e[1] - .6, e[2]], dt), sp = P.ground ? Math.hypot(P.vel[0], P.vel[2]) : 0; this.walk += sp * dt * 2.1; const sw = Math.sin(this.walk) * clamp(sp / 5, 0, 1) * .65, B = mat4YawScale(feet, P.yaw), glow = mul(this.colors[this.lastFired], 1.5), air = P.ground ? 0 : .35;
      const parts = [{ mesh: this.M.body, m: B, probe: pr, glow, body: true }, ...[-1, 1].map(s => ({ mesh: this.M.leg, m: mat4Mul(mat4Mul(B, mat4Trans([s * .1, .86, 0])), rotX(sw * s + air * s)), probe: pr, body: true }))];
      for (const i of parts) { I.push(i); this.ghost(P, i, true); } this.addOcc(add(feet, [0, .35, 0]), .27, P); this.addOcc(add(feet, [0, 1.05, 0]), .32, P);
    }
    // beams
    for (const L of w.lasers) for (const s of L.segs) { F.push({ mode: 3, a: s.a, b: s.b, col: [2.2, .16, .05] }); if (s.stop) { const q = mad(s.b, s.n, .02); F.push({ mode: 0, c: q, r: .55, col: [2.4, .5, .15], a: .9 + .3 * Math.sin(T * 43), pull: .06 }); if (Math.random() < dt * 26) this.spark(q, s.n, [2.2, .9, .3], 1, 2.2, .022, .45); } }
    // portal shot tracer
    const sh = this.shotFx; if (sh) { sh.t += dt; const d = sh.t * 90; if (d < sh.l + 6) { const h = Math.min(d, sh.l), o = [sh.a[0], sh.a[1] - .12, sh.a[2]], q = lerp3(o, sh.b, h / Math.max(sh.l, .01)); if (h > .6 || sh.l < 1) F.push({ mode: 0, c: q, r: .45, col: this.colors[sh.i], a: 2.2 * (1 - clamp((d - sh.l) / 6, 0, 1)) }); } else this.shotFx = null; }
    // particles
    this.ptN = 0; this.parts = this.parts.filter(p => (p.t += dt) < p.life);
    for (const p of this.parts) { p.v[1] -= p.g * dt; p.p = mad(p.p, p.v, dt); const k = 1 - p.t / p.life; this.pts.set([p.p[0], p.p[1], p.p[2], p.size * 2, p.col[0] * 1.6, p.col[1] * 1.6, p.col[2] * 1.6, k], this.ptN++ * 8); }
    // first person device
    if (cam.gun && !P.dead) {
      const sp = P.ground ? Math.hypot(P.vel[0], P.vel[2]) : 0; this.gunKick = Math.max(0, this.gunKick - dt * 5); this.bob += (clamp(sp / 5.5, 0, 1) - this.bob) * Math.min(1, dt * 8);
      const k = this.gunKick * this.gunKick, bx = Math.sin(this.walk) * .009 * this.bob * cam.bobK, by = -Math.abs(Math.cos(this.walk)) * .011 * this.bob * cam.bobK, vy = clamp(-P.vel[1] * .0022, -.03, .03); this.fall = (this.fall || 0) + (vy - (this.fall || 0)) * Math.min(1, dt * 10); const lift = P.held ? .025 : 0;
      const L = mat4Mul(mat4Trans([.2 + bx + this.sway[0], -.178 + by + this.fall + lift + this.sway[1], -.45 + k * .06]), mat4Mul(rotX(.05 + k * .13), mat4YawScale([0, 0, 0], .07 + this.sway[0] * 1.2, .56)));
      this.gun = { mesh: this.M.gun, m: mat4Mul(cam.m, L), probe: this.me.probe, glow: mul(this.colors[this.lastFired], 1.1 + k * 3) };
    } else this.gun = null;
  }
  ghost(b, inst, me) {
    if (b.mode < 0 || !this.linked) return; const m = Renderer.portalMatrix(this.portals[b.mode], this.portals[1 - b.mode]), g = { ...inst, m: mat4Mul(m, inst.m), body: false }; if (me) g.ghostVia = b.mode; this.insts.push(g);
  }
  addOcc(p, r, b) {
    if (this.occ.length < 11) this.occ.push([...p, r]);
    if (b.mode >= 0 && this.linked && this.occ.length < 11) this.occ.push([...this.w.xfPoint(this.portals[b.mode], this.portals[1 - b.mode], p), r]);
  }
}
