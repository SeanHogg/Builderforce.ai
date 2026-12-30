import { mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lessons, exercises, evidence } from './lessons.mjs';
import { holdout } from './holdout.mjs';

export function buildSplits(measured = lessons, synthetic = exercises, evaluation = holdout) {
  const groups = new Set();
  const seen = new Set();
  const normalize = s => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  function rows(entries, source) {
    return entries.map(([group, instruction, input, output]) => {
      if (![group, instruction, input, output].every(s => typeof s === 'string' && normalize(s))) {
        throw Error('Missing case field');
      }
      if (source === 'measured' && !Object.hasOwn(evidence, group)) throw Error('Missing evidence');
      const key = normalize(group);
      if (source !== 'measured' && groups.has(key)) throw Error('Related incidents must stay together');
      groups.add(key);
      for (const [kind, value] of Object.entries({ instruction, input, output })) {
        const id = kind + ' ' + normalize(value);
        if (seen.has(id)) throw Error('Repeated ' + kind);
        seen.add(id);
      }
      return { instruction, input, output };
    });
  }
  const train = rows(measured, 'measured').concat(rows(synthetic, 'exercise'));
  const held = rows(evaluation, 'held');
  const jsonl = data => data.map(r => JSON.stringify(r)).join('\n') + '\n';
  return { 'train.jsonl': jsonl(train), 'holdout.jsonl': jsonl(held) };
}

export const sha = data => createHash('sha256').update(data).digest('hex');
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = process.argv[2];
  if (!target) throw Error('Choose a new output folder');
  const files = buildSplits();
  mkdirSync(target);
  for (const [name, data] of Object.entries(files)) {
    writeFileSync(join(target, name), data, { flag: 'wx' });
    console.log(sha(data), name);
  }
}
