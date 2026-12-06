#!/usr/bin/env node
/**
 * Fail on a raw WebSocket `.accept()` in any Durable Object (zero-cost-platform §3.2).
 *
 * A room that accepts with `server.accept()` stays resident while anyone is connected; one
 * that uses `state.acceptWebSocket()` (via `HibernatingRoom`) hibernates between frames. The
 * rule and its matcher are `lib/doAccept.mjs`, pinned by `lib/doAccept.test.mjs`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { findRawAccepts } from './lib/doAccept.mjs';

const api = resolve(import.meta.dirname, '..');
const root = resolve(api, 'src');

function filesUnder(path) {
  return readdirSync(path).flatMap((name) => {
    const full = join(path, name);
    if (name === 'node_modules' || name === 'dist') return [];
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

const violations = [];
for (const file of filesUnder(root)) {
  if (extname(file) !== '.ts' || /\.(?:test|spec)\.ts$/.test(file)) continue;
  const lines = findRawAccepts(readFileSync(file, 'utf8'));
  const rel = relative(api, file).split('\\').join('/');
  for (const line of lines) violations.push(`${rel}:${line} raw .accept() in a Durable Object`);
}

if (violations.length) {
  console.error('Durable Object WebSocket check failed:');
  violations.forEach((v) => console.error(`  - ${v}`));
  console.error('\nAccept with state.acceptWebSocket() (extend HibernatingRoom, infrastructure/rooms/HibernatingRoom.ts) so the object can hibernate.');
  process.exit(1);
}

console.log('Durable Object WebSocket check passed: no raw .accept() in any Durable Object.');
