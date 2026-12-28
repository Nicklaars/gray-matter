// Plays every level with a scripted bot that uses the same inputs a person has:
// look, walk, jump, use, fire. A level passes only if the bot reaches the exit.
//   node tests/solve.mjs            all levels
//   node tests/solve.mjs 12 -v      one level, with a trace
import { World, DT, PHU } from '../js/sim.js';
import { LEVELS } from '../js/levels.js';
import { sub, len, norm } from '../js/vec.js';

const args = process.argv.slice(2), verbose = args.includes('-v'), only = args.filter(a => /^\d+$/.test(a)).map(Number);

class Bot {
  constructor(level) { this.w = new World(level); this.log = []; }
  get p() { return this.w.player; }
  tick(i = {}) {
    const ev0 = this.w.events.length;
    this.w.step({ x: 0, z: 0, jump: false, use: false, a: false, b: false, ...i });
    if (verbose) for (const e of this.w.events.slice(ev0)) if (!['tick'].includes(e.type)) console.log('   ', this.w.time.toFixed(2), e.type, e.why || e.block || (e.ok ?? ''), 'at', this.p.pos.map(v => v.toFixed(1)).join(','));
    if (this.w.events.some(e => e.type === 'die')) throw new Error('died: ' + this.w.events.find(e => e.type === 'die').why + ' at ' + this.p.pos.map(v => v.toFixed(1)));
    if (this.w.time > 240) throw new Error('timeout');
  }
  aim(t) { const d = norm(sub(t, this.w.eyePos())); this.p.yaw = Math.atan2(-d[0], -d[2]); this.p.pitch = Math.asin(d[1]); }
  shoot(i, t) {
    this.aim(t); this.tick(i ? { b: true } : { a: true });
    const e = this.w.events.filter(e => e.type === 'shot').pop();
    if (!e.ok) throw new Error(`shot ${'AB'[i]} at ${t} failed (${e.block || 'surface'}) hit ${e.to.map(v => v.toFixed(1))}`);
    if (verbose) console.log('    portal', 'AB'[i], this.w.portals[i].c.map(v => v.toFixed(2)).join(','));
    this.wait(0.1);
  }
  A(...t) { this.shoot(0, t); } B(...t) { this.shoot(1, t); }
  wait(s) { for (let t = 0; t < s; t += DT) this.tick(); }
  until(f, s = 10, i = {}) { for (let t = 0; t < s; t += DT) { if (f(this.w)) return; this.tick(i); } throw new Error('until: ' + f + ' at ' + this.p.pos.map(v => v.toFixed(1))); }
  // walk to x,z ; opt: tol, jumpAt(pos) -> bool
  go(x, z, o = {}) {
    const tol = o.tol || 0.15;
    for (let t = 0; t < (o.time || 8); t += DT) {
      const dx = x - this.p.pos[0], dz = z - this.p.pos[2], d = Math.hypot(dx, dz);
      if (d < tol || this.w.done) { if (!o.run) this.wait(0.12); return; }
      this.p.yaw = Math.atan2(-dx, -dz); this.p.pitch = 0;
      this.tick({ z: Math.min(1, o.run ? 1 : d * 1.2 + 0.1), jump: o.jump ? o.jump(this.p.pos) : false });
    }
    throw new Error(`go ${x},${z} stuck at ${this.p.pos.map(v => v.toFixed(2))}`);
  }
  // walk into portal i until teleported
  enter(i, o = {}) {
    const P = this.w.portals[i], n = this.p.teleports;
    if (P.a !== 1) this.go(P.c[0] + P.n[0] * 1.2, P.c[2] + P.n[2] * 1.2, o);
    for (let t = 0; t < 6; t += DT) {
      if (this.p.teleports > n) { this.wait(0.05); return; }
      const dx = P.c[0] - this.p.pos[0], dz = P.c[2] - this.p.pos[2]; this.p.yaw = Math.atan2(-dx, -dz); this.p.pitch = 0;
      this.tick({ z: 1 });
    }
    throw new Error('enter stuck at ' + this.p.pos.map(v => v.toFixed(2)));
  }
  fwd(s) { for (let t = 0; t < s; t += DT) this.tick({ z: 1 }); }
  grab(i = 0) { const c = this.w.cubes[i]; this.go(...this.near(c, 1.5)); this.aim(c.pos); this.tick({ use: true }); if (this.p.held !== c) throw new Error('grab failed'); this.wait(0.3); }
  near(c, r) { const dx = this.p.pos[0] - c.pos[0], dz = this.p.pos[2] - c.pos[2], d = Math.hypot(dx, dz) || 1; return d < 2 ? [this.p.pos[0], this.p.pos[2]] : [c.pos[0] + dx / d * r, c.pos[2] + dz / d * r]; }
  // drop the held cube on x,z, standing on side `from` (unit dir away from target)
  put(x, z, from) {
    const y = this.p.pos[1] - 0.88; this.go(x + from[0] * 1.5, z + from[1] * 1.5, { tol: 0.05 });
    this.aim([x, y + 0.9, z]); this.wait(0.5); this.tick({ use: true }); this.wait(0.8);
  }
  finish(x, z) { this.go(x, z, { run: true, tol: 0.1, time: 12 }); if (!this.w.done) throw new Error('reached target but level not done'); }
}

const S = {
  1: b => { b.go(6, 7); b.A(5.5, 5, 23); b.B(10, 5, 8); b.enter(1); b.go(8.5, 20); b.finish(14, 20); },
  2: b => { b.go(7, 6); b.A(6, 11, 19); b.B(2, 3, 8); b.enter(1); b.go(7, 16); b.finish(14, 16); },
  3: b => { b.go(4, 7); b.A(14, 8, 16); b.B(2, 3, 9); b.enter(1); b.grab(); b.go(9.3, 15); b.wait(.6); b.put(6, 13, [0, -1]); b.go(4, 12); b.go(4.5, 16); b.finish(5, 23); },
  4: b => { b.go(6, 8); b.A(16, 3, 11); b.B(2, 3, 11.5); b.enter(1); b.grab(0); b.enter(0); b.put(5, 16, [0, -1]); b.grab(1); b.put(9, 16, [0, -1]); b.go(11, 16); b.go(13, 17.5); b.finish(13, 23); },
  5: b => { b.go(7, 9.5); b.A(7, 17.5, 5); b.B(7, 3, 14); b.go(7, 11, { run: true }); b.until(w => w.player.teleports === 1); b.until(w => w.player.ground); if (b.p.pos[1] < 8) throw new Error('short ' + b.p.pos); b.go(9, 26); b.finish(16, 26); },
  6: b => { b.go(3, 9); b.go(3, 17); b.go(8, 19); b.B(10, 3, 19); b.go(7.5, 16); b.A(8, 3, 5); b.enter(1); b.grab(); b.enter(0); b.go(4, 18); b.put(6, 20, [-1, 0]); b.go(4, 22); b.finish(4, 28); },
  7: b => { b.go(6, 7); b.A(4.5, 5, 27); b.B(2, 5, 7.5); b.go(5, 7.4); b.aim([4, 5, 8.5]); b.tick({ use: true }); b.enter(1); b.go(8, 24, { run: true }); b.finish(14, 24); },
  8: b => { b.go(7.8, 6.3); b.A(6, 11, 24); b.B(2, 12.5, 15); b.go(7.5, 7.5); b.go(6, 7.5, { run: true, tol: .6 }); b.until(w => w.player.teleports === 1); b.until(w => w.player.ground); if (b.p.pos[1] < 8) throw new Error('short ' + b.p.pos); b.go(12, 15); b.finish(18, 15); },
  9: b => { b.go(8, 9); b.A(14, 3, 17); b.B(2, 3, 13); b.wait(.3); if (!b.w.sig.r1) throw new Error('receiver dark'); b.go(4, 8); b.finish(-2.5, 8); },
  10: b => { b.go(9, 7); b.A(2, 6.5, 16.5); b.B(14, 3, 8); b.enter(1); b.grab(); b.go(4, 12.8); b.wait(.6); b.go(10, 9); b.go(13.2, 9.2); b.put(12, 12, [1.0, 0].map((v, i) => v)); if (!b.w.sig.r1) { throw new Error('receiver dark yaw ' + b.w.cubes[0].yaw + ' ' + b.w.cubes[0].pos); } b.go(13, 9.5); b.go(8, 9.5); b.go(8, 11, {}); b.go(8, 14, { run: true, jump: p => p[2] > 10.8 && p[2] < 11.2 }); b.go(8, 17); b.finish(8, 23); },
  11: b => { b.go(6, 6.5); b.A(12, 5, 8); b.B(9, 5, 5); b.go(9, 9.4); b.go(9, 24); b.go(7, 26); b.finish(7, 32); },
  12: b => { b.go(6, 9.6); b.B(6, 2, 20.4); b.A(6, 2, 13.6); b.go(6, 10.6, { run: true, jump: () => true }); b.until(w => w.player.teleports === 1); for (let i = 0; i < 400 && !b.p.ground; i++) { b.p.yaw = Math.PI; b.tick({ z: 1 }); } if (b.p.pos[1] < 9) throw new Error('short ' + b.p.pos); b.go(6, 26); b.finish(6, 33); },
  13: b => { b.go(6, 11); b.A(14, 3, 8); b.go(9, 17, {}); b.go(11.5, 17); b.B(14, 3, 14); b.until(w => w.movers[0].t === 1); b.go(13.2, 17); b.finish(18, 17); },
  14: b => { b.go(9, 9.5); b.A(13, 9, 15); b.B(6, 2, 10); b.grab(); b.go(8.2, 13); b.go(8.2, 10); b.aim([6, 3, 10]); b.wait(.6); b.tick({ use: true }); b.until(w => w.sig.b1, 4); b.go(8.5, 14); b.go(5, 16); b.finish(5, 23); },
  15: b => { b.go(6, 7); b.A(16, 3, 10); b.B(16, 7, 15); b.grab(); b.put(9, 10, [-1, 0]); if (!b.w.sig.r1 || !b.w.sig.b1) throw new Error('signals ' + JSON.stringify(b.w.sig) + b.w.cubes[0].pos); b.go(4, 12); b.finish(-2.5, 12); },
  16: b => { b.go(4, 7); b.A(14, 11, 8); b.B(2, 3, 10); b.enter(1); b.go(12, 9); b.A(12, 9, 5); b.go(12, 11.4); b.go(12, 21); b.go(5, 22); b.finish(5, 29); },
  17: b => { b.go(9, 7); b.A(6, 9, 24); b.B(13, 13, 15); b.grab(); b.go(8.0, 7.5, { tol: .08 }); b.aim([6, 5, 7.5]); b.wait(.3); b.go(7.6, 7.5, { tol: .08 }); b.aim([6, 5, 7.5]); b.wait(.4); b.tick({ use: true }); b.until(w => w.sig.b1, 6); b.go(16, 7); b.finish(22, 7); },
  18: b => {
    b.go(6, 8); b.A(9, 4, 8); b.B(9, 13, 8); b.enter(0);
    b.until(w => Math.hypot(...w.player.vel) > 29.5, 10);
    b.shoot(1, [4, 10.5, 5]); const n = b.p.teleports; b.until(w => w.player.teleports > n && w.portals[1].a === 2, 4); b.until(w => w.player.ground, 5); if (b.p.pos[2] < 24) throw new Error('short '+b.p.pos+' v '+b.p.vel); b.go(7, 28); b.finish(7, 35);
  },
  19: b => { b.go(7, 12); b.A(18, 7.5, 19); b.B(2, 3, 18); b.go(6, 12); b.go(6, 17); b.enter(1); b.grab(); b.go(15, 16.2, {}); b.wait(.6); b.go(11, 14.5); b.go(9.6, 14); b.aim([8, 2.9, 14]); b.put(8, 14, [1, 0]); if (!b.w.sig.r1) throw new Error('r1 dark ' + b.w.cubes[0].pos); b.go(10, 12); b.A(2, 3, 8); b.B(15, 7, 5); b.wait(.3); if (!b.w.sig.r2) throw new Error('r2 dark'); b.go(11, 16); b.finish(11, 25); },
  20: b => { b.go(5, 6.5); b.A(26, 5, 7); b.B(8, 5, 5); b.go(8, 8.5); b.go(8, 21); b.B(2, 5, 21); b.wait(.2); b.go(10.5, 21); b.go(24, 21); b.finish(30, 21); },
  21: b => { b.go(5, 7); b.A(12, 9, 26); b.go(9, 8.6, {}); b.B(9, 4, 20); b.go(9, 7.5, { run: true, tol: .7 }); b.until(w => !w.player.ground, 1); b.until(w => w.player.ground, 5); if (b.p.pos[1] < 4 || b.p.pos[2] < 17) throw new Error('missed ' + b.p.pos); b.go(10.5, 18.6); b.go(11, 19); b.finish(16, 19); },
  22: b => { b.go(6, 9.6); b.B(6, 2, 21.4); b.A(6, 2, 13.6); b.grab(); b.go(6, 8); b.go(6, 10.6, { run: true, jump: () => true }); b.until(w => w.player.teleports === 1); for (let i = 0; i < 500 && !b.p.ground; i++) { b.p.yaw = Math.PI; b.tick({ z: 1 }); } if (b.p.pos[1] < 9) throw new Error('short ' + b.p.pos); if (!b.p.held) throw new Error('lost cube'); b.put(4, 29, [0, -1]); b.go(6, 28); b.go(8, 31); b.finish(8, 37); },
  23: b => { b.go(4, 7); b.A(16, 9.5, 7.5); b.B(7, 5, 5); b.enter(1); b.grab(); b.go(11, 8); b.wait(.6); b.put(10, 12, [0, 1].map(v => -v)); /* facing +z, wrong way on purpose */ b.grab(); b.go(8, 13.2); b.go(10, 13.4); b.p.yaw = 0; b.put(10, 12, [0, 1]); if (!b.w.sig.r1) throw new Error('r1 dark ' + b.w.cubes[0].pos + ' ' + b.w.cubes[0].yaw); b.go(8.5, 13); b.go(8.5, 11); b.A(16, 5, 10); b.wait(.2); b.go(7, 12.5); b.go(7, 27); b.finish(7, 34); },
  24: b => {
    b.go(8, 7); b.A(15, 9, 15); b.B(5, 2, 10); b.go(8, 10); b.go(8, 15); b.grab(0); b.go(8, 13); b.go(6.5, 10); b.aim([5, 3, 10]); b.wait(.6); b.tick({ use: true }); b.until(w => w.sig.b1, 4);
    b.go(9, 14); b.go(9, 22.5); b.go(5, 24, { run: true, tol: .7 }); b.until(w => !w.player.ground, 1); b.until(w => w.player.ground, 5); if (b.p.pos[1] < 7) throw new Error('missed ledge');
    b.grab(1); b.go(8.6, 34); b.wait(.8); b.go(10, 28); b.go(10.5, 23.5); b.go(13.5, 24); b.put(12, 26, [1, 0]); b.go(13.4, 24.5); b.A(2, 3, 26); b.go(15.8, 26); b.B(4, 3, 21); b.wait(.2); if (!b.w.sig.r1) throw new Error('r1 dark');
    b.until(w => w.movers[0].t === 1); b.go(17, 26); b.finish(22, 26);
  },
  25: b => {
    b.go(6, 9.6); b.B(6, 2, 20.4); b.A(6, 2, 13.6); b.go(6, 10.6, { run: true, jump: () => true }); b.until(w => w.player.teleports === 1); for (let i = 0; i < 400 && !b.p.ground; i++) { b.p.yaw = Math.PI; b.tick({ z: 1 }); } if (b.p.pos[1] < 9) throw new Error('short');
    b.go(6, 27); b.go(6, 33); b.A(16, 10, 36); b.B(16, 14, 41); b.grab(0); b.put(9, 36, [-1, 0]); if (!b.w.sig.r1 || !b.w.sig.b1) throw new Error('signals ' + JSON.stringify(b.w.sig)); b.go(4, 43); b.go(4, 48.0);
    b.go(6, 48.2); b.A(26, 10, 49); b.go(8, 50.5); b.B(11, 10, 47); b.go(11, 50.4); b.go(11, 62.5); b.go(10, 63.2); b.aim([9, 10, 62]); b.tick({ use: true }); b.B(2, 10, 64); b.go(13, 64, { run: true }); b.go(24, 63.4, { run: true }); b.finish(30, 63);
  },
};

let fail = 0;
for (let i = 1; i <= LEVELS.length; i++) {
  if (only.length && !only.includes(i)) continue;
  const name = `${String(i).padStart(2)} ${LEVELS[i - 1].name}`;
  if (verbose) console.log(name);
  try {
    const b = new Bot(LEVELS[i - 1]); b.wait(0.3); S[i](b);
    if (!b.w.done) throw new Error('not finished');
    console.log(`PASS  ${name.padEnd(24)} ${b.w.time.toFixed(1)}s  ${b.w.shots} shots`);
  } catch (e) { fail++; console.log(`FAIL  ${name.padEnd(24)} ${e.message}`); if (verbose && !/died|stuck|failed|dark/.test(e.message)) console.log(e.stack); }
}
console.log(fail ? `${fail} failing` : 'all levels solvable'); process.exit(fail ? 1 : 0);
