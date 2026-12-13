/**
 * WC-G019 — the cloud workforce talks in the session chat without a tab. Plain `node --test`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BATCH_SIZE, CHAT_I18N_KEYS, chatRowOf, createChatPublisher, startChatFlush, timelineMessageOf } from './chatPublisher.mjs';

const TOKEN = 'TENANT.SECRET';
const ASSIGNED = { id: 'workforce:w1:1:100', kind: 'assignment', agentId: 'writer', task: 'Draft the post', authorRef: 'manifest:writer' };
const REPORT = { id: 'workforce:w1:2:200', kind: 'report', agentId: 'writer', output: 'Done: 3 drafts', authorRef: 'manifest:writer' };

const okFetch = () => {
  const calls = [];
  return { calls, fetchImpl: async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return { ok: true, status: 201 }; } };
};

test('regression: a cloud workforce message posts to the session chat without a tab', async () => {
  const { calls, fetchImpl } = okFetch();
  const publisher = createChatPublisher({ apiBaseUrl: 'https://api.builderforce.ai/', sessionId: 's-1', tenantToken: TOKEN, fetchImpl });
  publisher.add([ASSIGNED, REPORT]);
  await publisher.flush();
  assert.equal(calls[0].url, 'https://api.builderforce.ai/api/creation-sessions/s-1/timeline/batch');
  assert.equal(calls[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(calls[0].body.messages[1], {
    clientMessageId: REPORT.id, role: 'assistant', body: 'Done: 3 drafts',
    metadata: { authoredBy: { kind: 'agent', ref: 'manifest:writer', name: 'writer' } },
  });
  assert.equal(publisher.size(), 0);
});

test('regression: a flush of many workforce messages is one request', async () => {
  const { calls, fetchImpl } = okFetch();
  const publisher = createChatPublisher({ apiBaseUrl: 'https://x.dev', sessionId: 's', tenantToken: TOKEN, fetchImpl });
  publisher.add(Array.from({ length: 30 }, (_, i) => ({ ...REPORT, id: `r${i}` })));
  await publisher.flush();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.messages.length, 30);
});

test('more than a batch is split at the API\'s batch size, in order', async () => {
  const { calls, fetchImpl } = okFetch();
  const publisher = createChatPublisher({ apiBaseUrl: 'https://x.dev', sessionId: 's', tenantToken: TOKEN, fetchImpl });
  publisher.add(Array.from({ length: BATCH_SIZE + 5 }, (_, i) => ({ ...REPORT, id: `r${i}` })));
  await publisher.flush();
  assert.deepEqual(calls.map((c) => c.body.messages.length), [BATCH_SIZE, 5]);
});

test('regression: the platform\'s framing is posted as a catalog key with params, never as English prose', () => {
  const message = timelineMessageOf(ASSIGNED);
  assert.deepEqual(message.metadata.i18n, { key: 'creationCanvas.workforceChat.assigned', params: { task: 'Draft the post' } });
  assert.equal(message.body, 'creationCanvas.workforceChat.assigned');
  assert.deepEqual(timelineMessageOf({ id: 'g', kind: 'grants', state: 'pending' }), {
    clientMessageId: 'g', role: 'system', body: 'creationCanvas.workforceChat.grants.pending', metadata: { i18n: { key: 'creationCanvas.workforceChat.grants.pending' } },
  });
});

test('what an agent actually said stays as its own text, with no key', () => {
  const message = timelineMessageOf(REPORT);
  assert.equal(message.body, 'Done: 3 drafts');
  assert.equal('i18n' in message.metadata, false);
});

test('an entry id is the clientMessageId, so a replayed entry is the same row', () => {
  assert.equal(timelineMessageOf(ASSIGNED).clientMessageId, ASSIGNED.id);
});

test('a failed batch is reported without the token and kept for the next flush', async () => {
  const lines = [];
  let ok = false;
  const fetchImpl = async () => (ok ? { ok: true, status: 201 } : { ok: false, status: 503 });
  const publisher = createChatPublisher({ apiBaseUrl: 'https://x.dev', sessionId: 's', tenantToken: TOKEN, fetchImpl, log: (l) => lines.push(l) });
  publisher.add([REPORT]);
  await publisher.flush();
  assert.equal(publisher.size(), 1);
  assert.match(lines[0], /503/);
  assert.ok(!lines.join('\n').includes(TOKEN));
  ok = true;
  await publisher.flush();
  assert.equal(publisher.size(), 0);
});

test('regression: a permanent 4xx refusal drops the batch and says so once; 408, 429 and 5xx are kept', async () => {
  for (const [status, kept] of [[400, 0], [403, 0], [404, 0], [408, 1], [429, 1], [500, 1], [503, 1]]) {
    const lines = [];
    const fetchImpl = async () => ({ ok: false, status });
    const publisher = createChatPublisher({ apiBaseUrl: 'https://x.dev', sessionId: 's', tenantToken: TOKEN, fetchImpl, log: (l) => lines.push(l) });
    publisher.add([REPORT]);
    await publisher.flush();
    assert.equal(publisher.size(), kept, `status ${status}`);
    assert.equal(lines.length, 1);
    assert.match(lines[0], new RegExp(String(status)));
    assert.ok(!lines.join('\n').includes(TOKEN));
    if (!kept) {
      await publisher.flush();
      assert.equal(lines.length, 1, 'a dropped batch is not reported again');
    }
  }
});

test('regression: whitespace-only text is never queued as a message', () => {
  assert.equal(chatRowOf({ kind: 'report', output: '   \n ' }), null);
  assert.equal(timelineMessageOf({ id: 'r', kind: 'report', output: '  ' }), null);
});

test('regression: one refused message in a batch drops only itself — the batch is bisected on a 400', async () => {
  const lines = [];
  const posted = [];
  const fetchImpl = async (_url, init) => {
    const ids = JSON.parse(init.body).messages.map((m) => m.clientMessageId);
    if (ids.includes('bad')) return { ok: false, status: 400 };
    posted.push(...ids);
    return { ok: true, status: 201 };
  };
  const publisher = createChatPublisher({ apiBaseUrl: 'https://x.dev', sessionId: 's', tenantToken: TOKEN, fetchImpl, log: (l) => lines.push(l) });
  const report = (id) => ({ id, kind: 'report', agentId: 'a', output: `out ${id}`, authorRef: 'manifest:a' });
  publisher.add(['m1', 'm2', 'bad', 'm3', 'm4'].map(report));
  await publisher.flush();
  assert.deepEqual(posted.sort(), ['m1', 'm2', 'm3', 'm4']);
  assert.equal(publisher.size(), 0);
  assert.equal(lines.filter((l) => /dropped/.test(l)).length, 1);
  assert.ok(!lines.join('\n').includes(TOKEN));
});

test('entries that say nothing are not posted', async () => {
  const { calls, fetchImpl } = okFetch();
  const publisher = createChatPublisher({ apiBaseUrl: 'https://x.dev', sessionId: 's', tenantToken: TOKEN, fetchImpl });
  publisher.add([{ id: 'g1', kind: 'grants', state: 'accepted' }, { id: 'x', kind: 'unknown' }]);
  await publisher.flush();
  assert.equal(calls.length, 0);
  assert.equal(chatRowOf({ kind: 'report', output: '' }), null);
});

test('startChatFlush drains the page on a timer and posts once more when stopped (the last report still lands)', async () => {
  const { calls, fetchImpl } = okFetch();
  const queue = [ASSIGNED];
  const page = { evaluate: async () => queue.splice(0, queue.length) };
  const publisher = createChatPublisher({ apiBaseUrl: 'https://x.dev', sessionId: 's', tenantToken: TOKEN, fetchImpl });
  const stop = startChatFlush(page, publisher, { everyMs: 5 });
  await new Promise((resolve) => setTimeout(resolve, 40));
  queue.push(REPORT);
  await stop();
  assert.deepEqual(calls.flatMap((c) => c.body.messages.map((m) => m.clientMessageId)), [ASSIGNED.id, REPORT.id]);
});

test('every key the container emits exists in all five catalogs', async () => {
  for (const locale of ['en', 'de', 'es', 'fr', 'zh']) {
    const catalog = JSON.parse(await readFile(new URL(`../../frontend/src/i18n/messages/${locale}.json`, import.meta.url), 'utf8'));
    for (const key of CHAT_I18N_KEYS) {
      const value = key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), catalog);
      assert.equal(typeof value, 'string', `${locale}: ${key}`);
    }
  }
});
