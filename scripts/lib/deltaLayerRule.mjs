import { moduleReaches } from '../../packages/agent-tools/src/scan/estree.mjs';
import { relativeModule } from '../../packages/agent-tools/src/scan/relativeModule.mjs';
import { RUN_DELTA_SRC, findLayerViolations } from './runDeltaLayers.mjs';

const manifest = 'packages/agent-tools/package.json';
const source = file => file.startsWith(RUN_DELTA_SRC + '/') && /\.[cm]?[jt]sx?$/.test(file);
const RELATIVE_SUFFIXES = ['', '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '/index.ts', '/index.tsx', '/index.js'];
function resolve(file, specifier, texts) {
  const base = relativeModule(file, specifier);
  if (!base) return;
  const stems = /\.[cm]?jsx?$/.test(base) ? [base.replace(/\.([cm]?)js(x?)$/, '.$1ts$2'), base] : [base];
  for (const stem of stems) {
    for (const suffix of RELATIVE_SUFFIXES) {
      const candidate = stem + suffix;
      if (source(candidate) && texts.has(candidate)) return candidate;
    }
  }
}

function prepare(texts) {
  const pkg = JSON.parse(texts.get(manifest));
  const self = new Map();
  for (const [subpath, target] of Object.entries(pkg.exports ?? {})) {
    const file = typeof target === 'string' ? target : target?.import ?? target?.default ?? target?.types;
    if (typeof file !== 'string') continue;
    self.set(subpath === '.' ? '@builderforce/agent-tools' : `@builderforce/agent-tools/${subpath.replace(/^\.\//, '')}`, relativeModule(manifest, file));
  }
  const graph = new Map();
  return {
    candidate: source,
    collect(file, specifiers) {
      const targets = specifiers.map(spec => spec.startsWith('.') ? resolve(file, spec, texts) : self.get(spec))
        .filter(target => target && source(target));
      graph.set(file, { specifiers, targets });
    },
    finish: () => findLayerViolations(graph).map(({ file, chain }) => ({ file, line: 1, message: 'Verdict reaches prediction through ' + chain.join(' → ') })),
  };
}

export const deltaLayerRule = {
  measure: (_file, parsed) => moduleReaches(parsed).map(s => s.specifier),
  id: 'check:run-delta-layers', scope: 'repo', whole: true, targets: [RUN_DELTA_SRC, manifest],
  accepts: path => path === manifest || source(path),
  ready: texts => texts.has(manifest) && [...texts.keys()].some(source), prepare,
};
