/**
 * The `aiTraining` catalog keys the local evaluation loop logs through, as DATA (MAINT: the
 * registry-driven localization rule — `useJobEvaluation.test.tsx` resolves every key named here
 * against every supported locale). The refusal codes come from the plan (`localEvalPlan`) and the
 * host's evaluator (`StudioLocalEvalRefusal`); each has its own sentence, never an English reason.
 */
import type { EvaluationDecision } from '@builderforce/model-artifact';
import type { StudioLocalEvalRefusal } from '../../host/engines';
import type { LocalEvalPlanRefusal } from './localEvalPlan';

/** The refusal the hook itself reaches before an evaluator is asked: the job names nothing to score. */
export type LocalEvalHookRefusal = 'job_incomplete';

export const LOCAL_EVAL_REFUSAL_KEYS: Record<LocalEvalHookRefusal | LocalEvalPlanRefusal | StudioLocalEvalRefusal, string> = {
  job_incomplete: 'logEvalLocalRefusedJob',
  not_instruction_rows: 'logEvalLocalRefusedCorpus',
  no_eval_rows: 'logEvalLocalRefusedNoRows',
  split_mismatch: 'logEvalLocalRefusedSplit',
  artifact_unknown: 'logEvalLocalRefusedArtifact',
  digest_mismatch: 'logEvalLocalRefusedDigest',
  download_failed: 'logEvalLocalRefusedDownload',
  engine_unavailable: 'logEvalLocalRefusedEngine',
  eval_overlap: 'logEvalLocalRefusedOverlap',
  load_failed: 'logEvalLocalRefusedLoad',
  record_invalid: 'logEvalLocalRefusedRecord',
  cancelled: 'logEvalLocalRefusedCancelled',
  busy: 'logEvalLocalRefusedBusy',
  memory_unavailable: 'logEvalLocalRefusedMemoryUnknown',
  memory_exceeded: 'logEvalLocalRefusedMemoryExceeded',
};

export const LOCAL_EVAL_DECISION_KEYS: Record<EvaluationDecision, string> = {
  'beats-controls': 'logEvalLocalDecisionPromote',
  'does-not-beat-controls': 'logEvalLocalDecisionKeep',
  'no-control': 'logEvalLocalDecisionNoControl',
};
