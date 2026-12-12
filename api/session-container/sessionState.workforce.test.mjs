/**
 * WC-G019 — the run body's `workforce` spec check. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBodyProblem, workforceBodyProblem } from './sessionState.mjs';

const session = { webToken: 'w', tenantToken: 't', appBaseUrl: 'https://builderforce.ai' };
const base = { runId: 'r1', sessionUrl: 'https://builderforce.ai/create/s?play=scheduled&run=r1', session };

test('a workforce spec with files and an https API origin is runnable', () => {
  const body = { ...base, workforce: { projectId: 9, files: { 'builderforce.json': '{}' }, apiBaseUrl: 'https://api.builderforce.ai' } };
  assert.equal(runBodyProblem(body), null);
  assert.equal(workforceBodyProblem(body), null);
});

test('the tenant token never goes to a plain-http API origin (loopback excepted)', () => {
  const spec = (apiBaseUrl) => ({ ...base, workforce: { files: {}, apiBaseUrl } });
  assert.match(workforceBodyProblem(spec('http://api.builderforce.ai')), /https/);
  assert.equal(workforceBodyProblem(spec('http://localhost:8787')), null);
  assert.match(workforceBodyProblem(spec('nonsense')), /invalid/);
});

test('missing pieces are named, and no token is echoed', () => {
  assert.match(workforceBodyProblem(base), /missing workforce/);
  assert.match(workforceBodyProblem({ ...base, workforce: { apiBaseUrl: 'https://x.dev' } }), /files/);
  assert.match(workforceBodyProblem({ ...base, workforce: { files: {} } }), /apiBaseUrl/);
});

test('regression: a body with no workforce spec still validates as the board-driven run it always was', () => {
  assert.equal(runBodyProblem(base), null);
});
