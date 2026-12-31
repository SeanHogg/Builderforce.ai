import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { shouldStage } from './npm-stage-retry.mjs';
import { failedJobs } from './check-run.mjs';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// No YAML parser is installed in the repo root or .github toolchain, so this reads the
// workflow as text: it isolates each top-level job and parses only its `needs:` and `if:`.
const here = path.dirname(fileURLToPath(import.meta.url));
const workflow = readFileSync(path.join(here, '..', 'workflows', 'release.yml'), 'utf8');

/** Job id -> text of the job, from `  <id>:` to the next two-space-indented key. */
function jobBlocks(text) {
  const lines = text.split(/\r?\n/);
  const jobsAt = lines.findIndex((l) => l === 'jobs:');
  assert.notEqual(jobsAt, -1, 'jobs: not found');
  const blocks = new Map();
  let id = null;
  let body = [];
  const flush = () => { if (id) blocks.set(id, body.join('\n')); };
  for (let i = jobsAt + 1; i < lines.length; i++) {
    const m = lines[i].match(/^ {2}([A-Za-z0-9_-]+):\s*$/);
    if (m) { flush(); id = m[1]; body = []; } else if (id) body.push(lines[i]);
  }
  flush();
  return blocks;
}

const blocks = jobBlocks(workflow);

function jobBlock(id) {
  const block = blocks.get(id);
  assert.ok(block !== undefined, `job ${id} not found`);
  return block;
}

/** Direct `needs` of a job (none when it has no `needs:` key). */
function needsOf(id) {
  const block = jobBlock(id);
  const m = block.match(/^ {4}needs:\s*(?:\[([^\]]*)\]|(\S+))\s*$/m);
  if (!m) {
    assert.ok(!/^ {4}needs:/m.test(block), `${id}: unsupported needs: form (use an inline list or a scalar)`);
    return [];
  }
  return (m[1] ?? m[2]).split(',').map((s) => s.trim()).filter(Boolean);
}

function transitiveNeeds(id) {
  const seen = new Set();
  const walk = (job) => {
    for (const need of needsOf(job)) {
      if (!seen.has(need)) { seen.add(need); walk(need); }
    }
  };
  walk(id);
  return seen;
}

/** The `if:` expression of a job: single-line or folded `>-` scalar. */
function ifOf(id) {
  const m = jobBlock(id).match(/^ {4}if:\s*(>-?)?[ \t]*(.*(?:\n {6}.*)*)/m);
  assert.ok(m, `${id}: if not found`);
  return m[2].replace(/\s+/g, ' ');
}

/** Top-level `&&` conjuncts of a job's `if:` (`${{ }}` stripped; parenthesised groups stay whole). */
function conjunctsOf(id) {
  const expr = ifOf(id).trim().replace(/^\$\{\{\s*/, '').replace(/\s*\}\}$/, '');
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    if (expr[i] === '(') depth++;
    else if (expr[i] === ')') depth--;
    else if (depth === 0 && expr.startsWith('&&', i)) { parts.push(expr.slice(start, i).trim()); start = i + 2; i++; }
  }
  parts.push(expr.slice(start).trim());
  return parts;
}

/**
 * Every direct need of the job is checked by its own result. `planned` names the needs the plan may leave out (need → plan output):
 * such a need must pass whenever it was planned, so its one accepted check is success, or that output being 'false'.
 */
function assertExplicitStatus(id, planned = {}) {
  const conjuncts = conjunctsOf(id);
  assert.ok(conjuncts.includes('!cancelled()'), `${id}: if must have a top-level !cancelled()`);
  const needs = needsOf(id).filter((n) => n !== 'plan');
  assert.ok(needs.length > 0, `${id}: expected needs besides plan`);
  for (const need of needs) {
    const passed = `needs.${need}.result == 'success'`;
    const check = planned[need] ? `(${passed} || needs.plan.outputs.${planned[need]} == 'false')` : passed;
    assert.ok(conjuncts.includes(check), `${id}: if must have a top-level conjunct ${check}`);
  }
}

test('regression: release.yml no longer has the bundled offline-work-acceptance job', () => {
  assert.equal(blocks.has('offline-work-acceptance'), false);
  for (const id of ['offline-rovr-acceptance', 'offline-vsix-acceptance', 'offline-web-acceptance']) {
    assert.ok(blocks.has(id), id);
  }
});

test('regression: publish-extension runs when build-frontend is skipped', () => {
  assertExplicitStatus('publish-extension', { 'verify-kernel': 'kernel' });
});

test('regression: a red kernel suite stops the VSIX publish, as it stops the deploys', () => {
  for (const id of ['publish-extension', 'deploy-api', 'deploy-frontend']) {
    assert.ok(needsOf(id).includes('verify-kernel'), id);
    assert.ok(conjunctsOf(id).includes("(needs.verify-kernel.result == 'success' || needs.plan.outputs.kernel == 'false')"), id);
  }
});

test('regression: kernel tests install the SDK dependencies of the source-linked workspace MCP server', () => {
  const block = jobBlock('verify-kernel');
  const filters = /filters: >-\n((?: {12}[^\n]+\n)+)/.exec(block)?.[1].trim().split(/\s+/);
  assert.ok(filters?.includes('packages/builderforce-mcp'));
});

test('regression: the kernel leg typechecks the packages whose tests vitest runs untyped', () => {
  const block = jobBlock('verify-kernel');
  const matrix = /package: \[([^\]]+)\]/.exec(block)?.[1].split(', ');
  // Run Delta moved to agent-tools/src/run-delta and is checked by that package's compiler leg.
  for (const name of ['agent-run', 'agent-tools']) assert.ok(matrix?.includes(name));
  assert.ok(block.includes('tsc --noEmit -p ../${{ matrix.package }}/tsconfig.json'));
});

test('regression: publish-extension does not depend on the frontend build', () => {
  const deps = transitiveNeeds('publish-extension');
  assert.ok(deps.has('offline-vsix-acceptance'));
  for (const forbidden of ['build-frontend', 'offline-web-acceptance', 'package-rovr', 'offline-rovr-acceptance']) {
    assert.equal(deps.has(forbidden), false, `publish-extension must not need ${forbidden}`);
  }
});

test('regression: deploy-frontend does not depend on the VSIX package', () => {
  const deps = transitiveNeeds('deploy-frontend');
  assert.ok(deps.has('offline-web-acceptance'));
  assert.ok(deps.has('offline-rovr-acceptance'));
  for (const forbidden of ['package-extension', 'offline-vsix-acceptance']) {
    assert.equal(deps.has(forbidden), false, `deploy-frontend must not need ${forbidden}`);
  }
});

test('regression: deploy-frontend checks each acceptance result explicitly', () => {
  const conjuncts = conjunctsOf('deploy-frontend');
  for (const id of ['offline-web-acceptance', 'offline-rovr-acceptance']) {
    assert.ok(needsOf('deploy-frontend').includes(id), id);
    assert.ok(conjuncts.includes(`needs.${id}.result == 'success'`), id);
  }
});

test('regression: each offline acceptance job gates on its own artifact result', () => {
  for (const id of ['offline-rovr-acceptance', 'offline-vsix-acceptance', 'offline-web-acceptance']) {
    assertExplicitStatus(id);
  }
  assert.deepEqual(needsOf('offline-rovr-acceptance'), ['plan', 'package-rovr']);
  assert.ok(conjunctsOf('offline-rovr-acceptance').includes("needs.plan.outputs.frontend == 'true'"));
  assert.equal(ifOf('offline-rovr-acceptance').includes("outputs.extension"), false, 'Rovr gates only the web deploy');
  assert.deepEqual(needsOf('offline-vsix-acceptance'), ['plan', 'package-extension']);
  assert.deepEqual(needsOf('offline-web-acceptance'), ['plan', 'build-frontend']);
});

// ── The single root pnpm workspace (2026-12-16): every job installs through ONE composite. ──

const githubDir = path.join(here, '..');
const INSTALLING_FILES = [
  'workflows/release.yml', 'workflows/agent-release.yml', 'workflows/pipeline-bench.yml', 'workflows/qa-e2e.yml',
  'workflows/run-delta-reproducibility.yml', 'workflows/webcontainer-manifest.yml',
  'actions/prepare-brain/action.yml', 'actions/offline-acceptance-setup/action.yml', 'actions/preview-test-hosts/action.yml',
];
const readGithub = (file) => readFileSync(path.join(githubDir, file), 'utf8').replace(/\r\n/g, '\n');
/** The file's lines that are not YAML comments. */
const codeLines = (text) => text.split(/\r?\n/).filter((line) => !/^\s*#/.test(line));

test('regression: no workflow or composite installs outside .github/actions/pnpm-install', () => {
  for (const file of INSTALLING_FILES) {
    for (const line of codeLines(readGithub(file))) {
      assert.doesNotMatch(line, /pnpm (?:--dir \S+ )?install\b|pnpm i\b/, `${file}: ${line.trim()}`);
      assert.doesNotMatch(line, /\bnpm ci\b/, `${file}: ${line.trim()}`);
      assert.doesNotMatch(line, /\bnpm install\b(?! --global)/, `${file}: ${line.trim()}`);
    }
  }
});

test('regression: the install composite runs ONE frozen root install with a {dir}... filter per project', () => {
  const action = readGithub('actions/pnpm-install/action.yml');
  assert.match(action, /args=\(install --frozen-lockfile\)/);
  assert.match(action, /--filter "\{\.\/\$\{dir#\.\/\}\}\.\.\."/);
  assert.match(action, /working-directory: \$\{\{ github\.workspace \}\}/);
  assert.match(action, /uses: \.\/\.github\/actions\/pnpm-store-cache/);
});

test('regression: no workflow names a per-project lockfile', () => {
  for (const file of [...INSTALLING_FILES, 'actions/pnpm-store-cache/action.yml', 'actions/preview-dotnet-bundle/action.yml']) {
    for (const line of codeLines(readGithub(file))) {
      assert.doesNotMatch(line, /[\w-]+\/(?:[\w-]+\/)*pnpm-lock\.yaml/, `${file}: ${line.trim()}`);
      assert.doesNotMatch(line, /package-lock\.json/, `${file}: ${line.trim()}`);
    }
  }
  assert.match(readGithub('actions/pnpm-store-cache/action.yml'), /hashFiles\('pnpm-lock\.yaml'\)/);
  assert.match(jobBlock('build-frontend'), /next-cache-\$\{\{ runner\.os \}\}-\$\{\{ hashFiles\('pnpm-lock\.yaml'\) \}\}/);
});

test('regression: the docs build installs docs-site through the workspace, with no npm cache', () => {
  const help = jobBlock('deploy-help');
  assert.match(help, /uses: \.\/\.github\/actions\/pnpm-install\n\s+with:\n\s+filters: docs-site/);
  assert.match(help, /run: pnpm --dir docs-site run build/);
  assert.doesNotMatch(help, /cache: npm|cache-dependency-path/);
});

test('regression: the VSIX is still packaged without dependencies', () => {
  assert.match(jobBlock('package-extension'), /vsce package --no-dependencies/);
  assert.match(jobBlock('package-extension'), /importer: clients\/vscode/);
});

test('regression: the plan job runs the single-workspace guard', () => {
  assert.match(jobBlock('plan'), /run: node scripts\/check-single-workspace\.mjs/);
});

test('regression: the plan job runs the licence guard, for every change and before any publish', () => {
  assert.match(jobBlock('plan'), /run: node scripts\/check-license-files\.mjs/);
});

test('regression: jobs whose Brain dist comes from prepare-brain install with --ignore-scripts first', () => {
  for (const id of ['prepare-brain', 'verify-extension', 'package-extension', 'package-rovr', 'verify-frontend', 'build-frontend']) {
    const block = jobBlock(id);
    const install = block.indexOf('uses: ./.github/actions/pnpm-install');
    const brain = block.indexOf('uses: ./.github/actions/prepare-brain');
    assert.ok(install !== -1 && brain !== -1 && install < brain, `${id}: install, then prepare-brain`);
    assert.match(block.slice(install, brain), /ignore-scripts: 'true'/, id);
  }
  for (const file of ['workflows/pipeline-bench.yml', 'workflows/run-delta-reproducibility.yml']) {
    const text = readGithub(file);
    const install = text.indexOf('uses: ./.github/actions/pnpm-install');
    const brain = text.indexOf('uses: ./.github/actions/prepare-brain');
    assert.ok(install !== -1 && brain !== -1 && install < brain, `${file}: install, then prepare-brain`);
    assert.match(text.slice(install, brain), /ignore-scripts: 'true'/, file);
  }
});

test('regression: an unfiltered whole-workspace install must be asked for explicitly', () => {
  const action = readGithub('actions/pnpm-install/action.yml');
  assert.match(action, /\n  all:\n/);
  // regression: the bash-escaped backticks are what the action holds (2026-12-16)
  assert.match(action, /neither \\`filters\\` nor \\`all: 'true'\\`/);
  for (const file of INSTALLING_FILES) {
    const text = readGithub(file);
    for (const [at] of [...text.matchAll(/uses: \.\/\.github\/actions\/pnpm-install/g)].map((m) => [m.index])) {
      const step = text.slice(at, at + 600).split(/\n\s*- (?:uses|name|run|if|id):/)[0];
      assert.match(step, /filters:|all: 'true'/, `${file}: a pnpm-install step names its filters or asks for all`);
    }
  }
});

test('regression: store-cache scopes are per filter set', () => {
  assert.match(jobBlock('verify-kernel'), /cache-scope: verify-kernel-\$\{\{ matrix\.package \}\}/);
  assert.match(jobBlock('verify-frontend'), /cache-scope: verify-frontend/);
  assert.match(jobBlock('build-frontend'), /cache-scope: build-frontend/);
});

test('regression: pipeline-bench rebuilds the allowed native dependencies its scriptless install skipped, by name', () => {
  const text = readGithub('workflows/pipeline-bench.yml');
  const brain = text.indexOf('uses: ./.github/actions/prepare-brain');
  const rebuild = text.indexOf(' rebuild "${built[@]}"');
  assert.ok(brain !== -1 && rebuild > brain, 'the native rebuild runs after prepare-brain');
  assert.match(text, /readWorkspaceConfig\('\.'\)\.onlyBuiltDependencies/, 'the names come from pnpm-workspace.yaml');
  assert.match(text, /--filter "\{\.\/agent-runtime\}\.\.\." --filter "\{\.\/api\}\.\.\." rebuild/);
});

test('regression: only Agent Tools gets a larger declaration heap for its package tests', () => {
  const step = jobBlock('package-npm').split('- name: Type-check and test')[1].split('- name:')[0];
  assert.ok(step.includes("NODE_OPTIONS: ${{ matrix.package == '@seanhogg/builderforce-agent-tools' && '--max-old-space-size=6144' || '' }}"));
  assert.ok(step.includes('"npm run type-check" "npm test"'));
});

test('regression: publish the Insights archive whose README, licence and pinned replay notices passed inspection', () => {
  const block = jobBlock('package-npm');
  const check = block.slice(block.indexOf('if: matrix.package == \'@seanhogg/builderforce-insights\''), block.indexOf('- name: Publish if the version is new'));
  assert.match(check, /id: insights[\s\S]*set -euo pipefail[\s\S]*npm run build\s+npm run size\s+[\s\S]*npm pack --ignore-scripts/);
  assert.match(check, /import \{ NOTICES_KEY \} from '\.\/scripts\/license-banner\.mjs'/);
  for (const [file, expected] of [
    ['package/README.md', 'README.md'],
    ['package/LICENSE', '"$GITHUB_WORKSPACE/LICENSE"'],
    ['package/THIRD_PARTY_NOTICES', 'THIRD_PARTY_NOTICES'],
    ['"package/dist/assets/$key"', 'THIRD_PARTY_NOTICES'],
  ]) {
    assert.ok(check.includes(`tar -xOzf "$archive" ${file} | cmp - ${expected}`), file);
  }
  assert.ok(check.includes('echo "archive=$archive" >> "$GITHUB_OUTPUT"'));
  assert.ok(block.includes('INSIGHTS_ARCHIVE: ${{ steps.insights.outputs.archive }}'));
  assert.match(block, /test -s "\$INSIGHTS_ARCHIVE"\s+args\+=\("\$INSIGHTS_ARCHIVE"\)[\s\S]*npm-publish-if-new\.sh" "\$PACKAGE_NAME" "\$\{args\[@\]\}"/);
  assert.match(jobBlock('publish-cdn'), /npm run build\s+npm run size[\s\S]*cdn-publish\.sh/);
});

test('regression: the agent-runtime jobs install its ui and extensions from ONE filter set', () => {
  const text = readGithub('workflows/agent-release.yml');
  // pnpm 10 matches `{./agent-runtime}` against that one directory; only the `/**` glob takes ui and extensions/*.
  assert.match(text, /^ {2}AGENT_RUNTIME_FILTERS: agent-runtime\/\*\*$/m);
  const installs = [...text.matchAll(/uses: \.\/\.github\/actions\/pnpm-install/g)];
  assert.ok(installs.length >= 2, 'both agent-runtime jobs install');
  for (const { index } of installs) {
    assert.match(text.slice(index, index + 300), /filters: \$\{\{ env\.AGENT_RUNTIME_FILTERS \}\}/);
  }
  assert.match(text, /pnpm --config\.ignore-scripts=true pack/, 'pnpm pack rewrites workspace:* specifiers');
});

test('regression: the agent CLI licence check sees the installed tree and blocks packing', () => {
  const job = jobBlocks(readGithub('workflows/agent-release.yml')).get('package-agents');
  const code = codeLines(job).join('\n');
  const installed = code.indexOf('uses: ./.github/actions/pnpm-install');
  const check = code.indexOf('run: node "$GITHUB_WORKSPACE/scripts/check-copyleft-deps.mjs" agent-runtime');
  const pack = code.indexOf('pnpm --config.ignore-scripts=true pack');
  assert.ok(installed !== -1 && installed < check && check < pack);
  assert.doesNotMatch(code, /continue-on-error:\s*true/);
});

test('regression: only the job that publishes the agent CLI can publish, and it publishes the file that was tried', () => {
  const text = readGithub('workflows/agent-release.yml');
  const jobs = jobBlocks(text);
  // A comment may name them; a line of YAML may not.
  const code = (block) => codeLines(block).join('\n');
  assert.doesNotMatch(code(text.slice(0, text.indexOf('\njobs:\n'))), /id-token/);
  for (const [id, block] of jobs) {
    if (id !== 'publish-agents') assert.doesNotMatch(code(block), /id-token|secrets\.|npm publish|npm-publish/, id);
  }
  const publish = code(jobs.get('publish-agents'));
  assert.match(publish, /^ {4}needs: \[package-agents, try-agents\]$/m);
  assert.match(publish, /^ {4}if: inputs\.publish$/m);
  assert.match(publish, /^ {6}id-token: write$/m);
  assert.match(publish, /AGENT_TARBALL: \$\{\{ steps\.tarball\.outputs\.path \}\}/);
  const tried = code(jobs.get('try-agents'));
  assert.match(tried, /^ {4}permissions:\n {6}contents: read\n {4}\S/m);
  assert.match(tried, /os: \[ubuntu-latest, windows-latest\]/);
  for (const block of [publish, tried]) {
    assert.match(block, /uses: \.\/\.github\/actions\/verified-artifact\n[\s\S]*?sha256: \$\{\{ needs\.package-agents\.outputs\.sha256 \}\}/);
  }
});

test('post-deploy QA propagates Playwright failures independently of Release', () => {
  const qa = readGithub('workflows/qa-e2e.yml');
  assert.match(qa, /^  workflow_run:/m);
  assert.match(qa, /^ +run: xvfb-run -a pnpm test\s*$/m);
  assert.doesNotMatch(qa, /^\s*continue-on-error:\s*(?!false\b)\S/m);
});

test('regression: the live QA tests still run when packaging the extension fails, and only then', () => {
  const qa = readGithub('workflows/qa-e2e.yml');
  // Packaging was tried, so every setup step before it passed.
  assert.match(qa, /id: browser\n +if: \$\{\{ !cancelled\(\) && steps\.vsix\.outcome != 'skipped' \}\}/);
  assert.match(qa, /id: pull\n +if: \$\{\{ !cancelled\(\) && steps\.browser\.outcome == 'success' \}\}/);
  assert.match(qa, /id: playwright\n +if: \$\{\{ !cancelled\(\) && steps\.pull\.outcome == 'success' \}\}/);
});

test('successful and skipped jobs do not count as failures', () => {
  assert.deepEqual(failedJobs({ jobs: [{ conclusion: 'success' }, { conclusion: 'skipped' }] }), []);
});

const captures = path.join(here, 'masked-runs');
for (const file of readdirSync(captures).filter(name => name.endsWith('.json'))) {
  test('detect jobs hidden by a successful workflow in ' + file, () => {
    const run = JSON.parse(readFileSync(path.join(captures, file), 'utf8'));
    assert.equal(run.conclusion, 'success');
    assert.ok(run.expectedFailures.length > 0);
    assert.deepEqual(failedJobs(run).map(job => job.name), run.expectedFailures);
  });
}

test('regression: every kernel package is tested and compiled, including standalone bench tests', () => {
  const block = jobBlock('verify-kernel');
  assert.match(block, /package: \[.*\bpipeline-bench\b.*\]/);
  assert.match(block, /- run: pnpm run test/);
  assert.match(block, /- run: pnpm --dir \.\.\/agent-tools exec tsc --noEmit -p \.\.\/\$\{\{ matrix\.package \}\}\/tsconfig\.json/);
});

test('regression: only the first agent tools PUT can retry E404 via maintainer staging', () => {
  const name = '@seanhogg/builderforce-agent-tools';
  const denied = 'npm error code E404\nnpm error 404 Not Found - PUT https://registry.npmjs.org/@seanhogg%2fbuilderforce-agent-tools - Not found';
  assert.equal(shouldStage(name, '', denied), true);
  assert.equal(shouldStage(name, '2026.10.26', denied), false);
  assert.equal(shouldStage('@seanhogg/other', '', denied), false);
  assert.equal(shouldStage(name, '', denied.replace('PUT', 'GET')), false);
  assert.equal(shouldStage(name, '', denied.replace('agent-tools', 'sdk')), false);
  assert.equal(shouldStage(name, '', 'npm error code E403'), false);
  assert.equal(shouldStage('@seanhogg/other', '1.0.0', 'OIDC permission denied for this action'), true);
  const helper = readFileSync(path.join(here, 'npm-publish-if-new.sh'), 'utf8');
  assert.match(helper, /STAGE_ON_OIDC_DENIAL[^\n]+&&\s+node [^\n]+npm-stage-retry\.mjs/);
});
