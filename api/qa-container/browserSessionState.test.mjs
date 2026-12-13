/**
 * The one storage-state builder both containers use. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserSessionState, TENANT_KEY, TENANT_TOKEN_KEY, USER_KEY, WEB_TOKEN_KEY } from './browserSessionState.mjs';

const SESSION = { appBaseUrl: 'https://app.example.com/x', webToken: 'w', tenantToken: 't', user: { id: 'u' }, tenant: { id: 'ten' } };

test('regression: both containers sign in with one builder — the app origin only, the SPA keys', () => {
  const state = browserSessionState(SESSION, 100);
  assert.equal(state.origins.length, 1);
  assert.equal(state.origins[0].origin, 'https://app.example.com');
  const ls = Object.fromEntries(state.origins[0].localStorage.map((e) => [e.name, e.value]));
  assert.deepEqual(Object.keys(ls).sort(), [TENANT_KEY, TENANT_TOKEN_KEY, USER_KEY, WEB_TOKEN_KEY].sort());
  assert.equal(state.cookies.length, 2);
});

test('the cookie lifetime is the session ttl, else the caller default', () => {
  const now = Math.floor(Date.now() / 1000);
  assert.ok(Math.abs(browserSessionState({ ...SESSION, ttlSeconds: 30 }, 100).cookies[0].expires - now - 30) <= 2);
  assert.ok(Math.abs(browserSessionState(SESSION, 100).cookies[0].expires - now - 100) <= 2);
});
