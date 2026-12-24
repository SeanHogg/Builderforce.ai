/** rememberInvokedCwd's pid stamp: only the recorder or its direct (tsx re-run) child trusts the recorded cwd. `node --test`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { INVOKED_CWD_ENV, INVOKED_CWD_PID_ENV, rememberInvokedCwd } from './targetRepo.mjs';

test('regression: the first run stamps the recorded cwd with its own pid', () => {
  const env = {};
  assert.equal(rememberInvokedCwd(env, '/first', 100, 1), '/first');
  assert.equal(env[INVOKED_CWD_PID_ENV], '100');
});

test('regression: the tsx re-run (a direct child of the recorder) reads the recorded cwd', () => {
  const env = {};
  rememberInvokedCwd(env, '/first', 100, 1);
  env.BUILDERFORCE_TSX = '1';
  assert.equal(rememberInvokedCwd(env, '/code/packages/code', 200, 100), '/first');
  assert.equal(env[INVOKED_CWD_PID_ENV], '100');
});

test('regression: an inherited BUILDERFORCE_TSX=1 with a grandparent\'s cwd never wins — the process records its own', () => {
  const env = { BUILDERFORCE_TSX: '1', [INVOKED_CWD_ENV]: '/parent-session', [INVOKED_CWD_PID_ENV]: '100' };
  assert.equal(rememberInvokedCwd(env, '/nested', 300, 200), '/nested');
  assert.equal(env[INVOKED_CWD_PID_ENV], '300');
});

test('regression: an inherited value with no pid stamp is not trusted', () => {
  const env = { BUILDERFORCE_TSX: '1', [INVOKED_CWD_ENV]: '/unstamped' };
  assert.equal(rememberInvokedCwd(env, '/own', 300, 200), '/own');
});
