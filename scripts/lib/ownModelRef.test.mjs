/**
 * The own-model ref guard's rules (`check-own-model-ref.mjs`), pinned. Plain node:test; run by api's
 * `npm run check` (api/scripts/checks.manifest.mjs).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isGoverned, ownModelRefProblems } from './ownModelRef.mjs';

function run(sources) {
  return ownModelRefProblems({ files: Object.keys(sources), read: (rel) => sources[rel] ?? null })
    .map(({ file, line, spelling }) => `${file}:${line} ${spelling}`);
}

test('regression: a quoted prefix constant outside the owner is a finding', () => {
  assert.deepEqual(run({ 'api/src/a.ts': "export const P = 'project_evermind:';\nconst T = \"tenant_model:\";" }), [
    'api/src/a.ts:1 project_evermind:',
    'api/src/a.ts:2 tenant_model:',
  ]);
});

test('regression: a startsWith literal and a regex alternation are findings', () => {
  assert.deepEqual(run({
    'clients/vscode/src/g.ts': [
      'if (m.startsWith(`project_evermind:`)) {}',
      'const re = /^project_evermind:|^tenant_model:/;',
    ].join('\n'),
  }), [
    'clients/vscode/src/g.ts:1 project_evermind:',
    'clients/vscode/src/g.ts:2 project_evermind:',
    'clients/vscode/src/g.ts:2 tenant_model:',
  ]);
});

test('regression: a ref built as a template straight from the bare prefix is a finding (OWN-G012)', () => {
  assert.deepEqual(run({
    'api/src/c.ts': [
      'const ref = `tenant_model:${slug}`;',
      'const v = `project_evermind:${tenantId}:${projectId}`;',
    ].join('\n'),
  }), [
    'api/src/c.ts:1 tenant_model:',
    'api/src/c.ts:2 project_evermind:',
  ]);
});

test('comments, cache-key namespaces and the owner package are not findings', () => {
  assert.deepEqual(run({
    'api/src/b.ts': [
      '// pins `project_evermind:<id>` and `tenant_model:${slug}`',
      "/* a 'tenant_model:' ref */",
      'const k = `project_evermind:head:${t}`;',
      'const v = `${PROJECT_EVERMIND_CACHE_NS}:${tenantId}:${projectId}`;',
    ].join('\n'),
    'packages/model-artifact/src/modelRef.ts': "export const TENANT_MODEL_PREFIX = 'tenant_model:';",
  }), []);
});

test('tests, migrations, i18n and docs are out of scope', () => {
  for (const rel of ['api/src/a.test.ts', 'api/migrations/0300.ts', 'frontend/src/i18n/en.ts', 'docs/x.ts', 'packages/x/dist/i.js']) {
    assert.equal(isGoverned(rel), false, rel);
  }
  assert.equal(isGoverned('api/src/application/llm/gateway.ts'), true);
  assert.equal(isGoverned('README.md'), false);
});
