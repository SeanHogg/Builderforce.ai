import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { exportMaskedEnv } from './github-env.mjs';

const SECRET = 'eyJ.secret-token.value';

function recorder() {
  const calls = [];
  return {
    calls,
    write: (s) => { calls.push(['write', s]); },
    append: (p, data) => { calls.push(['append', p, data]); },
  };
}

test('regression: the mask line is written before the value is appended to GITHUB_ENV', () => {
  const r = recorder();
  exportMaskedEnv('BF_EDITOR_KEY', SECRET, { envPath: '/env', write: r.write, append: r.append });
  assert.deepEqual(r.calls, [
    ['write', `::add-mask::${SECRET}\n`],
    ['append', '/env', `BF_EDITOR_KEY=${SECRET}\n`],
  ]);
});

test('the default append writes NAME=value to the env file', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'github-env-'));
  try {
    const envPath = path.join(dir, 'env');
    exportMaskedEnv('BF_EDITOR_KEY', SECRET, { envPath, write: () => {} });
    assert.equal(readFileSync(envPath, 'utf8'), `BF_EDITOR_KEY=${SECRET}\n`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('regression: a value with a line break is refused and nothing is written', () => {
  for (const value of [`${SECRET}\nINJECTED=1`, `${SECRET}\r\nINJECTED=1`, `${SECRET}\r`]) {
    const r = recorder();
    assert.throws(() => exportMaskedEnv('BF_EDITOR_KEY', value, { envPath: '/env', write: r.write, append: r.append }));
    assert.deepEqual(r.calls, []);
  }
});

test('regression: an empty envPath is refused without writing anything', () => {
  for (const envPath of ['', undefined]) {
    const r = recorder();
    assert.throws(() => exportMaskedEnv('BF_EDITOR_KEY', SECRET, { envPath, write: r.write, append: r.append }), /GitHub Actions/);
    assert.deepEqual(r.calls, []);
  }
});

test('an invalid name or an empty value is refused without writing anything', () => {
  for (const [name, value] of [['bf_key', SECRET], ['1KEY', SECRET], ['BF KEY', SECRET], ['BF_EDITOR_KEY', '']]) {
    const r = recorder();
    assert.throws(() => exportMaskedEnv(name, value, { envPath: '/env', write: r.write, append: r.append }));
    assert.deepEqual(r.calls, []);
  }
});

test('regression: an error message never contains the value', () => {
  const failures = [
    () => exportMaskedEnv('BF_EDITOR_KEY', `${SECRET}\nX=1`, { envPath: '/env', write: () => {}, append: () => {} }),
    () => exportMaskedEnv('BF_EDITOR_KEY', SECRET, { envPath: '', write: () => {}, append: () => {} }),
    () => exportMaskedEnv('bad name', SECRET, { envPath: '/env', write: () => {}, append: () => {} }),
  ];
  for (const fail of failures) {
    assert.throws(fail, (error) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes(SECRET), `message leaked the value: ${error.message}`);
      return true;
    });
  }
});
