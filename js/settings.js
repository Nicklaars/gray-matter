// Settings, key bindings and progress, stored in localStorage.
export const PRESETS = {
  low: { scale: .6, msaa: 0, depth: 1, steps: 0, bloom: 0, shadow: 0, lm: 3 },
  medium: { scale: .8, msaa: 2, depth: 2, steps: 0, bloom: 1, shadow: 1, lm: 4 },
  high: { scale: 1, msaa: 4, depth: 4, steps: 30, bloom: 1, shadow: 1, lm: 5 },
  ultra: { scale: 1.25, msaa: 8, depth: 9, steps: 64, bloom: 1, shadow: 1, lm: 7 },
};
export const ACTIONS = [
  ['forward', 'Move forward'], ['back', 'Move back'], ['left', 'Move left'], ['right', 'Move right'], ['jump', 'Jump'], ['use', 'Pick up / press'],
  ['fireA', 'Fire portal A'], ['fireB', 'Fire portal B'], ['zoom', 'Zoom (hold)'], ['restart', 'Restart chamber'],
];
export const DEFAULT_KEYS = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', use: 'KeyE', fireA: 'Mouse0', fireB: 'Mouse2', zoom: 'KeyZ', restart: 'KeyR' };
const DEF = {
  preset: 'high', ...PRESETS.high, adaptive: true, fov: 90, gamma: 2.2, showFps: false, sens: 1, invertY: false, bob: true, subtitles: true, colA: '#2f8fff', colB: '#ff8a1f', unlockAll: false,
  master: .8, sfx: .9, music: .5,
};
const read = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return { ...d }; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: settings last for this visit */ } };

export const store = {
  first: (() => { try { return !localStorage.getItem('gm.settings'); } catch { return true; } })(),
  s: read('gm.settings', DEF), keys: read('gm.keys', DEFAULT_KEYS), prog: read('gm.progress', { unlocked: 1, best: {}, done: false }),
  save() { write('gm.settings', this.s); write('gm.keys', this.keys); write('gm.progress', this.prog); },
  preset(n) { this.s.preset = n; Object.assign(this.s, PRESETS[n]); },
  // Pick a sensible starting preset from the GPU name
  detect(gpu) {
    const g = gpu.toLowerCase();
    if (/swiftshader|llvmpipe|basic render/.test(g)) return 'low';
    if (/rtx|radeon rx [5-9]|rx [5-9]\d{3}|gtx 1[06][678]0|apple m\d|arc/.test(g)) return 'ultra';
    if (/nvidia|geforce|radeon|apple/.test(g)) return 'high';
    if (/mali|adreno|powervr/.test(g)) return 'low';
    return 'medium';
  },
  // Bind a key; if another action had it, that action takes the old key
  bind(action, code) { const old = this.keys[action]; for (const k in this.keys) if (k !== action && this.keys[k] === code) this.keys[k] = old; this.keys[action] = code; this.save(); },
};
export function keyName(c) {
  const m = { Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', Space: 'Space', ShiftLeft: 'L Shift', ShiftRight: 'R Shift', ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl', AltLeft: 'L Alt', AltRight: 'R Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: '\'', Comma: ',', Period: '.', Slash: '/', Backslash: '\\' };
  return m[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}
