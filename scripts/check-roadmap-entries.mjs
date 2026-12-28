import { writeFileSync } from 'node:fs';
import { checkFileRules, reportGuard } from './lib/fileRules.mjs';
import { auditRoadmap, roadmapRule } from './lib/roadmapRules.mjs';

if (process.argv.includes('--write-ledger')) {
  let ledger;
  const [result] = checkFileRules([{ ...roadmapRule, run(texts) {
    const { statusById, problems } = auditRoadmap(texts, true);
    ledger = statusById;
    return problems.map(message => ({ file: 'ROADMAP.md', line: 1, message }));
  } }]);
  reportGuard(result);
  if (!result.code) writeFileSync(new URL('../docs/roadmap/STATUS-LEDGER.json', import.meta.url), JSON.stringify(ledger, null, 2) + '\n');
} else {
  reportGuard(checkFileRules([roadmapRule])[0]);
}
