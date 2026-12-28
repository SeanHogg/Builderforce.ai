import { shapeLint } from './shapeLintRule.mjs';
import { tenantColumn } from './tenantColumnRule.mjs';
import { signatureDuplication } from './signatureDuplicationRule.mjs';
import { polymorphicFk } from './polymorphicFkRule.mjs';

export const tableRules = [shapeLint, tenantColumn, signatureDuplication, polymorphicFk];
