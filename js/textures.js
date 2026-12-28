// Procedural panel textures. Each layer packs R = tone, G = roughness, BA = normal.xy and covers 2 x 2 metres.
export function makeTextures(S) {
  const layers = [], TAU = Math.PI * 2;
  // tileable value noise
  const grid = (n, seed) => { const g = new Float32Array(n * n); let s = seed * 7919 + 13; for (let i = 0; i < g.length; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; g[i] = s / 0x7fffffff; } return g; };
  const G = {}; const noise = (u, v, n, seed) => {
    const g = G[n + '_' + seed] || (G[n + '_' + seed] = grid(n, seed)), x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = (i, j) => g[(((yi + j) % n + n) % n) * n + ((xi + i) % n + n) % n];
    return (a(0, 0) * (1 - fx) + a(1, 0) * fx) * (1 - fy) + (a(0, 1) * (1 - fx) + a(1, 1) * fx) * fy;
  };
  const fbm = (u, v, n, seed, o = 4) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise(u, v, n << i, seed + i); a *= .5; } return s / (1 - Math.pow(.5, o)); };
  const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const edge = (x, w) => { const f = x - Math.floor(x); return Math.min(f, 1 - f) / w; };          // 0 at a seam, 1 at w away
  const seam = (x, y, w) => smooth(.35, 1, Math.min(edge(x, w), edge(y, w)));
  const bolt = (u, v, x, y, r) => { const d = Math.hypot(u - x, v - y) / r; return d < 1 ? Math.sqrt(1 - d * d) : 0; };

  const defs = [
    (u, v) => {                                             // white wall panel: one big plate, fine speckle
      const s = seam(u, v, .012), n = fbm(u, v, 8, 1), f = noise(u, v, 128, 9), drip = fbm(u, v * .25, 16, 4), sc = smooth(.62, .8, fbm(u, v, 6, 21));
      return [(.9 - .1 * n - .05 * drip - .06 * sc) * (.45 + .55 * s) + .03 * (f - .5), .5 + .25 * n + .1 * sc, s * 1.1 + .05 * f + .1 * n];
    },
    (u, v) => {                                             // white floor: 1 m tiles, polished
      const s = seam(u * 2, v * 2, .014), n = fbm(u, v, 8, 31), f = noise(u, v, 128, 5), sc = smooth(.55, .8, fbm(u, v, 12, 77));
      return [(.88 - .12 * n - .1 * sc) * (.4 + .6 * s) + .03 * (f - .5), .22 + .3 * n + .25 * sc, s + .03 * f];
    },
    (u, v) => {                                             // dark wall: horizontal plates with bolts and a recessed strip
      const s = Math.min(seam(u, v * 2, .012), smooth(.5, 1, edge(v * 2, .02))), n = fbm(u, v, 8, 51), f = noise(u, v * .2, 128, 8);
      let b = 0; for (const x of [.06, .94]) for (const y of [.06, .44, .56, .94]) b = Math.max(b, bolt(u, v, x, y, .016));
      const strip = v > .5 && Math.abs(v - .75) < .1 && u > .16 && u < .84 ? smooth(0, .012, Math.min(.1 - Math.abs(v - .75), u - .16, .84 - u)) : 0;
      const rib = strip * (.5 + .5 * Math.sin(u * TAU * 34)), wear = smooth(.5, .85, fbm(u, v, 10, 63));
      return [(.5 + .2 * n + .12 * wear) * (.35 + .65 * s) * (1 - .35 * strip) + .12 * b + .06 * (f - .5), .42 + .3 * n - .1 * b, s * 1.1 - .7 * strip + .35 * rib + .7 * b + .04 * f];
    },
    (u, v) => {                                             // dark floor: tread plate
      const s = seam(u, v, .012), n = fbm(u, v, 8, 91), k = 16, cx = Math.floor(u * k), cy = Math.floor(v * k), fx = u * k - cx - .5, fy = v * k - cy - .5, q = (cx + cy) & 1;
      const a = (fx + fy) * .7071, b = (fx - fy) * .7071, d = q ? Math.hypot(a / .42, b / .12) : Math.hypot(a / .12, b / .42), st = d < 1 ? Math.sqrt(1 - d * d) : 0;
      return [(.42 + .22 * n + .14 * st) * (.35 + .65 * s), .36 + .4 * n - .12 * st, s + .45 * st];
    },
    (u, v) => { const s = seam(u * 2, v * 2, .05); return [.55 + .45 * s, .4, s]; },
    (u, v) => [.5, .1, 0],
    (u, v) => {                                             // dark wall variant: plain plates, one tall and one short
      const s = Math.min(seam(u, v, .012), smooth(.5, 1, Math.abs(v - .72) / .009)), n = fbm(u, v, 8, 151), f = noise(u, v * .2, 128, 18), wear = smooth(.5, .85, fbm(u, v, 9, 163));
      let b = 0; for (const x of [.06, .94]) for (const y of [.06, .66, .78, .94]) b = Math.max(b, bolt(u, v, x, y, .016));
      return [(.5 + .2 * n + .12 * wear) * (.35 + .65 * s) + .12 * b + .06 * (f - .5), .42 + .3 * n - .1 * b, s * 1.1 + .7 * b + .04 * f];
    },
  ];
  const data = new Uint8Array(S * S * 4 * defs.length), amp = [1.4, 1.6, 1.5, 2.2, .5, 0, 1.5];
  defs.forEach((fn, L) => {
    const H = new Float32Array(S * S), o0 = L * S * S * 4;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const r = fn((x + .5) / S, (y + .5) / S), o = o0 + (y * S + x) * 4; data[o] = Math.max(0, Math.min(255, r[0] * 255)); data[o + 1] = Math.max(0, Math.min(255, r[1] * 255)); H[y * S + x] = r[2]; }
    const k = amp[L] * S / 512;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (H[y * S + (x + 1) % S] - H[y * S + (x + S - 1) % S]) * k, dy = (H[((y + 1) % S) * S + x] - H[((y + S - 1) % S) * S + x]) * k, l = Math.hypot(dx, dy, 1), o = o0 + (y * S + x) * 4;
      data[o + 2] = 127.5 - 127.5 * dx / l; data[o + 3] = 127.5 - 127.5 * dy / l;
    }
  });
  return { data, layers: defs.length };
}

// Wall sign with the chamber number, drawn on a 2D canvas
export function makeSign(num, total, name) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 768; const g = c.getContext('2d');
  g.fillStyle = '#e9ebeb'; g.fillRect(0, 0, 512, 768); g.fillStyle = '#1a1d20';
  g.font = '700 300px "Segoe UI", Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText(String(num).padStart(2, '0'), 34, 300);
  g.font = '600 40px "Segoe UI", Arial, sans-serif'; g.fillText(`${num} / ${total}`, 44, 370);
  g.fillRect(44, 396, 424, 5);
  for (let i = 0; i < total; i++) { g.globalAlpha = i < num ? 1 : .18; g.fillRect(44 + i * 17, 414, 12, 40); } g.globalAlpha = 1;
  let s = 54; do { g.font = `600 ${s}px "Segoe UI", Arial, sans-serif`; s -= 2; } while (g.measureText(name).width > 424);
  g.fillText(name, 44, 540); g.fillRect(44, 570, 424, 3); g.font = '400 27px "Segoe UI", Arial, sans-serif'; g.globalAlpha = .7;
  g.fillText('Gray Matter Testing Initiative', 44, 616); g.fillText('Mind the gap. Mind the goo.', 44, 654);
  return c;
}
