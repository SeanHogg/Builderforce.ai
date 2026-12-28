import { fileURLToPath } from 'node:url';
import { webRules, checkFileRules, silentCatches, singleGuard } from '../../scripts/lib/fileRules.mjs';
export { checkFileRules };
const targets = ['frontend/src'];
export const fileRules = [
  silentCatches(targets),
  ...webRules,
  { targets, id: 'check:native-dialogs' },
  { targets, id: 'check:raw-storage', baseline: fileURLToPath(new URL('.raw-storage-baseline.txt', import.meta.url)) },
  { targets, id: 'check:error-fallbacks' },
];

export const checkOne = singleGuard(fileRules);
