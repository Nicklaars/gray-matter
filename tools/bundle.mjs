// Packs the game into one HTML file that opens with a double click: node tools/bundle.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), read = f => fs.readFileSync(path.join(root, f), 'utf8');
const done = new Set(), out = [];
function add(name) {
  if (done.has(name)) return; done.add(name); let src = read('js/' + name); const names = [];
  src = src.replace(/^import\s+(.+?)\s+from\s+'\.\/(.+?)';?$/gm, (_, what, dep) => { add(dep); const m = `__m[${JSON.stringify(dep)}]`; return what.startsWith('*') ? `const ${what.split(/\s+as\s+/)[1]} = ${m};` : `const ${what.replace(/\s+as\s+/g, ': ')} = ${m};`; });
  src = src.replace(/^export\s+((?:async\s+)?(?:function|class|const|let)\s+)([^\n]*)/gm, (_, kw, rest) => {
    if (/const|let/.test(kw)) { const l = rest.match(/^[A-Z_][A-Z0-9_]*\s*=\s*[^,;(]+(,\s*[A-Z_][A-Z0-9_]*\s*=\s*[^,;(]+)+;/); if (l) for (const p of l[0].split(',')) names.push(p.trim().split(/\s*=/)[0]); else names.push(rest.match(/^[\w$]+/)[0]); } else names.push(rest.match(/^[\w$]+/)[0]);
    return kw + rest;
  });
  if (/^\s*(import|export)\s/m.test(src)) throw new Error('unhandled import/export in ' + name);
  out.push(`__m[${JSON.stringify(name)}] = (() => {\n${src}\nreturn { ${names.join(', ')} };\n})();`);
}
add('main.js');
const js = `const __m = {};\n${out.join('\n')}`.replace(/<\/script/gi, '<\\/script');
const html = read('index.html').replace('<link rel="stylesheet" href="css/style.css">', () => `<style>\n${read('css/style.css')}</style>`).replace('<script type="module" src="js/main.js"></script>', () => `<script type="module">\n${js}\n</script>`);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true }); fs.writeFileSync(path.join(root, 'dist/gray-matter.html'), html); console.log('dist/gray-matter.html', (html.length / 1024).toFixed(0) + ' KB');
