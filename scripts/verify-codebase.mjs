// Local checks only. No live model traffic.
import { spawnSync } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'bf-verify-'));
console.log(out);
const results = [];
function check(name, args, project = '.') {
  const fd = openSync(join(out, name + '.log'), 'w');
  const start = Date.now();
  const run = spawnSync(process.execPath, args, {
    cwd: join(root, project), stdio: ['ignore', fd, fd], windowsHide: true,
    env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=16384', RUN_LIVE_SCAN: '', BF_CHANGE_REVIEW: join(out, 'changes.json') },
  });
  closeSync(fd);
  const result = { name, exit: run.status, error: run.error?.message ?? run.signal, ms: Date.now() - start };
  results.push(result);
  console.log(result);
  if (run.status !== 0) process.exitCode = 1;
  writeFileSync(join(out, 'checks.json'), JSON.stringify(results, null, 2));
}

// The manifests own layer, dependency, repository, policy and anti-pattern checks.
check('manifest-keys', ['scripts/check-manifest-keys.mjs']);
for (const project of ['api', 'frontend']) {
  check(project, ['../scripts/run-checks.mjs', 'scripts/checks.manifest.mjs'], project);
}
check('slow-guards', ['../scripts/run-checks.mjs', 'scripts/checks.ci.manifest.mjs'], 'api');
check('local-http', ['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=2',
  'src/presentation/middleware/cors.test.ts', 'src/presentation/routes/tenantRoutes.security.test.ts',
  'src/presentation/routes/replaySiteKey.security.test.ts', 'src/application/security/WebSecurityScanner.test.ts'], 'api');
check('review-repair', ['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=2',
  'src/application/runtime/codeHealthRepair.test.ts', 'src/application/runtime/cloudCodeHealth.test.ts'], 'api');
check('static', ['scripts/scan-codebase.mjs', '--out', out]);
if (results.at(-1).exit === 0) {
  const coverage = JSON.parse(readFileSync(join(out, 'coverage.json'), 'utf8'));
  console.table(coverage.dimensions.map(({id, verdict, findings, rules}) => ({id, verdict, findings, rules: rules.length})));
  console.log('Additional analyzers outside this scan:', coverage.additionalAnalyzers);
}
console.log('See summary.md for exclusions. HTTP coverage is limited to local route tests. No deployed DAST or ISO certification.');
