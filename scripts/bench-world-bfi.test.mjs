import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./bench-world-bfi-verify.cjs', import.meta.url), 'utf8');
function verify(answers) {
  const report = { code: 0 };
  runInNewContext(source, {
    require: () => ({ readFileSync: () => JSON.stringify(answers) }),
    process: { exit(code) { report.code = code; } },
    console: { log(text) { report.results = JSON.parse(text); } },
  });
  return report;
}

const patch = '{"color":"blue"}';
test('regression: a deadline requires a fresh correct answer strictly before five seconds', () => {
  const answer = { expected: 'green', output: '{"color":"green"}', finish: 'stop', firstContentMs: 800, ms: 4999, deadlineMs: 5000 };
  assert.equal(verify([answer]).code, 0);
  for (const invalid of [{ ms: 5000 }, { firstContentMs: null }, { ms: 799 }, { output: patch }, { finish: 'length' }]) {
    assert.equal(verify([answer, { ...answer, ...invalid }]).code, 1);
  }
});
test('regression: the fixture accepts a complete single-property patch only', () => {
  assert.equal(verify([{ output: patch, finish: 'stop' }]).code, 0);
  assert.equal(verify([]).code, 1);
  assert.equal(verify([{ output: patch, finish: 'length' }]).code, 1);
  for (const output of ['null', 'blue', '{"color":"red"}', '{"color":"blue","extra":1}', '']) {
    assert.equal(verify([{ output, finish: 'stop' }]).code, 1);
  }
});

test('regression: the optional diagnostic never promotes reasoning markup to strict success', () => {
  const result = verify(['', 'private'].map(text => ({ output: '<think>' + text + '</think>' + patch, finish: 'stop' })));
  assert.equal(result.code, 1);
  assert.deepEqual(result.results, [
    { strict: false, emptyThinkRemoved: true }, { strict: false, emptyThinkRemoved: false },
  ]);
});
