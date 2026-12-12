/**
 * WC-G019 — the channel from `POST /workforce/call` to the workforce in the launcher page. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkforceChannel } from './workforceChannel.mjs';

const body = (value) => JSON.stringify(value);

test('regression: with no run attached a workforce call is 409 attached:false, never an invented answer', async () => {
  const channel = createWorkforceChannel();
  assert.deepEqual(await channel.answer(body({ tool: 'runtime.workforce_status', args: {} })), { status: 409, payload: { attached: false } });
});

test('a call reaches the attached workforce and its result is returned untouched', async () => {
  const channel = createWorkforceChannel();
  const seen = [];
  channel.attach(async (tool, args) => { seen.push([tool, args]); return { ok: true, result: { agents: [] } }; });
  const answered = await channel.answer(body({ tool: 'runtime.workforce_assign', args: { agentId: 'a', task: 't' } }));
  assert.deepEqual(answered, { status: 200, payload: { ok: true, result: { agents: [] } } });
  assert.deepEqual(seen, [['runtime.workforce_assign', { agentId: 'a', task: 't' }]]);
});

test('a refusal from the runtime passes through as data (200), not as a transport error', async () => {
  const channel = createWorkforceChannel();
  channel.attach(async () => ({ ok: false, refusal: { code: 'not-launched', detail: 'x' } }));
  const answered = await channel.answer(body({ tool: 'runtime.workforce_status' }));
  assert.equal(answered.status, 200);
  assert.equal(answered.payload.refusal.code, 'not-launched');
});

test('detaching restores 409, and a stale detach does not drop a newer attachment', async () => {
  const channel = createWorkforceChannel();
  const first = channel.attach(async () => ({ ok: true, result: {} }));
  const second = channel.attach(async () => ({ ok: true, result: { n: 2 } }));
  first();
  assert.equal(channel.attached(), true);
  second();
  assert.equal(channel.attached(), false);
  assert.equal((await channel.answer(body({ tool: 'runtime.workforce_status' }))).status, 409);
});

test('only runtime.workforce_* tools are answered, and bad JSON is a 400', async () => {
  const channel = createWorkforceChannel();
  channel.attach(async () => ({ ok: true, result: {} }));
  assert.equal((await channel.answer(body({ tool: 'runtime.run_verify' }))).status, 400);
  assert.equal((await channel.answer('not json')).status, 400);
});

test('a page that throws is a 502 whose detail says why', async () => {
  const channel = createWorkforceChannel();
  channel.attach(async () => { throw new Error('page closed'); });
  const answered = await channel.answer(body({ tool: 'runtime.workforce_status' }));
  assert.equal(answered.status, 502);
  assert.match(answered.payload.detail, /page closed/);
});
