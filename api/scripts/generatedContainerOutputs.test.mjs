/**
 * Generated container bundles are produced by install/CI/deploy, never committed.
 * Plain node:test (run by checks.manifest.mjs).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { OUTPUTS as CONTAINER_OUTPUTS } from './gen-container-shared.mjs';
import { OUTPUTS as SANDBOX_OUTPUTS } from './gen-sandbox-core-source.mjs';

const API_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => readFileSync(join(API_ROOT, ...parts), 'utf8');
const pkg = JSON.parse(read('package.json'));

test('regression: every generated container output is gitignored', () => {
  const ignored = new Set(
    read('.gitignore').split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#')),
  );
  const outputs = [...CONTAINER_OUTPUTS, ...SANDBOX_OUTPUTS];
  assert.equal(outputs.length, 4);
  for (const out of outputs) {
    const rel = relative(API_ROOT, out).replace(/\\/g, '/');
    assert.ok(ignored.has(rel), `${rel} is generated but not listed in api/.gitignore`);
  }
});

test('regression: prepare installs hooks then runs both generators', () => {
  assert.equal(pkg.scripts.prepare, 'node scripts/prepare.mjs');
  const prepare = read('scripts', 'prepare.mjs');
  assert.match(prepare, /gen-container-shared\.mjs/);
  assert.match(prepare, /gen-sandbox-core-source\.mjs/);
  assert.ok(prepare.indexOf('gen-container-shared.mjs') < prepare.indexOf('gen-sandbox-core-source.mjs'));
});

test('regression: deploy:worker, typecheck and test generate the container bundles first', () => {
  assert.match(pkg.scripts['gen:container'], /gen-container-shared\.mjs.*gen-sandbox-core-source\.mjs/);
  assert.match(pkg.scripts['deploy:worker'], /npm run gen:container.*wrangler deploy/);
  assert.equal(pkg.scripts['pretype-check'], 'npm run gen:container');
  assert.match(pkg.scripts.pretest, /^npm run gen:container/);
});

test('regression: Dockerfile.api installs without scripts and generates the container bundles', () => {
  const dockerfile = readFileSync(join(API_ROOT, '..', 'Dockerfile.api'), 'utf8');
  assert.match(dockerfile, /pnpm install[^\n]*--ignore-scripts/);
  assert.match(dockerfile, /RUN npm run gen:container/);
  // regression: single root pnpm workspace (2026-12-16) — the image installs the ONE workspace from the repo root, so
  // the whole repo (api, packages/code/src, packages/tool-output-policy/src, …) is copied before the filtered install,
  // which is before the container bundles are generated.
  assert.ok(dockerfile.indexOf('COPY . .') !== -1);
  assert.ok(dockerfile.indexOf('COPY . .') < dockerfile.indexOf('RUN npm run gen:container'));
  assert.match(dockerfile, /pnpm install --offline --frozen-lockfile --ignore-scripts --filter "\{\.\/api\}\.\.\."/);
  assert.doesNotMatch(dockerfile, /api\/pnpm-lock\.yaml/);
});

test('regression: no --check drift guard remains for generated outputs', () => {
  for (const name of ['check:container-shared', 'check:sandbox-core']) {
    assert.equal(pkg.scripts[name], undefined, `${name} must not exist`);
  }
});
