import { fileURLToPath } from 'node:url';
import { catchTargets } from '../../packages/agent-tools/src/scan/syntaxRules.mjs';
import { reportGuard, runFileRules } from '../../packages/agent-tools/src/scan/node/fileRules.mjs';
export { reportGuard };
export { apiRules, webRules } from '../../packages/agent-tools/src/scan/projectRules.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
export function silentCatches(targets = catchTargets) {
  if (targets.some(t => !catchTargets.includes(t))) throw new Error('Unknown --target in ' + targets.join(', '));
  return {
    id: 'check:silent-catches', targets,
    baseline: fileURLToPath(new URL('../silent-catches.baseline.txt', import.meta.url)),
  };
}

export function checkFileRules(selected, update = false) {
  return runFileRules(root, selected, update);
}

/** CLI compatibility for the owner scripts. Only this entry point accepts --update. */
export function singleGuard(rows) {
  return id => {
    const row = rows.find(rule => rule.id === id);
    if (!row) throw new Error('Unknown guard ' + id);
    reportGuard(checkFileRules([row], process.argv.includes('--update'))[0]);
  };
}
