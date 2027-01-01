import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSplits, sha } from './splits.mjs';
import { exercises, lessons } from './lessons.mjs';
import { holdout } from './holdout.mjs';

test('regression: freeze the training and evaluation inputs separately before measuring', () => {
  const files = buildSplits();
  assert.equal(lessons.length, 20);
  assert.equal(exercises.length, 40);
  assert.equal(holdout.length, 30);
  assert.equal(sha(files['train.jsonl']), 'c7b57bfbc8e33970ac0b3a07c3951c5f268e2f5e6516df10f9e34f3a3b5ebcb5');
  assert.equal(sha(files['holdout.jsonl']), '4d09f2e20d614852f5d79c44f87fd9170dca9a6e4cf1a1b81a2a42bd3d036071');
  for (const text of Object.values(files)) {
    for (const line of text.trimEnd().split('\n')) {
      const row = JSON.parse(line);
      assert.deepEqual(Object.keys(row), ['instruction', 'input', 'output']);
      assert.ok(Object.values(row).join('').length <= 1024);
    }
  }
});

test('regression: fail closed on related incidents, repeated fields and absent sources', () => {
  const independent = ['separate', 'distinct', 'different', 'unique'];
  for (let i = 0; i < independent.length; i++) {
    const row = independent.slice();
    row[i] = '   ' + lessons[0][i].toUpperCase() + '.';
    assert.throws(() => buildSplits(lessons, exercises, [row]), /Related|Repeated/);
  }
  assert.throws(() => buildSplits([independent], [], []), /evidence/);
  assert.throws(() => buildSplits([], [], [independent.slice(0, 3)]), /Missing/);
});

test('regression: the manual CPU benchmark allows only measurements and a sealed coding adapter', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/qwen-lifecycle.yml', import.meta.url), 'utf8').replaceAll('\r', '');
  assert.match(workflow, /on:\n  workflow_dispatch:\n    inputs:\n(?:      .+\n)+permissions:\n  contents: read\n/);
  assert.match(workflow, /if: env.BF_CODING_PILOT == 'true' && inputs.recipient != ''/);
  assert.match(workflow, /openssl cms -encrypt -binary -aes-256-gcm -outform DER -out adapter.cms public.pem/);
  assert.match(workflow, /persist-credentials: false/);
  const runner = readFileSync(new URL('run.py', import.meta.url), 'utf8');
  assert.match(runner, /^import subprocess\b/m, 'bf-compare needs subprocess even when bf-install is skipped');
  assert.doesNotMatch(workflow, /secrets\.|pilot\.pem|\.key|results\.cms|id-token:/i);
  const files = workflow.split('          path: |\n')[1]?.split('          if-no-files-found: error')[0];
  assert.deepEqual(files?.trim().split(/\s*\n\s*/), ['optimization.json', 'manifest.json', 'decision.json', 'coding.json', 'adapter.cms'].map(
    name => '${{ runner.temp }}/qwen-run/' + name,
  ));
});
