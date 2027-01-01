import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { train, holdout } from './fixtures.mjs';
import { sha } from '../splits.mjs';

export function splitFiles() {
  const files = {};
  const checks = {};
  for (const [name, rows] of Object.entries({ train, holdout })) {
    const examples = rows.map(({ instruction, input, output }) => ({ instruction, input, output }));
    files[name + '.jsonl'] = examples.map(row => JSON.stringify(row)).join('\n') + '\n';
    checks[name] = rows.map(({ id, tests }) => ({ id, tests }));
  }
  files['checks.json'] = JSON.stringify(checks) + '\n';
  return files;
}

export async function writeSplits(target) {
  await mkdir(target);
  const entries = Object.entries(splitFiles());
  await Promise.all(entries.map(([name, data]) => writeFile(join(target, name), data, { flag: 'wx' })));
  for (const [name, data] of entries) console.log(sha(data), name);
}
