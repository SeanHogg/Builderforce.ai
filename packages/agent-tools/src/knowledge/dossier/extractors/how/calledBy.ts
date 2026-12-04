import type { DossierExtractor } from '../../inputs.js';
import { relianceAnswer } from '../support.js';

export const calledByExtractor: DossierExtractor = {
    id: 'how.calledBy', facet: 'how', needs: [],
    extract: (scope, inputs) => relianceAnswer(scope, inputs, 'in', 'how.calledBy', 0.9),
};
