import { relativeModule } from '../../../packages/agent-tools/src/scan/relativeModule.mjs';
const productionTs = (name) => /\.tsx?$/.test(name) && !/\.(?:test|spec)\.tsx?$/.test(name);
export const DIRECTIVE = /^\s*['"]use client['"];?[^\S\r\n]*(?:\r?\n)?(?:[^\S\r\n]*\r?\n)?/;

const src = 'frontend/src/';
const accepts = path => path.startsWith(src) && productionTs(path);

function boundaries(texts) {
  const source = new Map();
  for (const [path, text] of texts) if (accepts(path)) source.set(path.slice(src.length), text);
  const hasDirective = (file) => DIRECTIVE.test(source.get(file));

  function resolveSpecifier(from, specifier) {
    let base;
    if (specifier.startsWith('@/')) base = specifier.slice(2);
    else if (specifier.startsWith('.')) base = relativeModule(from, specifier);
    else return null;
    if (base === null) return null;
    for (const candidate of [base, `${base}.tsx`, `${base}.ts`, `${base}/index.tsx`, `${base}/index.ts`]) {
      if (source.has(candidate)) return candidate;
    }
    return null;
  }

  const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)['"]([^'"]+)['"]/gm;
  const importers = new Map();
  for (const [file, text] of source) {
    for (const [, specifier] of text.matchAll(SPECIFIER)) {
      const target = resolveSpecifier(file, specifier);
      if (!target || target === file) continue;
      if (!importers.has(target)) importers.set(target, new Set());
      importers.get(target).add(file);
    }
  }

  const clientSide = new Set([...source.keys()].filter(hasDirective));
  for (let grew = true; grew; ) {
    grew = false;
    for (const file of source.keys()) {
      if (clientSide.has(file)) continue;
      const from = importers.get(file);
      if (from?.size && [...from].every((importer) => clientSide.has(importer))) {
        clientSide.add(file);
        grew = true;
      }
    }
  }

  const redundant = [...source.keys()]
    .filter(hasDirective)
    .filter((file) => {
      const from = importers.get(file);
      return from?.size > 0 && [...from].every((importer) => clientSide.has(importer));
    })
    .sort();
  return redundant.map(file => ({
    file: src + file, line: 1,
    message: 'Redundant use client directive. Client importers include ' + [...importers.get(file)].sort().join(', '),
  }));
}

export const clientBoundaryRule = {
  id: 'check:use-client-boundaries', targets: ['frontend/src'], scope: 'repo', whole: true, accepts, run: boundaries,
};
