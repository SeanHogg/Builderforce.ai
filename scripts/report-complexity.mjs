/** Compare explicitly named source files using the same complexity scorer on both revisions.
 * node scripts/report-complexity.mjs [--base HEAD] [--json] <file> ...
 */
import { readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { git } from './lib/git.mjs';
import { verifiedBase } from './lib/gitBase.mjs';
import { rerunWithTsx } from './lib/rerunWithTsx.mjs';
import { rememberInvokedCwd } from './lib/targetRepo.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cwd = rememberInvokedCwd();
process.env.TSX_TSCONFIG_PATH ??= join(root, 'packages/agent-tools/tsconfig.json');
rerunWithTsx(import.meta.url);
const { complexityReport } = await import('../packages/agent-tools/src/knowledge/codeComplexity.ts');
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { base: { type: 'string' }, json: { type: 'boolean' } },
});
if (!positionals.length) throw new Error('Provide at least one source file.');
const repoGit = (args, options) => git(args, { ...options, cwd: root });
const base = values.base === undefined ? undefined : verifiedBase(values.base, repoGit);

function measure(file) {
  const absolute = resolve(cwd, file);
  const path = relative(root, absolute).split(sep).join('/');
  if (isAbsolute(path) || path.startsWith('../') || path === '..') throw new Error('Expected a file inside the repository.');
  const current = complexityReport(path, readFileSync(absolute, 'utf8'));
  if (!base) return { path, ...current };
  const tracked = repoGit(['--literal-pathspecs', 'ls-tree', '--name-only', '-z', base, '--', path]);
  const previous = tracked ? complexityReport(path, repoGit(['show', base + ':' + path])) : null;
  return { path, previousMax: previous?.max ?? null, previousTotal: previous?.total ?? null, ...current };
}

const rows = positionals.map(measure).sort((a, b) => b.max - a.max);
if (values.json) console.log(JSON.stringify(rows));
else console.table(rows);
