/**
 * The static runtime import cycles of `api/src`, measured by the repo scan's own `cycle` rule. One component is left: the
 * four schema modules whose tables reference each other. A larger one means a new edge closed a cycle through the
 * application layer. Split the module it runs through; do not raise the number.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { listRepoFiles } from './lib/repoFiles.mjs';
import { rerunWithTsx } from './lib/rerunWithTsx.mjs';

const REPO = resolve(import.meta.dirname, '..');
process.env.TSX_TSCONFIG_PATH ??= join(REPO, 'packages', 'agent-tools', 'tsconfig.json');
rerunWithTsx(import.meta.url);

const LARGEST_COMPONENT = 4;
const { scanTexts } = await import('../packages/agent-tools/src/scan/engine.ts');

const texts = new Map(listRepoFiles(REPO, { pathspecs: ['api/src'], walkRoots: ['api/src'] })
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => [file, readFileSync(join(REPO, file), 'utf8')]));

async function components(snapshot) {
  const findings = await scanTexts(snapshot, 'repo', ['cycle']);
  return findings.map(({ file, message }) => {
    const size = /\bnodes=(\d+)/.exec(message);
    assert.ok(size, `a cycle finding names its size: ${message}`);
    return { file, size: Number(size[1]), message };
  });
}

test('regression: the only static import cycle in api/src is the schema tables that reference each other', async () => {
  assert.ok(texts.size > 1000, `read ${texts.size} files`);
  const found = await components(texts);
  assert.deepEqual(found.filter(({ size }) => size > LARGEST_COMPONENT), []);
  assert.deepEqual(found.filter(({ file }) => !file.startsWith('api/src/infrastructure/database/schema/')), []);
});

test('regression: a module below the dispatcher importing the engine again is reported as a larger cycle', async () => {
  const below = 'api/src/application/runtime/hostDelivery.ts';
  assert.ok(texts.has(below) && texts.has('api/src/application/runtime/cloudAgentEngine.ts'));
  const restored = new Map(texts).set(below, `import { resolveAgentEngine } from './cloudAgentEngine';\n${texts.get(below)}`);
  const larger = (await components(restored)).filter(({ size }) => size > LARGEST_COMPONENT);
  assert.equal(larger.length, 1);
});
