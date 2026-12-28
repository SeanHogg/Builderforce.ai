import { relativeModule } from '../../../packages/agent-tools/src/scan/relativeModule.mjs';

const src = 'frontend/src/';
const root = src + 'app/layout.tsx';
const budget = 'frontend/scripts/.root-closure-baseline.json';
export const closureRule = {
  id: 'check:root-closure', scope: 'repo', whole: true, targets: ['frontend/src', budget],
  accepts: path => path === budget || (path.startsWith(src) && /\.(?:tsx?|jsx?|mjs|css|json)$/.test(path)),
  support: path => path === budget || /^frontend\/src\/i18n\/messages\/[^/]+\.json$/.test(path),
  ready: texts => texts.has(root) && texts.has(budget),
  run(texts, _, cache) {
    const closure = modules(texts);
    cache.set('check:root-closure', { files: closure });
    const stored = JSON.parse(texts.get(budget));
    const baseline = new Set(stored.files);
    const current = new Set(closure);
    const findings = [];
    for (const file of closure) if (!baseline.has(file)) {
      findings.push({ file: src + file, line: 1, message: 'New static dependency of the root layout.' });
    }
    for (const file of stored.files) if (!current.has(file)) {
      findings.push({ file: budget, line: 1, message: 'Remove stale root dependency ' + file });
    }
    return findings;
  },
};

function modules(texts) {
  const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs'];

  const STATIC_IMPORT = /^\s*(?:import|export)\s+(?!type\b)[^'"]*?\sfrom\s+['"]([^'"]+)['"]/gm;
  const SIDE_EFFECT_IMPORT = /^\s*import\s+['"]([^'"]+)['"]/gm;

  function resolveSpecifier(from, spec) {
    let base;
    if (spec.startsWith('@/')) base = src + spec.slice(2);
    else if (spec.startsWith('./') || spec.startsWith('../')) base = relativeModule(from, spec);
    else return null; // a package — a leaf of this graph
    const candidates = [base, ...EXTENSIONS.map((e) => base + e), ...EXTENSIONS.map((e) => base + '/index' + e)];
    for (const c of candidates) {
      if (texts.has(c)) return c;
    }
    return null;
  }

  const seen = new Map(); // abs path → line count
  const queue = [root];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    const text = texts.get(file);
    seen.set(file, text.split('\n').length);
    if (/\.(css|json)$/.test(file)) continue;
    const specs = new Set();
    for (const m of text.matchAll(STATIC_IMPORT)) specs.add(m[1]);
    for (const m of text.matchAll(SIDE_EFFECT_IMPORT)) specs.add(m[1]);
    for (const spec of specs) {
      const target = resolveSpecifier(file, spec);
      if (target && !seen.has(target)) queue.push(target);
    }
  }

  const closure = [...seen.keys()].map((f) => f.slice(src.length)).sort();
  return closure;
}
