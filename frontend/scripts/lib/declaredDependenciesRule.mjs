import { moduleReaches } from '../../../packages/agent-tools/src/scan/estree.mjs';
import { NODE_BUILTINS } from '../../../packages/agent-tools/src/scan/nodeBuiltins.mjs';
import { declaredNames, aliasPrefixes, packageRoot, undeclaredImports } from '../../../scripts/lib/declaredDependencies.mjs';

const pkg = 'frontend/package.json';
const config = 'frontend/tsconfig.json';
const source = file => /^frontend\/(src|scripts)\/.+\.[cm]?[jt]sx?$/.test(file);
const allowed = new Set([...NODE_BUILTINS, 'console', 'constants', 'domain', 'punycode', 'sys', 'trace_events', 'wasi',
  // Next resolves both markers at build time.
  'server-only', 'client-only',
]);

function prepare(texts) {
  const declared = declaredNames(JSON.parse(texts.get(pkg)));
  const tsconfig = JSON.parse(texts.get(config).replace(/^\s*\/\/.*$/gm, ''));
  const aliases = aliasPrefixes(tsconfig.compilerOptions?.paths ?? {});
  const imports = [];
  return {
    candidate: source,
    collect: (_file, rows) => imports.push(...rows),
    finish: () => undeclaredImports({ imports, declared, aliases, allowed }).map(({ file, line, specifier }) =>
      ({ file, line, message: 'Declare ' + packageRoot(specifier) + ' in frontend/package.json.' })),
  };
}

export const dependencyRule = {
  measure: (file, parsed) => moduleReaches(parsed)
    .filter(({ specifier }) => !/^(?:\.|\/|node:)/.test(specifier))
    .map(({ specifier, offset }) => ({ file, specifier, line: parsed.lineOf(offset) })),
  id: 'check:declared-deps', scope: 'repo', whole: true, targets: ['frontend/src', 'frontend/scripts', pkg, config],
  accepts: path => path === pkg || path === config || source(path),
  ready: texts => texts.has(pkg) && texts.has(config), prepare,
};
