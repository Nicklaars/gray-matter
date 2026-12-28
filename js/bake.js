// Bakes area lighting, two bounces and ambient occlusion for a voxel level into a lightmap.
// Doing this once at load is what lets every portal view be drawn with soft lighting for almost nothing.
import { AIR, WHITE, DARK, LIGHT, GOO, ORG } from './sim.js';

const ALBEDO = [0, 0.74, 0.2, 0.9, 0.08];
const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
export const LM_W = 1024;

export async function bake(world, res, progress = () => {}) {
  const [sx, sy, sz] = world.size, mat = world.mat, N = sx * sy * sz;
  const cell = (x, y, z) => x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz ? DARK : mat[x + sx * (y + sy * z)];
  const faces = [], faceAt = new Int32Array(N * 6).fill(-1);
  for (let z = 0; z < sz; z++) for (let y = 0; y < sy; y++) for (let x = 0; x < sx; x++) {
    const m = cell(x, y, z); if (m === AIR) continue;
    for (let f = 0; f < 6; f++) {
      const a = f >> 1, s = f & 1 ? -1 : 1, q = [x, y, z]; q[a] += s;
      if (q[a] < 0 || q[a] >= [sx, sy, sz][a] || cell(q[0], q[1], q[2]) !== AIR) continue;
      if (m === GOO && f !== 2) continue;
      faceAt[(x + sx * (y + sy * z)) * 6 + f] = faces.length;
      faces.push({ x, y, z, f, a, s, m });
    }
  }
  const nF = faces.length, UA = [2, 0, 0], VA = [1, 2, 1];
  // Ray against the grid. Returns face index hit, or -1; if maxT is reached first returns -2.
  let ix, iy, iz;
  const trace = (ox, oy, oz, dx, dy, dz, maxT) => {
    ix = Math.floor(ox); iy = Math.floor(oy); iz = Math.floor(oz);
    const px = dx > 0 ? 1 : -1, py = dy > 0 ? 1 : -1, pz = dz > 0 ? 1 : -1, ax = Math.abs(1 / dx), ay = Math.abs(1 / dy), az = Math.abs(1 / dz);
    let tx = (dx > 0 ? ix + 1 - ox : ox - ix) * ax, ty = (dy > 0 ? iy + 1 - oy : oy - iy) * ay, tz = (dz > 0 ? iz + 1 - oz : oz - iz) * az;
    if (dx === 0) tx = Infinity; if (dy === 0) ty = Infinity; if (dz === 0) tz = Infinity;
    for (let n = 0; n < 200; n++) {
      let f;
      if (tx < ty && tx < tz) { if (tx > maxT) return -2; ix += px; tx += ax; f = px > 0 ? 1 : 0; }
      else if (ty < tz) { if (ty > maxT) return -2; iy += py; ty += ay; f = py > 0 ? 3 : 2; }
      else { if (tz > maxT) return -2; iz += pz; tz += az; f = pz > 0 ? 5 : 4; }
      if (ix < 0 || iy < 0 || iz < 0 || ix >= sx || iy >= sy || iz >= sz) return -1;
      const i = ix + sx * (iy + sy * iz); if (mat[i] !== AIR) return faceAt[i * 6 + f];
    }
    return -1;
  };
  // Light samples: 4 points on every exposed luminous face
  const L = [];
  for (const F of faces) if (F.m === LIGHT) for (const [u, v] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) {
    const p = [F.x, F.y, F.z], n = [0, 0, 0]; p[F.a] += F.s > 0 ? 1.01 : -0.01; p[UA[F.a]] += u; p[VA[F.a]] += v; n[F.a] = F.s; L.push([...p, ...n]);
  }
  const E = new Float32Array(nF * res * res * 3), Dv = new Float32Array(nF * res * res * 3), Avg = new Float32Array(nF), out = [0, 0, 0, 0];
  const direct = (x, y, z, nx, ny, nz) => {
    let e = 0, ax = 0, ay = 0, az = 0;
    for (let i = 0; i < L.length; i++) {
      const l = L[i], dx = l[0] - x, dy = l[1] - y, dz = l[2] - z, cs = dx * nx + dy * ny + dz * nz; if (cs <= 0) continue;
      const cl = -(dx * l[3] + dy * l[4] + dz * l[5]); if (cl <= 0) continue;
      const r2 = dx * dx + dy * dy + dz * dz, c = cs * cl / (r2 * r2 + 0.15); if (c < 0.00025) continue;
      const r = Math.sqrt(r2), ux = dx / r, uy = dy / r, uz = dz / r;
      if (trace(x, y, z, ux, uy, uz, r - 0.02) !== -2) continue;
      e += c; ax += ux * c; ay += uy * c; az += uz * c;
    }
    out[0] = e; out[1] = ax; out[2] = ay; out[3] = az;
  };
  let mark = performance.now();
  const pt = [0, 0, 0], n = [0, 0, 0], tex = i => { const v = i / (res - 1); return v < 0.03 ? 0.03 : v > 0.97 ? 0.97 : v; };
  const AOr = []; for (let i = 0; i < 12; i++) { const ph = i * 2.39996, c = 0.25 + 0.7 * (i + .5) / 12, s = Math.sqrt(1 - c * c); AOr.push([Math.cos(ph) * s, Math.sin(ph) * s, c]); }
  const AO = new Float32Array(nF * res * res), Dir = new Float32Array(nF * res * res);
  for (let k = 0; k < nF; k++) {
    const F = faces[k]; n[0] = n[1] = n[2] = 0; n[F.a] = F.s; const u = UA[F.a], v = VA[F.a]; let sum = 0;
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
      pt[0] = F.x; pt[1] = F.y; pt[2] = F.z; pt[F.a] += F.s > 0 ? 1.004 : -0.004; pt[u] += tex(i); pt[v] += tex(j);
      const q = k * res * res + j * res + i; direct(pt[0], pt[1], pt[2], n[0], n[1], n[2]);
      Dir[q] = out[0]; Dv[q * 3] = out[1]; Dv[q * 3 + 1] = out[2]; Dv[q * 3 + 2] = out[3]; sum += out[0];
      let open = 0; const d = [0, 0, 0];
      for (const r of AOr) { d[u] = r[0]; d[v] = r[1]; d[F.a] = r[2] * F.s; const g = trace(pt[0], pt[1], pt[2], d[0], d[1], d[2], 1.1); if (g === -2) open += 1; }
      AO[q] = open / AOr.length;
    }
    Avg[k] = sum / (res * res);
    if (performance.now() - mark > 24) { progress(0.85 * k / nF); await breathe(); mark = performance.now(); }
  }
  // Bounces, one value per face
  const H = []; for (let i = 0; i < 48; i++) { const r = Math.sqrt((i + .5) / 48), ph = i * 2.39996; H.push([Math.cos(ph) * r, Math.sin(ph) * r, Math.sqrt(1 - r * r)]); }
  const tint = m => m === GOO ? [0.12, 0.16, 0.05] : m === LIGHT ? [1.1, 1.1, 1.1] : [0, 0, 0];
  let mean = 0, cnt = 0; for (let k = 0; k < nF; k++) if (faces[k].m !== LIGHT) { mean += Avg[k]; cnt++; } mean = mean / cnt || 1;
  const rad = new Float32Array(nF * 3); let bounce = new Float32Array(nF * 3);
  for (let b = 0; b < 3; b++) {
    for (let k = 0; k < nF; k++) { const a = ALBEDO[faces[k].m], t = tint(faces[k].m); for (let c = 0; c < 3; c++) rad[k * 3 + c] = a * (Avg[k] + bounce[k * 3 + c]) + t[c] * mean; }
    if (b === 2) break;
    const nb = new Float32Array(nF * 3), d = [0, 0, 0];
    for (let k = 0; k < nF; k++) {
      const F = faces[k], u = UA[F.a], v = VA[F.a]; pt[0] = F.x; pt[1] = F.y; pt[2] = F.z; pt[F.a] += F.s > 0 ? 1.004 : -0.004; pt[u] += .5; pt[v] += .5;
      let r = 0, g = 0, bl = 0;
      for (const h of H) { d[u] = h[0]; d[v] = h[1]; d[F.a] = h[2] * F.s; const q = trace(pt[0], pt[1], pt[2], d[0], d[1], d[2], 200); if (q >= 0) { r += rad[q * 3]; g += rad[q * 3 + 1]; bl += rad[q * 3 + 2]; } }
      nb[k * 3] = r / H.length; nb[k * 3 + 1] = g / H.length; nb[k * 3 + 2] = bl / H.length;
      if (performance.now() - mark > 24) { progress(0.85 + 0.07 * (b + k / nF)); await breathe(); mark = performance.now(); }
    }
    bounce = nb;
  }
  // Normalise exposure so every chamber reads at the same brightness
  let tot = 0; for (let k = 0; k < nF; k++) if (faces[k].m !== LIGHT) tot += Avg[k] + bounce[k * 3 + 1];
  const expo = 0.62 / (tot / cnt || 1), per = Math.floor(LM_W / res), h = Math.ceil(nF / per) * res;
  const lm = new Float32Array(LM_W * h * 4), dm = new Uint8Array(LM_W * h * 4), corner = [0, 0, 0, 0].map(() => [0, 0, 0]);
  const near = (F, du, dv) => {
    const q = [F.x, F.y, F.z]; q[UA[F.a]] += du; q[VA[F.a]] += dv;
    if (q[0] < 0 || q[1] < 0 || q[2] < 0 || q[0] >= sx || q[1] >= sy || q[2] >= sz) return -1;
    return faceAt[(q[0] + sx * (q[1] + sy * q[2])) * 6 + F.f];
  };
  for (let k = 0; k < nF; k++) {
    const F = faces[k], tx = (k % per) * res, ty = Math.floor(k / per) * res;
    for (let c = 0; c < 4; c++) {
      const du = c & 1 ? 1 : -1, dv = c & 2 ? 1 : -1; let w = 0; corner[c][0] = corner[c][1] = corner[c][2] = 0;
      for (const [a, b] of [[0, 0], [du, 0], [0, dv], [du, dv]]) { const q = near(F, a, b); if (q >= 0) { w++; for (let i = 0; i < 3; i++) corner[c][i] += bounce[q * 3 + i]; } }
      for (let i = 0; i < 3; i++) corner[c][i] /= w;
    }
    for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
      const q = k * res * res + j * res + i, o = ((ty + j) * LM_W + tx + i) * 4, u = i / (res - 1), v = j / (res - 1), ao = 0.25 + 0.75 * AO[q]; let lum = 0;
      const warm = [1.0, 0.985, 0.95];
      for (let c = 0; c < 3; c++) {
        const bn = (corner[0][c] * (1 - u) + corner[1][c] * u) * (1 - v) + (corner[2][c] * (1 - u) + corner[3][c] * u) * v;
        lm[o + c] = (Dir[q] * warm[c] * (0.8 + 0.2 * ao) + bn * ao) * expo; lum += lm[o + c] / 3;
      }
      lm[o + 3] = 1;
      const dx = Dv[q * 3], dy = Dv[q * 3 + 1], dz = Dv[q * 3 + 2], l = Math.hypot(dx, dy, dz) || 1, st = Math.min(1, l * expo / (lum + 1e-4));
      dm[o] = 127.5 + 127.5 * dx / l; dm[o + 1] = 127.5 + 127.5 * dy / l; dm[o + 2] = 127.5 + 127.5 * dz / l; dm[o + 3] = 255 * st;
    }
  }
  // Static mesh: pos3 lm2 packed(axis-face, layer)
  const vb = new Float32Array(nF * 4 * 7), ib = new Uint32Array(nF * 6);
  for (let k = 0; k < nF; k++) {
    const F = faces[k], u = UA[F.a], v = VA[F.a], tx = (k % per) * res, ty = Math.floor(k / per) * res;
    const layer = F.m === LIGHT ? 4 : F.m === GOO ? 5 : (F.m === WHITE ? 0 : 2) + (F.a === 1 && F.s > 0 ? 1 : 0);
    for (let c = 0; c < 4; c++) {
      const cu = c & 1, cv = c >> 1, p = [F.x, F.y, F.z]; p[F.a] += F.s > 0 ? 1 : 0; p[u] += cu; p[v] += cv;      vb.set([p[0] - ORG, p[1], p[2], (tx + .5 + cu * (res - 1)) / LM_W, (ty + .5 + cv * (res - 1)) / h, F.f, layer], (k * 4 + c) * 7);
    }
    const o = k * 4, e1 = [0, 0, 0], flip = (F.a === 0) === (F.s > 0), w = (F.a === 1) ? F.s > 0 : flip;
    ib.set(w ? [o, o + 2, o + 1, o + 1, o + 2, o + 3] : [o, o + 1, o + 2, o + 1, o + 3, o + 2], k * 6);
  }
  // Lookup volumes for ray-traced reflections
  const tiles = new Uint16Array(N * 6);
  for (let z = 0; z < sz; z++) for (let y = 0; y < sy; y++) for (let x = 0; x < sx; x++) for (let f = 0; f < 6; f++)
    tiles[x * 6 + f + sx * 6 * (y + sy * z)] = faceAt[(x + sx * (y + sy * z)) * 6 + f] + 1;
  // Ambient cube for moving objects
  const probe = p => {
    const P = [p[0] + ORG, p[1], p[2]], r = new Float32Array(18), d = [0, 0, 0];
    if (cell(...P.map(Math.floor)) !== AIR) P[1] += 0.6;
    for (let f = 0; f < 6; f++) {
      const a = f >> 1, s = f & 1 ? -1 : 1, nn = [0, 0, 0]; nn[a] = s; direct(P[0], P[1], P[2], nn[0], nn[1], nn[2]);
      let c = [out[0], out[0] * .985, out[0] * .95];
      for (let i = 0; i < 48; i += 3) { const h = H[i]; d[UA[a]] = h[0]; d[VA[a]] = h[1]; d[a] = h[2] * s; const q = trace(P[0], P[1], P[2], d[0] || 1e-9, d[1] || 1e-9, d[2] || 1e-9, 200); if (q >= 0) for (let j = 0; j < 3; j++) c[j] += rad[q * 3 + j] / 16 * (faces[q].m === LIGHT ? 0.3 : 1); }
      for (let j = 0; j < 3; j++) r[f * 3 + j] = c[j] * expo;
    }
    return r;
  };
  progress(1);
  return { lm, dm, h, res, per, vb, ib, tiles, size: [sx, sy, sz], probe, faces: nF };
}
