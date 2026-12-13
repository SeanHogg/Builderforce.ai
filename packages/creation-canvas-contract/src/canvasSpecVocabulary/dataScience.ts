/** The data-science vocabulary's fields and flags — see `frontend/src/lib/dataScienceObjects.ts` for what each means and how it renders. */
import type { DataScienceObjectKind } from '../dataScience.js';
import { COMMON_SPEC_FIELDS as COMMON } from './common.js';
import { SPEC_FLAGS as F, type SpecKindFlags } from './types.js';

export const DATA_SCIENCE_SPEC_FLAGS: Readonly<Record<DataScienceObjectKind, SpecKindFlags>> = {
  notebook: {
    language: F.none, sourceObjectId: F.none, cells: F.none, outputs: F.derived, lastRunAt: F.derived, summary: COMMON.summary,
  },
  model: {
    task: F.none, baseModel: F.none, lifecycle: F.none, hyperparameters: F.none, trainingDatasetId: F.none, metrics: F.none,
    intendedUse: F.none, limitations: F.none, summary: COMMON.summary, sources: COMMON.sources,
  },
  // What a training job recorded is evidence: readable, never authorable.
  trainingRun: {
    jobId: F.derived, datasetObjectId: F.none, baseModel: F.derived, hyperparameters: F.derived, runStatus: F.derived,
    lossCurve: F.derived, scorecard: F.derived, evaluatedAt: F.derived, summary: COMMON.summary,
  },
  runComparison: {
    rankBy: F.none, baselineRunId: F.none, runs: F.derived, verdict: F.derived, recommendations: F.none, summary: COMMON.summary,
  },
  labelSet: {
    sourceDatasetId: F.none, question: F.none, options: F.none, guidelines: F.none, samples: F.derived, labels: F.derived,
    // Computed from the labels on the card, never stored.
    agreement: F.computedDerived,
    summary: COMMON.summary,
  },
  prompt: {
    body: F.none, variables: F.none,
    // Bookkeeping rather than derived: the prompt library, not the card, is the record, and the tools that write them read FROM it.
    entryId: F.bookkeeping, versions: F.bookkeeping,
    activeVersion: F.none, evaluationId: F.none, summary: COMMON.summary,
  },
};
