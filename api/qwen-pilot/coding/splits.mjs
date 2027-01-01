import { mkdirSync, writeFileSync } from 'node:fs';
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

export function writeSplits(target) {
  mkdirSync(target);
  for (const [name, data] of Object.entries(splitFiles())) {
    writeFileSync(join(target, name), data, { flag: 'wx' });
    console.log(sha(data), name);
  }
}
