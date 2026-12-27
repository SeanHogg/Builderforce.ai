import { fileURLToPath } from 'node:url';
import { checkFileRules, silentCatches } from '../../scripts/lib/fileRules.mjs';
export { checkFileRules };
const targets = ['frontend/src'];
export const fileRules = [
  silentCatches(targets),
  { targets, id: 'check:native-dialogs' },
  { targets, id: 'check:raw-storage', baseline: fileURLToPath(new URL('.raw-storage-baseline.txt', import.meta.url)) },
  { targets, id: 'check:error-fallbacks' },
];

export function checkOne(id) {
  const [result] = checkFileRules(fileRules.filter(rule => rule.id === id), process.argv.includes('--update'));
  if (!result) throw new Error('Unknown guard ' + id);
  (result.code ? console.error : console.log)(result.output);
  process.exitCode = result.code;
}
