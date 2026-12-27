#!/usr/bin/env node
import { resolve } from 'node:path';
import { runGuards } from '../packages/agent-tools/src/scan/node/runGuards.mjs';

const manifestArg = process.argv[2];
if (!manifestArg) {
  process.stderr.write('usage: run-checks.mjs <path-to-checks.manifest.mjs>\n');
  process.exit(2);
}

const manifestPath = resolve(process.cwd(), manifestArg);
const { failed, report, results, elapsed, concurrency } = await runGuards(manifestPath);
process.stdout.write(report);

const slowest = [...results].sort((a, b) => b.ms - a.ms).slice(0, 3);
process.stdout.write(
  `\n${failed.length ? '✗' : '✅'} ${results.length - failed.length}/${results.length} guards passed `
  + `in ${(elapsed / 1000).toFixed(1)}s (concurrency ${concurrency}). `
  + `Slowest: ${slowest.map((r) => `${r.name} ${(r.ms / 1000).toFixed(1)}s`).join(', ')}.\n`,
);
if (failed.length) {
  process.stdout.write(`Failed: ${failed.map((r) => r.name).join(', ')}\n`);
  process.exit(1);
}
