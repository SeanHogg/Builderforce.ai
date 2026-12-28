import { readFileSync } from 'node:fs';
import { PRIMITIVES, signalsIn } from './lib/primitiveRule.mjs';
import { checkOne } from './fileRules.mjs';

const STDIN_AT = process.argv.indexOf('--stdin');
if (STDIN_AT !== -1) {
  const label = process.argv[STDIN_AT + 1] ?? '<stdin>';
  const text = readFileSync(0, 'utf8');
  for (const primitive of PRIMITIVES) {
    const hits = signalsIn(text, primitive);
    console.log(
      `${label} vs ${primitive.id}: ${hits.length}/${primitive.threshold} → ` +
        `${hits.length >= primitive.threshold ? 'VIOLATION' : 'clean'}` +
        (hits.length ? `  [${hits.join(', ')}]` : ''),
    );
  }
  process.exit(0);
}

checkOne('check:primitives');
