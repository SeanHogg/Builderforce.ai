/** Measure the fitting-turn fold (§5). Count indexed reads independently of V8 allocation and timing. */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getHeapStatistics } from 'node:v8';
import { rerunWithTsx } from '../../../scripts/lib/rerunWithTsx.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.env.TSX_TSCONFIG_PATH ??= resolve(root, 'tsconfig.json');
rerunWithTsx(import.meta.url, { repoRoot: resolve(root, '../..') });

const { compactOwnedMessages } = await import('../../agent-run/src/policy/compaction/compact.ts');
const options = { maxTokens: 1_000_000, reserveOutputTokens: 0, maskObservationsAfterTurns: 2 };
const repeats = 9;
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function measure(size) {
  const rows = Array.from({ length: size }, (_, i) => ({ role: i % 2 ? 'tool' : 'assistant', content: 'short' }));
  let operations = 0;
  const observed = new Proxy(rows, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) operations++;
      return Reflect.get(target, key, receiver);
    },
  });
  const result = await compactOwnedMessages(observed, options);
  if (result.compacted || result.budgetExceeded) throw new Error('Expected a fitting transcript');
  // Warm the row memo, then measure actual cumulative allocation on plain arrays without proxy overhead.
  const bytes = [], elapsed = [];
  for (let i = 0; i < repeats; i++) {
    const start = performance.now();
    const before = getHeapStatistics().total_allocated_bytes;
    await compactOwnedMessages(rows, options);
    const allocated = getHeapStatistics().total_allocated_bytes - before;
    if (!Number.isSafeInteger(allocated) || allocated <= 0) throw new Error('Allocation counter unavailable');
    bytes.push(allocated);
    elapsed.push(performance.now() - start);
  }
  return { size, operations, allocatedBytes: median(bytes), latencyMs: median(elapsed) };
}

const samples = [];
for (const size of [100, 1000, 10000]) samples.push(await measure(size));
const limits = { operations: { growth: 'linear' }, allocatedBytes: { growth: 'linear' } };
writeFileSync(process.argv[2], JSON.stringify({ samples, limits }));
