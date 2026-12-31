/** Errors of the steps that type into a page. Plain `node --test`. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inspect } from 'node:util';
import { firstLine, readJson, typeInto, withShortError } from './shortError.mjs';

const TYPED = 'typed-value-1';
const playwrightError = () => new Error(`locator.fill: Timeout 30000ms exceeded.\nCall log:\n  - waiting for locator('#password')\n  - fill("${TYPED}")`);

test('regression: a failed fill names the field and the reason, and not what was typed', async () => {
  const field = { fill: () => Promise.reject(playwrightError()) };
  await assert.rejects(typeInto(field, 'password', TYPED), (error) => {
    assert.equal(error.message, 'The password field could not be filled: locator.fill: Timeout 30000ms exceeded.');
    // As the server logs it: message, stack and any cause.
    assert.ok(!inspect(error).includes(TYPED));
    return true;
  });
});

test('a fill that works passes the value through', async () => {
  const typed = [];
  await typeInto({ fill: async (value) => { typed.push(value); } }, 'username', TYPED);
  assert.deepEqual(typed, [TYPED]);
});

test('a step keeps its result, and a failure that is not an Error is reported too', async () => {
  assert.equal(await withShortError('unused', async () => 7), 7);
  await assert.rejects(withShortError('The step failed', () => Promise.reject('closed\nmore')), { message: 'The step failed: closed' });
  assert.equal(firstLine('x'.repeat(500)).length, 400);
});

test('regression: an answer that is not JSON is reported by route and status, and not by its body', async () => {
  await assert.rejects(readJson(new Response(`${TYPED} {`), 'GET /secret'), (error) => {
    assert.equal(error.message, 'GET /secret → 200: the body is not JSON');
    assert.ok(!inspect(error).includes(TYPED));
    return true;
  });
  assert.deepEqual(await readJson(new Response('{"a":1}'), 'GET /a'), { a: 1 });
});

test('regression: every module server.mjs imports is copied into the image', () => {
  const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
  const copied = read('./Dockerfile').split('\n').filter((line) => line.startsWith('COPY ')).join(' ').split(/\s+/);
  for (const [, name] of read('./server.mjs').matchAll(/from '\.\/([^']+)'/g)) assert.ok(copied.includes(name), `${name} is not in the Dockerfile's COPY`);
});
