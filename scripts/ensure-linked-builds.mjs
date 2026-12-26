#!/usr/bin/env node
/**
 * Rebuild every linked package whose shipped `dist/` does not match the source it is
 * built from — before a consumer bundles it.
 *
 * WHY: a `link:`ed package like `@seanhogg/builderforce-brain-embedded` is consumed
 * through its `main`/`exports`, which point at `dist/`. Its `prepare` builds that dist
 * on INSTALL, and nothing rebuilds it after. So every change to its source — and to the
 * source of the packages it bundles in (`run-policy`, `agent-tools`, …) — is invisible
 * to the VS Code extension until someone remembers to run its build. Its tests import
 * the source and pass; the VSIX ships the old dist. That is how VSIX 2026.10.97 and
 * 2026.10.98 shipped a run loop from before the analysis budget, the coding role and the
 * hand-off brief existed (VS Code chat #5739: 105 turns on MiniMax Flash, no role on any
 * turn), while every test of those changes was green.
 *
 * A package is BUILT (and so checked) when it has a `build` script and its `main` lives
 * in `dist/`; source-only packages (`exports: ./src/index.ts`) are bundled straight from
 * source and need nothing. The build digest covers source, manifests, lockfiles,
 * and config, including the linked packages that tsup bundles into the output.
 * Linked packages are built before the packages that link them: stale packages are grouped
 * into dependency levels, each level builds concurrently (at most availableParallelism() - 1
 * at a time, output buffered and printed per package), and a level starts only when the one
 * below it has finished (none starts after a level had a failure).
 *
 * A failed build FAILS this script: shipping a stale dist is the bug this exists to stop. So does source that is edited
 * during every one of a bounded number of rebuilds. Several of these may run at once (`lib/linkedBuildRun.mjs`).
 *
 * Usage: `node scripts/ensure-linked-builds.mjs [--include-roots] [--check] [consumerDir ...]` (default: cwd). Pass
 * every consumer of one build in a single run so shared links are walked once. `--check` compares each digest with its
 * stamp WITHOUT building and exits non-zero naming the stale packages (the vitest globalSetup of `clients/vscode`).
 */
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifest } from './linkedPackages.mjs';
import { createInputReader } from './lib/linkedBuildInputs.mjs';
import { planBuilds } from './lib/linkedBuildPlan.mjs';
import { buildStale, builderOf } from './lib/linkedBuildRun.mjs';
import { checkVerdict } from './lib/linkedBuildStamp.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
const includeRoots = process.argv.includes('--include-roots');
const cacheKey = process.argv.includes('--cache-key');
const checkOnly = process.argv.includes('--check');
const dirs = process.argv.slice(2).filter((arg) => !['--include-roots', '--cache-key', '--check'].includes(arg));
const roots = (dirs.length ? dirs : [process.cwd()]).map((dir) => resolve(dir));
const consumers = roots.map((root) => {
  const manifest = readManifest(root);
  if (!manifest) {
    console.error(`[ensure-linked-builds] no package.json at ${root}`);
    process.exit(1);
  }
  return { root, manifest };
});
if (cacheKey) {
  const reader = createInputReader(repo);
  console.log(createHash('sha256').update(consumers.map(({ root, manifest }) => reader.digest(root, manifest)).join('\n')).digest('hex'));
  process.exit(0);
}
const plan = (reader) => planBuilds(consumers, { includeRoots, reader });
if (checkOnly) {
  // Compare, never build: a test run that would import a stale dist must stop and say so.
  const fix = `node scripts/ensure-linked-builds.mjs ${roots.map((root) => relative(repo, root).split(sep).join('/') || '.').join(' ')}`;
  const stale = plan(createInputReader(repo)).flat();
  const builders = await Promise.all(stale.map(async (job) => ({ name: job.name, pid: await builderOf(repo, job) })));
  const building = builders.filter(({ pid }) => pid !== undefined);
  const verdict = checkVerdict(stale.map((job) => job.name), fix, building);
  (verdict.ok ? console.log : console.error)(verdict.message);
  process.exit(verdict.ok ? 0 : 1);
}

const { rebuilt, failed, unsettled } = await buildStale(repo, plan, Math.max(1, availableParallelism() - 1));
if (rebuilt.length) console.log(`[ensure-linked-builds] rebuilt: ${rebuilt.join(', ')}`);
for (const [name, files] of unsettled) {
  console.error(`[ensure-linked-builds] ${name}: its inputs kept changing while it was built: ${files.join(', ')}`);
}
const unusable = [...failed, ...unsettled.keys()];
if (unusable.length) {
  console.error(`[ensure-linked-builds] FAILED to rebuild: ${unusable.join(', ')} — refusing to bundle a stale dist.`);
  process.exit(1);
}
if (!rebuilt.length) console.log('[ensure-linked-builds] every linked dist is current.');
