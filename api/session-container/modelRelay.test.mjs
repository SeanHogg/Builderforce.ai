/**
 * WC-G019 — the container's model relay: the run's tenant session attached host-side, streamed back, never leaked.
 * Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAT_COMPLETIONS_PATH, gatewayForwardAi, gatewayPlatformFetch } from './modelRelay.mjs';

test('regression: the platform call reads its answer with the injected shared readJsonResponse', async () => {
  const seen = [];
  const response = { ok: true, status: 200 };
  const platformFetch = gatewayPlatformFetch({
    apiBaseUrl: 'https://api.example.com/', tenantToken: 'T',
    fetchImpl: async (url, init) => { seen.push({ url, auth: init.headers.Authorization }); return response; },
    readJsonResponse: async (r) => (r === response ? { read: true } : null),
  });
  assert.deepEqual(await platformFetch({ path: '/api/x' }), { read: true });
  assert.deepEqual(seen, [{ url: 'https://api.example.com/api/x', auth: 'Bearer T' }]);
});

test('a non-JSON platform answer surfaces the reader\'s error, never the token', async () => {
  const platformFetch = gatewayPlatformFetch({
    apiBaseUrl: 'https://api.example.com', tenantToken: 'SECRET',
    fetchImpl: async () => ({ ok: true }),
    readJsonResponse: async () => { throw new Error('The platform answered 200 with a body that is not JSON'); },
  });
  await assert.rejects(() => platformFetch({ path: '/api/x' }), (e) => /not JSON/.test(e.message) && !e.message.includes('SECRET'));
});

const TOKEN = 'TENANT.SESSION.SECRET';
const streamOf = (...chunks) => new ReadableStream({ start(controller) { for (const c of chunks) controller.enqueue(c); controller.close(); } });

test('posts the body to the gateway with the tenant token and streams the answer back', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, body: streamOf(new Uint8Array([1]), new Uint8Array([2])) }; };
  const forward = gatewayForwardAi({ apiBaseUrl: 'https://api.builderforce.ai/', tenantToken: TOKEN, fetchImpl });
  const out = [];
  for await (const chunk of forward({ body: new Uint8Array([9]) }, new AbortController().signal)) out.push(...chunk);
  assert.deepEqual(out, [1, 2]);
  assert.equal(calls[0].url, `https://api.builderforce.ai${CHAT_COMPLETIONS_PATH}`);
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
});

test('a gateway refusal throws its status only, never the token', async () => {
  const fetchImpl = async () => ({ ok: false, status: 402, body: null });
  const forward = gatewayForwardAi({ apiBaseUrl: 'https://api.builderforce.ai', tenantToken: TOKEN, fetchImpl });
  await assert.rejects(async () => { for await (const _ of forward({ body: new Uint8Array() }, new AbortController().signal)); }, (error) => {
    assert.match(error.message, /402/);
    assert.ok(!error.message.includes(TOKEN));
    return true;
  });
});
