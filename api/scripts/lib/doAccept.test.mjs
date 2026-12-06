/** The raw-accept rule behind `check-do-accept.mjs` (plain node:test; registered in checks.manifest.mjs). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findRawAccepts, isDurableObjectSource, stripComments } from './doAccept.mjs';

const durable = (body) => `export class RoomDO implements DurableObject {\n${body}\n}`;

test('flags a raw .accept() in a class that implements DurableObject, with its line', () => {
  const source = durable('  fetch() {\n    const { 1: server } = new WebSocketPair();\n    server.accept();\n  }');
  assert.deepEqual(findRawAccepts(source), [4]);
});

test('flags it in a class built on the room base or a Container as well', () => {
  assert.deepEqual(findRawAccepts('class A extends HibernatingRoom {\n  x() { ws.accept(); }\n}'), [2]);
  assert.deepEqual(findRawAccepts('class B extends Container<Env> {\n  x() { ws.accept( ); }\n}'), [2]);
});

test('accepts state.acceptWebSocket(), and a method that merely takes arguments', () => {
  assert.deepEqual(findRawAccepts(durable('  go() { this.state.acceptWebSocket(server, []); }')), []);
  assert.deepEqual(findRawAccepts(durable('  go() { return this.relay.accept(peer, raw); }')), []);
});

test('ignores prose: a comment that names the retired call is not a violation', () => {
  const source = durable('  // used to call server.accept() here\n  /* server.accept() */\n  go() {}');
  assert.deepEqual(findRawAccepts(source), []);
  assert.equal(stripComments('a // x\n/* y\nz */b').split('\n').length, 3);
});

test('regression: a file that is not a Durable Object is never flagged (a WebSocket client may accept)', () => {
  assert.equal(isDurableObjectSource('export function open() { socket.accept(); }'), false);
  assert.deepEqual(findRawAccepts('export function open() { socket.accept(); }'), []);
});
