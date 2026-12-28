import { parsedRules } from '../../packages/agent-tools/src/scan/syntaxRules.mjs';
import { apiRules, checkFileRules, silentCatches, singleGuard } from '../../scripts/lib/fileRules.mjs';
export { checkFileRules };

// All raw reads were migrated. The validated primitive is the only exception.
export const bodyRule = { id: 'check:unvalidated-bodies', targets: ['api/src'] };
export const fileRules = [silentCatches(), bodyRule, ...apiRules, ...parsedRules];

export const checkOne = singleGuard(fileRules);
