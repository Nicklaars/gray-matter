// WebGL2 renderer. Portals are drawn recursively with the stencil buffer into a single
// multisampled HDR target, so a deep portal tunnel costs little more than one full-screen view.
import * as S from './shaders.js';
import { ORG } from './sim.js';
import { add, sub, mul, mad, dot, cross, norm, mat4Mul, mat4Basis, mat4Point, mat4Dir, perspective, quatRot } from './vec.js';
import { buildModels, moverGeo, paneGeo } from './models.js';
import { makeTextures, makeSign } from './textures.js';

const NEAR = 0.03, FAR = 140;
const ID = mat4Basis([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]);

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available');
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const di = gl.getExtension('WEBGL_debug_renderer_info'); this.gpu = di ? gl.getParameter(di.UNMASKED_RENDERER_WEBGL) : '';
    const fmt = this.hdr ? gl.RGBA16F : gl.RGBA8, ss = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES);
    this.maxSamples = ss && ss.length ? ss[0] : 0;
    this.p = {
      stat: this.prog(S.staticVS, S.staticFS), prop: this.prog(S.propVS, S.propFS), mask: this.prog(S.maskVS, S.maskFS), fx: this.prog(S.fxVS, S.fxFS), sign: this.prog(S.signVS, S.signFS),
      pt: this.prog(S.ptVS, S.ptFS), down: this.prog(S.fullVS, S.downFS), up: this.prog(S.fullVS, S.upFS), comp: this.prog(S.fullVS, S.compFS)
    };
    this.empty = gl.createVertexArray();
    this.models = {}; const M = buildModels(); for (const k in M) this.models[k] = this.mesh(M[k]);
    // portal recess: an elliptical tube with a back plate, plus a full-screen triangle at the end
    const v = [], n = 48, dp = -0.28;
    for (let i = 0; i < n; i++) { const a = i / n * 6.283186, b = (i + 1) / n * 6.283186, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)]; v.push(...A, 0.001, ...B, 0.001, ...B, dp, ...A, 0.001, ...B, dp, ...A, dp, 0, 0, dp, ...A, dp, ...B, dp); }
    this.maskN = v.length / 3; v.push(-1, -1, 0, 3, -1, 0, -1, 3, 0); this.maskVAO = this.vao(new Float32Array(v), 12, [[0, 3, 0]]);
    this.ptBuf = gl.createBuffer(); this.ptVAO = gl.createVertexArray(); gl.bindVertexArray(this.ptVAO); gl.bindBuffer(gl.ARRAY_BUFFER, this.ptBuf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16); gl.bindVertexArray(null);
    this.q = { scale: 1, msaa: 4, depth: 4, steps: 36, bloom: 1, shadow: 1, tex: 512, lm: 5, fov: 90 }; this.dyn = 1; this.lv = null; this.w = this.h = 0;
  }
  prog(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[nm] = gl.getUniformLocation(p, nm); }
    return { p, u };
  }
  vao(data, stride, attrs, idx) {
    const gl = this.gl, a = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (const [i, n, o] of attrs) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, o); }
    if (idx) { a.ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, a.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); }
    a.vb = b; gl.bindVertexArray(null); return a;
  }
  mesh(d) { return { vao: this.vao(d, 44, [[0, 3, 0], [1, 3, 12], [2, 3, 24], [3, 2, 36]]), n: d.length / 11 }; }
  freeVAO(a) { const gl = this.gl; gl.deleteBuffer(a.vb); if (a.ib) gl.deleteBuffer(a.ib); gl.deleteVertexArray(a); }

  setQuality(q) {
    const t = this.q.tex; Object.assign(this.q, q); this.w = 0;
    if (!this.tex || t !== this.q.tex) {
      const gl = this.gl, S = this.q.tex, T = makeTextures(S); if (this.tex) gl.deleteTexture(this.tex);
      this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, S, S, T.layers, 0, gl.RGBA, gl.UNSIGNED_BYTE, T.data); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (this.aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, gl.getParameter(this.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    }
  }
  tex2(w, h, ifmt, fmt, type, data, filt) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filt], [gl.TEXTURE_MAG_FILTER, filt], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t;
  }
  tex3(w, h, d, ifmt, type, data) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, ifmt, w, h, d, 0, gl.RED_INTEGER, type, data); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, v); return t;
  }
  loadLevel(world, bk, num, total) {
    const gl = this.gl, o = this.lv;
    if (o) { this.freeVAO(o.vao); for (const t of [o.lm, o.dm, o.occ, o.tiles, o.signTex]) gl.deleteTexture(t); for (const m of [...o.movers, ...o.panes]) this.freeVAO(m.vao); }
    const lv = this.lv = { bk, n: bk.ib.length };
    lv.vao = this.vao(bk.vb, 28, [[0, 3, 0], [1, 2, 12], [2, 2, 20]], bk.ib);
    lv.lm = this.tex2(1024, bk.h, gl.RGBA16F, gl.RGBA, gl.FLOAT, bk.lm, gl.LINEAR); lv.dm = this.tex2(1024, bk.h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bk.dm, gl.LINEAR);
    lv.occ = this.tex3(...bk.size, gl.R8UI, gl.UNSIGNED_BYTE, world.mat); lv.tiles = this.tex3(bk.size[0] * 6, bk.size[1], bk.size[2], gl.R16UI, gl.UNSIGNED_SHORT, bk.tiles);
    lv.movers = world.movers.map(m => this.mesh(moverGeo(mul(m.ext, .5)))); lv.panes = world.panes.map(p => this.mesh(paneGeo(p.min, p.max, p.type === 'grate')));
    const c = makeSign(num, total, world.level.name); lv.signTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, lv.signTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  resize() {
    const gl = this.gl, dpr = window.devicePixelRatio || 1, cw = Math.max(16, Math.round(this.canvas.clientWidth * dpr)), ch = Math.max(16, Math.round(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
    const s = this.q.scale * this.dyn, w = Math.max(16, Math.min(8192, Math.round(cw * s))), h = Math.max(16, Math.min(8192, Math.round(ch * s))); if (w === this.w && h === this.h) return;
    this.w = w; this.h = h; const F = this.hdr ? gl.RGBA16F : gl.RGBA8, T = this.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    if (this.rt) { gl.deleteFramebuffer(this.rt.fb); gl.deleteFramebuffer(this.rt.rfb); gl.deleteRenderbuffer(this.rt.c); gl.deleteRenderbuffer(this.rt.d); gl.deleteTexture(this.rt.t); for (const b of this.rt.bl) { gl.deleteFramebuffer(b.fb); gl.deleteTexture(b.t); } }
    const smp = Math.min(this.q.msaa, this.maxSamples), rb = f => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, smp, f, w, h); return r; };
    const rt = this.rt = { c: rb(F), d: rb(gl.DEPTH24_STENCIL8), bl: [] }, fbT = t => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
    rt.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rt.c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, rt.d);
    rt.t = this.tex2(w, h, F, gl.RGBA, T, null, gl.LINEAR); rt.rfb = fbT(rt.t);
    let bw = w >> 1, bh = h >> 1; for (let i = 0; i < 6 && bw > 8 && bh > 8; i++) { const t = this.tex2(bw, bh, F, gl.RGBA, T, null, gl.LINEAR); rt.bl.push({ t, fb: fbT(t), w: bw, h: bh }); bw >>= 1; bh >>= 1; }
  }

  // ---------------------------------------------------------------- views
  makeView(cam, clip, sc, level, via) {
    const r = [cam[0], cam[1], cam[2]], u = [cam[4], cam[5], cam[6]], b = [cam[8], cam[9], cam[10]], e = [cam[12], cam[13], cam[14]];
    const V = new Float32Array([r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0, -dot(r, e), -dot(u, e), -dot(b, e), 1]), P = new Float32Array(this.proj);
    if (clip) {                                              // oblique near plane at the exit portal
      const d = dot(sub(clip.c, e), clip.n);
      if (d > 0.04) {
        const n = [dot(r, clip.n), dot(u, clip.n), dot(b, clip.n)], C = [n[0], n[1], n[2], -d + 0.004];
        const q = [(Math.sign(C[0]) + P[8]) / P[0], (Math.sign(C[1]) + P[9]) / P[5], -1, (1 + P[10]) / P[14]], k = 2 / (C[0] * q[0] + C[1] * q[1] + C[2] * q[2] + C[3] * q[3]);
        P[2] = C[0] * k; P[6] = C[1] * k; P[10] = C[2] * k + 1; P[14] = C[3] * k;
      }
    }
    return { cam, eye: e, VP: mat4Mul(P, V), VP0: mat4Mul(this.proj, V), sc, level, via };
  }
  // Screen rectangle covered by a portal, or null when it cannot be seen
  bounds(view, P, s) {
    if (dot(sub(view.eye, P.c), P.n) <= 0) return null;
    const m = view.VP0; let x0 = 1, y0 = 1, x1 = -1, y1 = -1, behind = 0;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * 6.2832, k = 1.03 * s, p = add(add(P.c, mul(P.r, Math.cos(a) * .6 * k)), mul(P.u, Math.sin(a) * k)), w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      if (w < NEAR * 2) { behind++; continue; }
      const x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (behind === 16 && dot(sub(view.eye, P.c), P.n) > 0.5) return null;
    if (behind) return view.sc;
    const S = view.sc, X0 = Math.max(S[0], Math.floor((x0 * .5 + .5) * this.w) - 2), Y0 = Math.max(S[1], Math.floor((y0 * .5 + .5) * this.h) - 2), X1 = Math.min(S[0] + S[2], Math.ceil((x1 * .5 + .5) * this.w) + 2), Y1 = Math.min(S[1] + S[3], Math.ceil((y1 * .5 + .5) * this.h) + 2);
    return X1 - X0 > 1 && Y1 - Y0 > 1 ? [X0, Y0, X1 - X0, Y1 - Y0] : null;
  }
  static portalMatrix(P, Q) {
    const a = mul(Q.r, -1), c = mul(Q.n, -1), col = i => add(add(mul(a, P.r[i]), mul(Q.u, P.u[i])), mul(c, P.n[i])), x = col(0), y = col(1), z = col(2);
    const t = sub(Q.c, add(add(mul(x, P.c[0]), mul(y, P.c[1])), mul(z, P.c[2]))); return mat4Basis(x, y, z, t);
  }
  portalUniforms(u) {
    const gl = this.gl, s = this.sc, z = [0, 0, 0], f = k => s.portals.flatMap(p => p ? p[k] : z);
    gl.uniform3fv(u.uPC, f('c')); if (u.uPR) gl.uniform3fv(u.uPR, f('r')); if (u.uPU) gl.uniform3fv(u.uPU, f('u')); gl.uniform3fv(u.uPN, f('n')); gl.uniform3fv(u.uPCol, [...s.colors[0], ...s.colors[1]]); gl.uniform2f(u.uPS, s.pscale[0], s.pscale[1]); if (u.uLinked) gl.uniform1f(u.uLinked, s.linked ? 1 : 0);
  }
  drawOpaque(view) {
    const gl = this.gl, s = this.sc, lv = this.lv; let p = this.p.stat, u = p.u;
    gl.enable(gl.CULL_FACE); gl.useProgram(p.p); gl.uniformMatrix4fv(u.uVP, false, view.VP); gl.uniform3fv(u.uEye, view.eye); gl.uniform1i(u.uSteps, view.level === 0 ? this.q.steps : view.level === 1 ? this.q.steps >> 1 : 0);
    gl.bindVertexArray(lv.vao); gl.drawElements(gl.TRIANGLES, lv.n, gl.UNSIGNED_INT, 0);
    p = this.p.prop; u = p.u; gl.useProgram(p.p); gl.uniformMatrix4fv(u.uVP, false, view.VP); gl.uniform3fv(u.uEye, view.eye);
    for (const i of s.insts) { if (i.body && view.level === 0 && !s.thirdPerson) continue; if (i.ghostVia !== undefined && view.level === 1 && view.via === i.ghostVia) continue; this.drawInst(u, i); }
    if (s.sign) { p = this.p.sign; u = p.u; const g = s.sign; gl.disable(gl.CULL_FACE); gl.useProgram(p.p); gl.uniformMatrix4fv(u.uVP, false, view.VP); gl.uniform3fv(u.uC, g.c); gl.uniform3fv(u.uU, g.u); gl.uniform3fv(u.uV, g.v); gl.uniform1f(u.uL, g.l); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, lv.signTex); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    if (!s.linked) s.portals.forEach((P, i) => { if (P && dot(sub(view.eye, P.c), P.n) > 0) this.fx(view, 2, mad(P.c, P.n, .006), mul(P.r, .6 * s.pscale[i]), mul(P.u, s.pscale[i]), s.colors[i]); });
  }
  drawInst(u, i) {
    const gl = this.gl; gl.uniformMatrix4fv(u.uM, false, i.m); gl.uniform3fv(u.uAC, i.probe); gl.uniform3fv(u.uGlow, i.glow || [0, 0, 0]); gl.uniform3fv(u.uTint, i.tint || [1, 1, 1]); gl.uniform1f(u.uFade, i.fade || 0);
    const m = i.mesh; gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n);
  }
  fx(view, mode, c, U, V, col, a = 1, len = [1, 1]) {
    const gl = this.gl, u = this.p.fx.u; gl.useProgram(this.p.fx.p); gl.disable(gl.CULL_FACE); gl.uniformMatrix4fv(u.uVP, false, view.VP); gl.uniform3fv(u.uC, c); gl.uniform3fv(u.uU, U); gl.uniform3fv(u.uV, V); gl.uniform1i(u.uMode, mode); gl.uniform3fv(u.uCol, col); gl.uniform1f(u.uA, a); gl.uniform2f(u.uLen, len[0], len[1]); gl.uniform3fv(u.uEye, view.eye);
    gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  drawFx(view) {
    const gl = this.gl, s = this.sc; gl.enable(gl.BLEND); gl.depthMask(false);
    for (const f of s.fx) {
      if (f.mode === 0) { const r = [view.cam[0], view.cam[1], view.cam[2]], up = [view.cam[4], view.cam[5], view.cam[6]]; const c = mad(f.c, norm(sub(view.eye, f.c)), f.pull || 0); this.fx(view, 0, c, mul(r, f.r), mul(up, f.r), f.col, f.a); }
      else if (f.mode === 3) { const d = sub(f.b, f.a), l = Math.hypot(...d) / 2, m = mul(add(f.a, f.b), .5), w = norm(cross(d, sub(view.eye, m))); this.fx(view, 3, m, mul(d, .5), mul(w, .13), f.col, 1, [l, 1]); }
      else this.fx(view, f.mode, f.c, f.u, f.v, f.col, 1, f.len);
    }
    s.portals.forEach((P, i) => { const k = s.pscale[i]; if (P && dot(sub(view.eye, P.c), P.n) > 0.001) this.fx(view, 1, mad(P.c, P.n, .012), mul(P.r, .9 * k), mul(P.u, 1.5 * k), s.colors[i]); });
    if (s.ptN) { const p = this.p.pt; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uVP, false, view.VP); gl.uniform1f(p.u.uH, this.h); gl.bindVertexArray(this.ptVAO); gl.drawArrays(gl.POINTS, 0, s.ptN); }
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  drawMask(view, P, k, full = 0, col = [0, 0, 0]) {
    const gl = this.gl, u = this.p.mask.u; gl.useProgram(this.p.mask.p); gl.disable(gl.CULL_FACE); gl.uniform1f(u.uFull, full); gl.uniform3fv(u.uCol, col);
    if (!full) { gl.uniformMatrix4fv(u.uVP, false, view.VP); gl.uniform3fv(u.uC, P.c); gl.uniform3fv(u.uR, P.r); gl.uniform3fv(u.uU, P.u); gl.uniform3fv(u.uN, P.n); gl.uniform1f(u.uS, k); }
    gl.bindVertexArray(this.maskVAO); full ? gl.drawArrays(gl.TRIANGLES, this.maskN, 3) : gl.drawArrays(gl.TRIANGLES, 0, this.maskN);
  }
  drawView(view) {
    const gl = this.gl, s = this.sc, L = view.level;
    gl.scissor(...view.sc); gl.stencilFunc(gl.EQUAL, L, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.depthFunc(gl.LEQUAL);
    this.drawOpaque(view); this.views++;
    if (s.linked) for (let i = 0; i < 2; i++) {
      const P = s.portals[i], Q = s.portals[1 - i], sc = this.bounds(view, P, s.pscale[i]); if (!sc) continue;
      if (L >= this.q.depth) { this.drawMask(view, P, s.pscale[i], 0, [.32, .33, .34]); continue; }
      gl.scissor(...sc); gl.colorMask(false, false, false, false); gl.depthMask(false); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); this.drawMask(view, P, s.pscale[i]);
      gl.stencilFunc(gl.EQUAL, L + 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.colorMask(true, true, true, true); gl.depthMask(true); gl.depthFunc(gl.ALWAYS); this.drawMask(view, P, 1, 1); gl.depthFunc(gl.LEQUAL);
      this.drawView(this.makeView(mat4Mul(s.pm[i], view.cam), Q, sc, L + 1, i));
      gl.scissor(...sc); gl.stencilFunc(gl.EQUAL, L + 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.DECR); gl.colorMask(false, false, false, false); gl.depthFunc(gl.ALWAYS); this.drawMask(view, P, s.pscale[i]);
      gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); gl.stencilFunc(gl.EQUAL, L, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.scissor(...view.sc);
    }
    this.drawFx(view);
  }
  frame(scene, camM, fovY, post) {
    this.resize(); const gl = this.gl, s = this.sc = scene, lv = this.lv, w = this.w, h = this.h, rt = this.rt; if (!lv) return;
    this.views = 0; this.proj = perspective(fovY, w / h, NEAR, FAR); s.pm = s.linked ? [Renderer.portalMatrix(s.portals[0], s.portals[1]), Renderer.portalMatrix(s.portals[1], s.portals[0])] : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fb); gl.viewport(0, 0, w, h); gl.disable(gl.SCISSOR_TEST); gl.enable(gl.DEPTH_TEST); gl.enable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true); gl.stencilMask(255); gl.clearColor(0, 0, 0, 1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST);
    let u = this.p.stat.u; gl.useProgram(this.p.stat.p);
    [[gl.TEXTURE_2D_ARRAY, this.tex, u.uTex], [gl.TEXTURE_2D, lv.lm, u.uLM], [gl.TEXTURE_2D, lv.dm, u.uLD], [gl.TEXTURE_3D, lv.occ, u.uOccT], [gl.TEXTURE_3D, lv.tiles, u.uTiles]].forEach(([t, x, l], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(t, x); if (l) gl.uniform1i(l, i); });
    gl.uniform3fv(u.uSize, lv.bk.size); gl.uniform1f(u.uOrg, ORG); gl.uniform1f(u.uTime, s.time); gl.uniform1i(u.uRes, lv.bk.res); gl.uniform1i(u.uPer, lv.bk.per); gl.uniform1i(u.uLMH, lv.bk.h); gl.uniform1i(u.uOccN, s.occ.length); if (s.occ.length) gl.uniform4fv(u.uOcc, s.occ.flat()); gl.uniform1f(u.uShadow, this.q.shadow ? 1 : 0); this.portalUniforms(u);
    gl.useProgram(this.p.prop.p); this.portalUniforms(this.p.prop.u); gl.useProgram(this.p.fx.p); gl.uniform1f(this.p.fx.u.uTime, s.time % 1000); gl.useProgram(this.p.sign.p); gl.uniform1i(this.p.sign.u.uT, 5);
    if (s.ptN) { gl.bindBuffer(gl.ARRAY_BUFFER, this.ptBuf); gl.bufferData(gl.ARRAY_BUFFER, s.pts.subarray(0, s.ptN * 8), gl.DYNAMIC_DRAW); }
    this.drawView(this.makeView(camM, null, [0, 0, w, h], 0));
    gl.disable(gl.STENCIL_TEST); gl.disable(gl.SCISSOR_TEST);
    if (s.gun) {
      gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.CULL_FACE); const p = this.p.prop, keep = this.proj; this.proj = perspective(.95, w / h, .02, 10); const v = this.makeView(camM, null, null, 0); this.proj = keep;
      gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uVP, false, v.VP); gl.uniform3fv(p.u.uEye, v.eye); this.drawInst(p.u, s.gun);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.rfb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.fb); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_STENCIL_ATTACHMENT]);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.empty); gl.activeTexture(gl.TEXTURE0);
    const pass = (P, fb, W, H, t, px) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, W, H); gl.useProgram(P.p); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(P.u.uT, 0); if (P.u.uPx) gl.uniform2f(P.u.uPx, 1 / px[0], 1 / px[1]); };
    if (this.q.bloom && rt.bl.length) {
      let src = { t: rt.t, w, h }; rt.bl.forEach((b, i) => { pass(this.p.down, b.fb, b.w, b.h, src.t, [src.w, src.h]); gl.uniform1f(this.p.down.u.uFirst, i ? 0 : 1); gl.drawArrays(gl.TRIANGLES, 0, 3); src = b; });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = rt.bl.length - 1; i > 0; i--) { const a = rt.bl[i], b = rt.bl[i - 1]; pass(this.p.up, b.fb, b.w, b.h, a.t, [a.w, a.h]); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.disable(gl.BLEND);
    }
    pass(this.p.comp, null, this.canvas.width, this.canvas.height, rt.t, [w, h]); u = this.p.comp.u; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.q.bloom && rt.bl.length ? rt.bl[0].t : rt.t); gl.uniform1i(u.uB, 1); gl.uniform1f(u.uBloom, this.q.bloom ? .055 : 0); gl.uniform1f(u.uTime, s.time % 100); gl.uniform1f(u.uHurt, post.hurt); gl.uniform1f(u.uFade, post.fade); gl.uniform1f(u.uGamma, post.gamma || 2.2); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0);
  }
}
