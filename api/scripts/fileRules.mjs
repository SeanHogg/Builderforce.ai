import { silentCatches } from '../../scripts/lib/fileRules.mjs';
export { checkFileRules } from '../../scripts/lib/fileRules.mjs';

// All raw reads were migrated. The validated primitive is the only exception.
export const bodyRule = { id: 'check:unvalidated-bodies', targets: ['api/src'] };
export const fileRules = [silentCatches(), bodyRule];
