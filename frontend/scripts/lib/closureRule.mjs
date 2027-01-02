import { relativeModule } from '../../../packages/agent-tools/src/scan/relativeModule.mjs';
import { serverGraph, wayTo } from './serverGraph.mjs';

const src = 'frontend/src/';
const root = src + 'app/layout.tsx';
const budget = 'frontend/scripts/.root-closure-baseline.json';
/**
 * What draws 3D: three.js and the packages built on it, by name (`three-dots` is none of them). The browser alone does, so
 * nothing the server renders may reach one.
 */
const DRAWS_3D = new RegExp('^(?:@react-three/|(?:' + [
  'three', 'three-(?:stdlib|mesh-bvh|bvh-csg|subdivide|custom-shader-material|globe|forcegraph|spritetext|render-objects|gpu-pathtracer|viewport-gizmo)',
  'troika-[\\w-]+', 'postprocessing', 'meshline', 'camera-controls',
].join('|') + ')(?:/|$))');
const inPackage = path => /^packages\/[^/]+\/(?:package\.json$|src\/.+\.(?:tsx?|jsx?|mjs)$)/.test(path);
const inApp = path => path.startsWith(src) && /\.(?:tsx?|jsx?|mjs|css|json)$/.test(path);
/** Not in any bundle the two walks read: a test, and the catalogs that are only loaded for their own language. */
const LEFT_OUT = /\.(?:test|spec)\.|\/i18n\/messages\/(?!en\.)[^/]+\.json$/;

/** One finding for each module that takes a 3D package on the server, with the way there, and for each import the walk could not follow. */
function drawnOnServer(texts) {
  const { from, external, missing } = serverGraph(texts);
  const takers = new Set([...external].flatMap(([name, files]) => (DRAWS_3D.test(name) ? [...files] : [])));
  return [...takers].sort().map(file => ({
    file, line: 1,
    message: '3D drawing in the server\'s bundle. Write the import() inside dynamic(() => import(…), { ssr: false }). The way there: ' + wayTo(from, file).join(' > '),
  })).concat(missing.map(({ file, specifier }) => ({
    file, line: 1, message: `The server's bundle cannot be followed past ${file}: '${specifier}' is not in this repository's source.`,
  })));
}

export const closureRule = {
  id: 'check:root-closure', scope: 'repo', whole: true, targets: ['frontend/src', 'packages', budget],
  accepts: path => path === budget || ((inPackage(path) || inApp(path)) && !LEFT_OUT.test(path)),
  support: path => path === budget || /^frontend\/src\/i18n\/messages\/[^/]+\.json$/.test(path),
  ready: texts => texts.has(root) && texts.has(budget),
  run(texts, _, cache) {
    const closure = modules(texts);
    cache.set('check:root-closure', { files: closure });
    const stored = JSON.parse(texts.get(budget));
    const baseline = new Set(stored.files);
    const current = new Set(closure);
    const findings = drawnOnServer(texts);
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
