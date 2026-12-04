/** The view each facet shows when an answer names none (docs/specs/code-dossier.md §3). Data. */

import type { ViewSpec } from '../viewSpec.js';
import type { DossierScope } from './inputs.js';
import type { DossierFacet } from './model.js';

const selected = (s: DossierScope, view: ViewSpec['view'], extra: Partial<ViewSpec> = {}): ViewSpec =>
    ({ title: s.node.label, view, select: s.ref, pieces: [], ...extra });

export const FACET_VIEWS: Record<DossierFacet, (s: DossierScope) => ViewSpec> = {
    who: (s) => selected(s, 'map', { colourBy: 'owner' }),
    what: (s) => selected(s, 'map'),
    where: (s) => selected(s, 'system'),
    when: (s) => selected(s, 'heat', { colourBy: 'churn' }),
    why: (s) => selected(s, 'map'),
    how: (s) => ({ title: s.node.label, view: 'sequence', scope: s.ref, pieces: [] }),
};
