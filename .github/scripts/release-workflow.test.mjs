import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// No YAML parser is installed in the repo root or .github toolchain, so this reads the
// workflow as text: it isolates each top-level job and parses only its `needs:` and `if:`.
const here = path.dirname(fileURLToPath(import.meta.url));
const workflow = readFileSync(path.join(here, '..', 'workflows', 'release.yml'), 'utf8');
const lines = workflow.split(/\r?\n/);

/** Job id -> text of the job, from `  <id>:` to the next two-space-indented key. */
function jobBlocks() {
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

const blocks = jobBlocks();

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

function assertExplicitStatus(id) {
  const conjuncts = conjunctsOf(id);
  assert.ok(conjuncts.includes('!cancelled()'), `${id}: if must have a top-level !cancelled()`);
  const needs = needsOf(id).filter((n) => n !== 'plan');
  assert.ok(needs.length > 0, `${id}: expected needs besides plan`);
  for (const need of needs) {
    assert.ok(conjuncts.includes(`needs.${need}.result == 'success'`), `${id}: if must have a top-level conjunct needs.${need}.result == 'success'`);
  }
}

test('regression: release.yml no longer has the bundled offline-work-acceptance job', () => {
  assert.equal(blocks.has('offline-work-acceptance'), false);
  for (const id of ['offline-rovr-acceptance', 'offline-vsix-acceptance', 'offline-web-acceptance']) {
    assert.ok(blocks.has(id), id);
  }
});

test('regression: publish-extension runs when build-frontend is skipped', () => {
  assertExplicitStatus('publish-extension');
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
