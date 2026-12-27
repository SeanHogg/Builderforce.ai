/**
 * efficiency/rules/undeclaredOperation.ts — `efficiency.undeclared-operation`: a span whose key ({@link operationKey}) has no
 * entry in the host's {@link OperationScopes}. Its cardinality cannot be checked, so a new operation must declare how often it
 * may run. One finding per key, with its span count.
 */

import { compareStr } from '../../engine/text.js';
import type { EfficiencyRule } from '../contract.js';
import { efficiencyFinding } from '../finding.js';
import { operationCounts } from './cardinalityExceeded.js';

export const undeclaredOperation: EfficiencyRule<'trace' | 'scopes'> = {
    id: 'efficiency.undeclared-operation',
    version: 1,
    severity: 'error',
    needs: ['trace', 'scopes'],
    derive({ trace, scopes }) {
        const findings = [...operationCounts(trace)]
            .filter(([key]) => !Object.hasOwn(scopes, key))
            .sort((a, b) => compareStr(a[0], b[0]))
            .map(([key, count]) => efficiencyFinding(undeclaredOperation, key, { count }));
        return { findings };
    },
};
