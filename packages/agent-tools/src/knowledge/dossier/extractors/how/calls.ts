import type { DossierExtractor } from '../../inputs.js';
import { relianceAnswer } from '../support.js';

export const callsExtractor: DossierExtractor = {
    id: 'how.calls', facet: 'how', needs: [],
    extract: (scope, inputs) => relianceAnswer(scope, inputs, 'out', 'how.calls', 1),
};
