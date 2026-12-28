// Menus: title, pause, settings, chamber select, ending.
import { store, PRESETS, ACTIONS, DEFAULT_KEYS, keyName } from './settings.js';
import { LEVELS } from './levels.js';

const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v);
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false)); return e;
};
export const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export class UI {
  constructor(game) { this.g = game; this.root = document.getElementById('ui'); this.stack = []; this.tab = 'Graphics'; }
  open(fn, dim = false) { this.cur = fn; this.root.replaceChildren(fn()); this.root.className = 'on' + (dim ? ' dimmed' : ''); this.dim = dim; }
  close() { this.root.className = ''; this.root.replaceChildren(); this.cur = null; }
  redraw() { if (!this.cur) return; const b = this.root.querySelector('.body'), y = b ? b.scrollTop : 0; this.root.replaceChildren(this.cur()); const n = this.root.querySelector('.body'); if (n) n.scrollTop = y; }
  item(label, fn, cls = '', small) { return h('button', { type: 'button', className: cls, onclick: () => { this.g.audio.start(); this.g.audio.play({ type: 'ui' }); fn(); } }, label, small ? h('small', {}, '  ' + small) : null); }

  title() {
    const p = store.prog, n = Math.min(p.unlocked, LEVELS.length), fresh = p.unlocked === 1 && !p.best[1], touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    this.open(() => h('div', { className: 'side' }, h('h1', {}, 'Gray Matter'), h('p', {}, touch ? 'This game needs a keyboard and a mouse.' : 'Two portals, one brain, twenty-five test chambers.'),
      h('div', { className: 'menu' },
        this.item(fresh ? 'Start testing' : 'Continue', () => this.g.play(n), 'main', fresh ? '' : `Chamber ${n}`),
        this.item('Chambers', () => this.levels(() => this.title())),
        this.item('Settings', () => this.settings(() => this.title()))),
      h('div', { className: 'foot' }, `Move ${['forward', 'left', 'back', 'right'].map(k => keyName(store.keys[k])).join(' ')} · Jump ${keyName(store.keys.jump)} · Use ${keyName(store.keys.use)}`, h('br'), `Portals: ${keyName(store.keys.fireA)}, ${keyName(store.keys.fireB)} · Pause: Esc`)));
  }
  pause() {
    const L = LEVELS[this.g.level - 1]; let hint = false;
    const draw = () => h('div', { className: 'side' }, h('h2', {}, 'Paused'), h('p', {}, `Chamber ${this.g.level}: ${L.name}`),
      h('div', { className: 'menu' }, this.item('Resume', () => this.g.resume(), 'main'), this.item('Restart chamber', () => this.g.restart()), this.item(hint ? 'Hide hint' : 'Show a hint', () => { hint = !hint; this.redraw(); }),
        this.item('Settings', () => this.settings(() => this.pause())), this.item('Chambers', () => this.levels(() => this.pause())), this.item('Quit to title', () => this.g.toTitle())),
      hint ? h('div', { className: 'hint' }, L.hint) : null);
    this.open(draw, true);
  }
  ending(total) {
    this.open(() => h('div', { className: 'side' }, h('h1', {}, 'Testing complete'), h('p', {}, 'You solved all twenty-five chambers. There is no cake, but there is a sincere note in your file.'), h('p', {}, `Best times combined: ${fmt(total)}`),
      h('div', { className: 'menu' }, this.item('Chambers', () => this.levels(() => this.ending(total)), 'main'), this.item('Back to title', () => this.g.toTitle()))), true);
  }
  levels(back) {
    const p = store.prog; this.back = back;
    this.open(() => h('div', { className: 'sheet' }, h('header', {}, h('h2', {}, 'Chambers')),
      h('div', { className: 'body' }, h('div', { className: 'grid' }, LEVELS.map((L, i) => { const n = i + 1, open = store.s.unlockAll || n <= p.unlocked; return h('button', { type: 'button', disabled: !open, className: n === this.g.level && this.g.inLevel ? 'cur' : '', onclick: () => { this.g.audio.start(); this.g.play(n); } }, h('b', {}, String(n).padStart(2, '0')), h('span', {}, open ? L.name : 'Locked'), h('small', {}, p.best[n] ? 'Best ' + fmt(p.best[n]) : '')); }))),
      h('footer', {}, h('button', { type: 'button', className: 'btn main', onclick: back }, 'Back'))), true);
  }
  settings(back) {
    this.back = back; const S = store.s, apply = () => { store.save(); this.g.applySettings(); };
    const row = (name, note, ctl) => h('div', { className: 'row' }, h('div', {}, name, note ? h('small', {}, note) : null), ctl);
    const seg = (key, opts, on) => h('div', { className: 'seg', role: 'group' }, opts.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(S[key] === v), onclick: () => { on ? on(v) : S[key] = v; apply(); this.redraw(); } }, l)));
    const custom = v => { S.preset = 'custom'; return v; };
    const gseg = (key, opts) => seg(key, opts, v => { S[key] = v; custom(); });
    const range = (key, a, b, st, f, cust) => { const o = h('output', {}, f(S[key])); return h('div', { className: 'range' }, h('input', { type: 'range', min: a, max: b, step: st, value: S[key], 'aria-label': key, oninput: e => { S[key] = +e.target.value; o.textContent = f(S[key]); if (cust) custom(); if (key !== 'scale') apply(); }, onchange: () => { apply(); if (cust) this.redraw(); } }), o); };
    const check = key => h('input', { type: 'checkbox', checked: S[key], 'aria-label': key, onchange: e => { S[key] = e.target.checked; apply(); } });
    const pct = v => Math.round(v * 100) + '%';
    const tabs = {
      Graphics: () => [
        row('Quality', 'Ultra uses everything the browser can draw smoothly on a good graphics card.', seg('preset', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], v => store.preset(v))),
        row('Adaptive resolution', 'Lowers resolution for a moment when the frame rate drops.', check('adaptive')),
        row('Field of view', null, range('fov', 65, 115, 1, v => v + '°')), row('Brightness', null, range('gamma', 1.7, 2.8, .05, v => Math.round(v / 2.2 * 100) + '%')),
        row('Resolution scale', 'Above 100% renders extra pixels for smoother edges.', range('scale', .4, 1.5, .05, pct, true)),
        row('Anti-aliasing', null, gseg('msaa', [[0, 'Off'], [2, '2x'], [4, '4x'], [8, '8x']])),
        row('Portal depth', 'How many portals you can see inside portals.', gseg('depth', [[1, '1'], [2, '2'], [4, '4'], [9, '9']])),
        row('Ray-traced reflections', null, gseg('steps', [[0, 'Off'], [30, 'Near'], [64, 'Full']])),
        row('Baked light detail', 'Applies after a short relight.', gseg('lm', [[3, 'Low'], [4, 'Med'], [5, 'High'], [7, 'Ultra']])),
        row('Soft shadows', null, gseg('shadow', [[0, 'Off'], [1, 'On']])), row('Bloom', null, gseg('bloom', [[0, 'Off'], [1, 'On']])), row('Show frame rate', null, check('showFps')),
      ],
      Controls: () => [
        row('Mouse sensitivity', null, range('sens', .1, 4, .05, v => v.toFixed(2))), row('Invert vertical look', null, check('invertY')),
        ...ACTIONS.map(([a, l]) => { const b = h('button', { type: 'button', className: 'key', onclick: () => { if (this.g.input.capture) return; b.textContent = 'Press a key'; b.classList.add('wait'); this.g.input.capture = code => { if (code) store.bind(a, code); this.redraw(); }; } }, keyName(store.keys[a])); return row(l, null, b); }),
        row('Pause', null, h('span', {}, 'Esc')), row('', null, h('button', { type: 'button', className: 'key', onclick: () => { Object.assign(store.keys, DEFAULT_KEYS); store.save(); this.redraw(); } }, 'Reset key bindings')),
      ],
      Sound: () => [row('Master volume', null, range('master', 0, 1, .01, pct)), row('Effects', null, range('sfx', 0, 1, .01, pct)), row('Music and ambience', null, range('music', 0, 1, .01, pct))],
      Game: () => [
        row('Subtitles', null, check('subtitles')), row('View bobbing', null, check('bob')),
        row('Portal A colour', null, h('input', { type: 'color', value: S.colA, oninput: e => { S.colA = e.target.value; apply(); } })), row('Portal B colour', null, h('input', { type: 'color', value: S.colB, oninput: e => { S.colB = e.target.value; apply(); } })),
        row('Unlock all chambers', 'Play in any order.', check('unlockAll')),
      ],
    };
    this.open(() => h('div', { className: 'sheet' }, h('header', {}, h('h2', {}, 'Settings'), Object.keys(tabs).map(t => h('button', { type: 'button', className: 'tab', role: 'tab', 'aria-selected': String(t === this.tab), onclick: () => { this.tab = t; this.g.input.capture = null; this.redraw(); this.root.querySelector('.body').scrollTop = 0; } }, t))),
      h('div', { className: 'body' }, tabs[this.tab]()), h('footer', {}, h('button', { type: 'button', className: 'btn main', onclick: () => { this.g.input.capture = null; this.g.settingsClosed(); back(); } }, 'Done'))), true);
  }
}
