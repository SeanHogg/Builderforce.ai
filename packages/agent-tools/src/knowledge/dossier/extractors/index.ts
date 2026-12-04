/** The dossier's extractor registry (docs/specs/code-dossier.md §4): a new answer is a new row. */

import type { DossierExtractor } from '../inputs.js';
import { codeownersExtractor } from './who/codeowners.js';
import { ownerExtractor } from './who/owner.js';
import { truckFactorExtractor } from './who/truckFactor.js';
import { lastChangedByExtractor } from './who/lastChangedBy.js';
import { summaryExtractor } from './what/summary.js';
import { exportsExtractor } from './what/exports.js';
import { routesExtractor } from './what/routes.js';
import { dataExtractor } from './what/data.js';
import { termsExtractor } from './what/terms.js';
import { systemExtractor } from './where/system.js';
import { layerExtractor } from './where/layer.js';
import { areaExtractor } from './where/area.js';
import { deployExtractor } from './where/deploy.js';
import { triggerExtractor } from './when/trigger.js';
import { scheduleExtractor } from './when/schedule.js';
import { introducedExtractor } from './when/introduced.js';
import { changedExtractor } from './when/changed.js';
import { decisionExtractor } from './why/decision.js';
import { docsExtractor } from './why/docs.js';
import { commitsExtractor } from './why/commits.js';
import { testsExtractor } from './why/tests.js';
import { callsExtractor } from './how/calls.js';
import { calledByExtractor } from './how/calledBy.js';
import { flowExtractor } from './how/flow.js';
import { externalsExtractor } from './how/externals.js';
import { patternsExtractor } from './how/patterns.js';

export const DOSSIER_EXTRACTORS: readonly DossierExtractor[] = [
    codeownersExtractor,
    ownerExtractor,
    truckFactorExtractor,
    lastChangedByExtractor,
    summaryExtractor,
    exportsExtractor,
    routesExtractor,
    dataExtractor,
    termsExtractor,
    systemExtractor,
    layerExtractor,
    areaExtractor,
    deployExtractor,
    triggerExtractor,
    scheduleExtractor,
    introducedExtractor,
    changedExtractor,
    decisionExtractor,
    docsExtractor,
    commitsExtractor,
    testsExtractor,
    callsExtractor,
    calledByExtractor,
    flowExtractor,
    externalsExtractor,
    patternsExtractor,
];
