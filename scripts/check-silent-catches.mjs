import { checkFileRules, reportGuard, silentCatches } from './lib/fileRules.mjs';

const targets = process.argv.flatMap((arg, i) => arg === '--target' ? [process.argv[i + 1]] : []);
const row = silentCatches(targets.length ? targets : undefined);
reportGuard(checkFileRules([row], process.argv.includes('--update-baseline'))[0]);
