/**
 * AUTH-G025 — the self-test browser state. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBaseUrlFor, selfTestState, selfTestStateFor, TENANT_KEY, TENANT_TOKEN_KEY, unauthenticatedRunRefusal, USER_KEY, WEB_TOKEN_KEY } from './selfTestState.mjs';

const RUNNER_TOKEN = 'RUNNER.TOKEN.SECRET';
const SELF_TEST = {
  webToken: 'web.session.token',
  tenantToken: 'tenant.session.token',
  user: { id: 'u-qa', email: 'qa-agent-t7@qa-agent.invalid' },
  tenant: { id: 7, name: 'Acme' },
  appBaseUrl: 'https://builderforce.ai',
};

test('writes the exact keys the SPA reads, for the app origin only', () => {
  const state = selfTestState(SELF_TEST);
  assert.equal(state.origins.length, 1);
  assert.equal(state.origins[0].origin, 'https://builderforce.ai');
  const ls = Object.fromEntries(state.origins[0].localStorage.map((e) => [e.name, e.value]));
  assert.equal(ls[WEB_TOKEN_KEY], SELF_TEST.webToken);
  assert.equal(ls[TENANT_TOKEN_KEY], SELF_TEST.tenantToken);
  assert.deepEqual(JSON.parse(ls[USER_KEY]), SELF_TEST.user);
  assert.deepEqual(JSON.parse(ls[TENANT_KEY]), SELF_TEST.tenant);
  for (const c of state.cookies) assert.equal(c.domain, 'builderforce.ai');
});

test('regression: the runner capability token never reaches browser state', () => {
  const serialized = JSON.stringify(selfTestState(SELF_TEST));
  assert.equal(serialized.includes(RUNNER_TOKEN), false);
  // The builder takes the selfTest object alone — the runner token has no way in.
  assert.equal(selfTestState.length, 1);
});

test('regression: no selfTest in the bundle means NO storage state (unauthenticated), not a token', () => {
  assert.equal(selfTestStateFor({ credential: null, selfTest: null }), undefined);
  assert.equal(selfTestStateFor({}), undefined);
  assert.ok(selfTestStateFor({ selfTest: SELF_TEST }));
});

test('regression: a resumed self-test (no credential, no selfTest, no target) is refused, not run unauthenticated', () => {
  assert.match(unauthenticatedRunRefusal({ credential: null, selfTest: null, target: null }), /session was not issued/);
  assert.match(unauthenticatedRunRefusal({}), /session was not issued/);
  assert.equal(unauthenticatedRunRefusal({ credential: null, selfTest: SELF_TEST, target: null }), null);
  assert.equal(unauthenticatedRunRefusal({ credential: { id: 'c1' }, selfTest: null, target: null }), null);
  assert.equal(unauthenticatedRunRefusal({ credential: null, selfTest: null, target: { baseUrl: 'https://customer.test' } }), null);
});

test('regression: the cookies expire with the session TTL the API passed, not a private constant', () => {
  const now = Math.floor(Date.now() / 1000);
  const ttl = (selfTest) => selfTestState(selfTest).cookies[0].expires - now;
  assert.ok(Math.abs(ttl({ ...SELF_TEST, ttlSeconds: 5400 }) - 5400) <= 2);
  assert.ok(Math.abs(ttl({ ...SELF_TEST, ttlSeconds: 600 }) - 600) <= 2);
  assert.ok(Math.abs(ttl(SELF_TEST) - 5400) <= 2); // no ttlSeconds: the 90 minute default
});

test('a self-test drives the app origin; a project run drives its target', () => {
  assert.equal(runBaseUrlFor({ selfTest: SELF_TEST, target: null }, 'https://api.builderforce.ai'), 'https://builderforce.ai');
  assert.equal(runBaseUrlFor({ selfTest: null, target: { baseUrl: 'https://customer.test/' } }, 'https://api.builderforce.ai'), 'https://customer.test');
});
