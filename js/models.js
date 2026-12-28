// Small procedural meshes. Vertex: pos3 normal3 colour3 gloss glow
import { sub, cross, dot, norm, add, mul } from './vec.js';

export class Geo {
  constructor() { this.v = []; this.s = { col: [.6, .6, .6], gloss: .4, glow: 0 }; }
  set(col, gloss = .4, glow = 0) { this.s = { col: typeof col === 'number' ? [col, col, col * 1.02] : col, gloss, glow }; return this; }
  vert(p, n) { this.v.push(...p, ...n, ...this.s.col, this.s.gloss, this.s.glow); }
  tri(a, b, c, na, nb, nc) {
    if (dot(cross(sub(b, a), sub(c, a)), add(add(na, nb), nc)) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; }
    this.vert(a, na); this.vert(b, nb); this.vert(c, nc);
  }
  quad(a, b, c, d, na, nb, nc, nd) { this.tri(a, b, c, na, nb, nc); this.tri(a, c, d, na, nc, nd); }
  box(c, h, bevel = .02) {
    const V = {}, k = (a, s) => a + ':' + s.join();
    bevel = Math.min(bevel, h[0] * .9, h[1] * .9, h[2] * .9);
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) for (let a = 0; a < 3; a++) {
      const s = [x, y, z], n = [0, 0, 0]; n[a] = s[a];
      V[k(a, s)] = [s.map((q, i) => c[i] + q * (h[i] - (i === a ? 0 : bevel))), n];
    }
    const Q = l => { const q = l.map(i => V[i]); this.quad(q[0][0], q[1][0], q[2][0], q[3][0], q[0][1], q[1][1], q[2][1], q[3][1]); };
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, w = (a + 2) % 3, S = (sa, su, sw) => { const s = [0, 0, 0]; s[a] = sa; s[u] = su; s[w] = sw; return s; };
      for (const s of [-1, 1]) {
        Q([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => k(a, S(s, p, q))));
        for (const t of [-1, 1]) Q([k(a, S(s, t, -1)), k(a, S(s, t, 1)), k(u, S(s, t, 1)), k(u, S(s, t, -1))]);
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const q = [0, 1, 2].map(a => V[k(a, [x, y, z])]); this.tri(q[0][0], q[1][0], q[2][0], q[0][1], q[1][1], q[2][1]); }
    return this;
  }
  // Surface of revolution along an axis: profile = [[offset, radius], ...]
  lathe(c, axis, prof, seg = 20, caps = true) {
    const u = (axis + 1) % 3, w = (axis + 2) % 3;
    const P = (o, r, a) => { const p = [...c]; p[axis] += o; p[u] += Math.cos(a) * r; p[w] += Math.sin(a) * r; return p; };
    const N = (nx, nr, a) => { const n = [0, 0, 0]; n[axis] = nx; n[u] = Math.cos(a) * nr; n[w] = Math.sin(a) * nr; return norm(n); };
    for (let i = 0; i + 1 < prof.length; i++) {
      const [o0, r0] = prof[i], [o1, r1] = prof[i + 1], l = Math.hypot(o1 - o0, r1 - r0) || 1, sgn = prof[prof.length - 1][0] >= prof[0][0] ? 1 : -1, nx = -(r1 - r0) / l * sgn, nr = Math.abs(o1 - o0) / l || 1e-3;
      for (let s = 0; s < seg; s++) { const a = s / seg * 6.28319, b = (s + 1) / seg * 6.28319; this.quad(P(o0, r0, a), P(o0, r0, b), P(o1, r1, b), P(o1, r1, a), N(nx, nr, a), N(nx, nr, b), N(nx, nr, b), N(nx, nr, a)); }
    }
    if (caps) for (const [e, d] of [[prof[0], prof[0][0] <= prof[prof.length - 1][0] ? -1 : 1], [prof[prof.length - 1], prof[0][0] <= prof[prof.length - 1][0] ? 1 : -1]]) if (e[1] > .001) {
      const n = [0, 0, 0]; n[axis] = d; const m = [...c]; m[axis] += e[0];
      for (let s = 0; s < seg; s++) this.tri(m, P(e[0], e[1], s / seg * 6.28319), P(e[0], e[1], (s + 1) / seg * 6.28319), n, n, n);
    }
    return this;
  }
  cyl(c, axis, r, h, seg = 20, bev = .015) { return this.lathe(c, axis, [[-h, r - bev], [-h + bev, r], [h - bev, r], [h, r - bev]], seg); }
  ball(c, r, sy = 1, seg = 18) { const p = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI; p.push([Math.sin(a) * r * sy, Math.max(.0005, Math.cos(a) * r)]); }
    const i0 = this.v.length; this.lathe(c, 1, p, seg, false);
    for (let i = i0; i < this.v.length; i += 11) { const n = norm([this.v[i] - c[0], (this.v[i + 1] - c[1]) / (sy * sy), this.v[i + 2] - c[2]]); this.v[i + 3] = n[0]; this.v[i + 4] = n[1]; this.v[i + 5] = n[2]; } return this; }
  get data() { return new Float32Array(this.v); }
}

function cubeBody(g, frame, core) {
  g.set(core, .3).box([0, 0, 0], [.355, .355, .355], .02);
  g.set(frame, .45);
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) g.box([x * .275, y * .275, z * .275], [.125, .125, .125], .035);
  g.set(frame * .8, .4);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { g.box([a * .33, b * .33, 0], [.045, .045, .2], .01); g.box([a * .33, 0, b * .33], [.045, .2, .045], .01); g.box([0, a * .33, b * .33], [.2, .045, .045], .01); }
}
export function buildModels() {
  const M = {}, mk = (n, f) => { const g = new Geo(); f(g); M[n] = g.data; };
  mk('cube', g => { cubeBody(g, .72, .22); for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const c = [0, 0, 0]; c[a] = s * .362; g.set(.5, .5).cyl(c, a, .17, .016, 24); c[a] = s * .372; g.set([.3, .3, .3], .3, 1).cyl(c, a, .125, .012, 24, .004); c[a] = s * .38; g.set(.62, .5).cyl(c, a, .085, .012, 20, .006); } });
  mk('lens', g => { cubeBody(g, .34, .12); g.set(.55, .6).cyl([0, 0, -.375], 2, .24, .03, 28); g.set([.2, .2, .2], .9, 1).lathe([0, 0, -.395], 2, [[0, .19], [-.03, .15], [-.045, .08], [-.05, .001]], 24, false); for (const s of [-1, 1]) g.set([.2, .2, .2], .4, .5).cyl([s * .365, 0, 0], 0, .1, .015, 16, .004); g.set([.2, .2, .2], .4, .5).cyl([0, 0, .365], 2, .1, .015, 16, .004); g.set(.5, .4).box([0, .38, -.1], [.03, .012, .14], .006).box([0, .38, -.24], [.08, .012, .025], .006); });
  mk('btnBase', g => { g.set(.3, .4).lathe([0, 0, 0], 1, [[0, .82], [.035, .8], [.06, .7], [.06, .62], [.02, .6]], 36, false); g.set([.3, .3, .3], .2, 1).lathe([0, 0, 0], 1, [[.0595, .72], [.064, .7], [.0605, .68]], 36, false); });
  mk('btnTop', g => { g.set([.62, .12, .08], .5, 0).lathe([0, 0, 0], 1, [[0, .59], [.09, .585], [.115, .55], [.115, .001]], 36, false); g.set(.75, .5).lathe([0, 0, 0], 1, [[.115, .3], [.122, .28], [.122, .2], [.115, .18]], 30, false); });
  mk('ped', g => { g.set(.68, .5).lathe([0, 0, 0], 1, [[0, .22], [.04, .2], [.07, .1], [.95, .085], [1.0, .14], [1.08, .15], [1.1, .13]], 22); g.set([.3, .3, .3], .3, 1).lathe([0, 0, 0], 1, [[1.02, .149], [1.03, .155], [1.05, .155], [1.06, .15]], 22, false); });
  mk('pedBtn', g => g.set([.7, .1, .06], .7).lathe([0, 0, 0], 1, [[0, .09], [.05, .085], [.07, .05], [.075, .001]], 20, false));
  mk('doorL', g => { g.set(.52, .45).box([0, 0, 0], [.5, 1.5, .1], .02); g.set(.34, .4); for (const y of [-1.05, 0, 1.05]) for (const s of [-1, 1]) g.box([-.05, y, s * .1], [.36, .4, .018], .015); g.set([.3, .3, .3], .3, 1); for (const s of [-1, 1]) g.box([.43, 0, s * .105], [.022, 1.3, .01], .004); g.set(.7, .5); for (const s of [-1, 1]) g.box([.485, 0, s * .06], [.02, 1.49, .06], .01); });
  mk('doorFrame', g => { g.set(.26, .4); for (const s of [-1, 1]) for (const f of [-1, 1]) g.box([s * 1.06, 0, f * .5], [.09, 1.56, .05], .02); for (const f of [-1, 1]) g.box([0, 1.56, f * .5], [1.15, .09, .05], .02); });
  mk('lamp', g => { g.set(.2, .4).cyl([0, 0, 0], 2, .11, .03, 20); g.set([.15, .15, .15], .5, 1).cyl([0, 0, .025], 2, .075, .015, 20, .006); });
  mk('emitter', g => { g.set(.28, .4).box([0, 0, .06], [.3, .3, .06], .03); g.set(.62, .6).lathe([0, 0, 0], 2, [[.1, .2], [.22, .17], [.3, .1], [.3, .06]], 22, false); g.set([.3, .1, .08], .5, 1).lathe([0, 0, 0], 2, [[.27, .075], [.295, .001]], 16, false); });
  mk('receiver', g => { g.set(.28, .4).cyl([0, 0, .03], 2, .46, .03, 32); g.set(.66, .5).lathe([0, 0, 0], 2, [[.06, .4], [.13, .37], [.13, .3], [.07, .26]], 32, false); g.set([.18, .16, .15], .5, 1).lathe([0, 0, 0], 2, [[.065, .27], [.1, .16], [.11, .001]], 28, false); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .785; g.set(.2, .4).box([Math.cos(a) * .4, Math.sin(a) * .4, .1], [.05, .05, .05], .012); } });
  mk('bridgeEm', g => { g.set(.6, .5).box([0, .1, .07], [.74, .05, .07], .02).box([0, -.1, .07], [.74, .05, .07], .02).box([.7, 0, .07], [.05, .13, .07], .02).box([-.7, 0, .07], [.05, .13, .07], .02); g.set([.2, .3, .35], .3, 1).box([0, 0, .03], [.64, .04, .03], .005); });
  mk('plateBase', g => { g.set(.26, .4).box([0, .02, 0], [.82, .02, .82], .015); g.set([.3, .3, .3], .3, 1); for (const s of [-1, 1]) { g.box([s * .77, .035, 0], [.02, .012, .7], .004); g.box([0, .035, s * .77], [.7, .012, .02], .004); } });
  mk('plateTop', g => { g.set(.66, .5).box([0, .05, 0], [.68, .025, .68], .02); g.set([.3, .3, .3], .3, 1); for (let i = 0; i < 3; i++) for (const s of [-1, 1]) g.box([s * .16, .076, .3 - i * .28 - .0], [.17, .006, .045], .003); });
  mk('fizzPost', g => { g.set(.6, .5).box([0, 0, 0], [.07, 1, .14], .02); g.set([.3, .3, .3], .3, 1).box([0, 0, 0], [.074, .92, .03], .005); });
  // Test subject, feet at the origin, facing -z
  const suit = [.62, .33, .12], dark = .1;
  mk('body', g => {
    g.set(suit, .15).lathe([0, 0, 0], 1, [[.84, .15], [.92, .19], [1.05, .17], [1.25, .2], [1.4, .19], [1.48, .09]], 16);
    g.set(dark, .4).lathe([0, 0, 0], 1, [[.9, .2], [.91, .205], [.96, .2], [.97, .19]], 16, false); g.set(.75, .4).box([0, 1.25, .19], [.12, .15, .05], .03);
    g.set([.62, .46, .37], .2).ball([0, 1.6, -.01], .11, 1.15); g.set([.13, .1, .08], .3).ball([0, 1.64, .025], .115, 1.05);
    g.set(suit, .15).lathe([.24, 1.32, -.1], 2, [[-.32, .05], [-.05, .06], [.12, .075]], 12).lathe([-.22, 1.28, -.12], 2, [[-.3, .05], [0, .06], [.12, .07]], 12);
    g.set(.85, .6).lathe([.12, 1.24, -.5], 2, [[-.2, .06], [-.1, .1], [.1, .1], [.2, .05]], 16); g.set([.2, .2, .2], .4, 1).lathe([.12, 1.24, -.5], 2, [[-.21, .02], [-.2, .055]], 12);
  });
  mk('leg', g => { g.set(suit, .15).lathe([0, 0, 0], 1, [[-.62, .062], [-.4, .07], [0, .1]], 12); g.set(.8, .4).lathe([0, 0, 0], 1, [[-.8, .06], [-.6, .07], [-.55, .06]], 12); g.set(dark, .4).box([0, -.82, -.04], [.065, .03, .13], .02); });
  // First person device
  mk('gun', g => {
    g.set(.86, .75).lathe([0, 0, 0], 2, [[.3, .07], [.24, .105], [.05, .12], [-.12, .11], [-.2, .085]], 28);
    g.set(.09, .5).lathe([0, 0, 0], 2, [[-.19, .08], [-.3, .068], [-.34, .072], [-.36, .06]], 26); g.set(.09, .5).lathe([0, 0, 0], 2, [[.02, .1225], [.0, .125], [-.03, .125], [-.05, .121]], 28, false);
    g.set([.2, .2, .2], .6, 1).lathe([0, 0, 0], 2, [[-.355, .05], [-.37, .03], [-.375, .001]], 20, false).lathe([0, .118, .1], 1, [[0, .028], [.012, .024], [.016, .001]], 16, false);
    g.set([.2, .2, .2], .6, .6).box([0, .085, -.24], [.008, .01, .06], .003);
    for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + i * 2.0944, x = Math.cos(a), y = Math.sin(a); g.set(.12, .5).box([x * .115, y * .115, -.27], [.014, .014, .075], .006).box([x * .1, y * .1, -.38], [.011, .011, .07], .005); g.set(.8, .6).box([x * .085, y * .085, -.46], [.009, .009, .03], .004); }
    g.set(.12, .3).lathe([0, -.1, .22], 1, [[-.16, .035], [0, .04]], 12); g.set(suit, .15).lathe([.02, -.09, .34], 2, [[-.02, .055], [.35, .075]], 14);
  });
  return M;
}
export function moverGeo(h) {
  const g = new Geo(); g.set(.5, .5).box([0, 0, 0], h, .03); g.set(.3, .4).box([0, h[1] - .004, 0], [h[0] - .14, .012, h[2] - .14], .006);
  g.set([.3, .3, .3], .3, 1); for (const s of [-1, 1]) { g.box([0, 0, s * h[2]], [h[0] - .2, .025, .008], .004); g.box([s * h[0], 0, 0], [.008, .025, h[2] - .2], .004); } return g.data;
}
export function paneGeo(min, max, grate) {                     // world-space frame, plus bars for gratings
  const g = new Geo(), ax = max[0] - min[0] < max[2] - min[2] ? 0 : 2, u = 2 - ax, c = mul(add(min, max), .5), hu = (max[u] - min[u]) / 2, hy = (max[1] - min[1]) / 2;
  const B = (pu, py, su, sy, t, b = .008) => { const p = [...c], h = [0, 0, 0]; p[u] += pu; p[1] += py; h[u] = su; h[1] = sy; h[ax] = t; g.box(p, h, b); };
  g.set(.3, .4); for (const s of [-1, 1]) { B(s * (hu - .04), 0, .04, hy, .07); B(0, s * (hy - .04), hu, .04, .07); }
  if (grate) { g.set(.42, .5); for (let x = -hu + .25; x < hu - .1; x += .25) B(x, 0, .016, hy, .022, .005); for (let y = -hy + .5; y < hy - .1; y += .5) B(0, y, hu, .02, .034, .005); }
  return g.data;
}
