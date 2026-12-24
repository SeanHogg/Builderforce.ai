/**
 * Project Evermind registry + R2 layout — the per-project, self-learning model.
 *
 * This is the read/registry half of the concurrent-learning architecture
 * ([[evermind-learning-architecture]]): the canonical project model lives in R2
 * as VERSIONED IMMUTABLE objects, and the `project_evermind` row (migration 0258)
 * tracks the current version + learning mode. Writes are funnelled through the
 * ProjectEvermindCoordinator Durable Object (the single serialized writer); this
 * module never mutates weights — it resolves the current head, seeds the base
 * version, and records the version bump the coordinator produces.
 *
 * This file is the public barrel; the implementation is split by responsibility
 * under `./projectEvermind/`:
 *   head            R2 layout, head shape, cache version token, cached head read
 *   grouping        which Evermind(s) a project reads / teaches
 *   coordinator     coordinator DO doors (learn-text, flush, reindex, discard, forget)
 *   fanout          learn fan-out to every live target
 *   seeding         R2 version writes, seed / reseed / default base, merge bookkeeping
 *   inference       model pin, benchmark-gated toggle, quarantine, teacher, mode
 *   activity        coordinator activity snapshot + contribution status + history
 *   affect          limbic state derived from recent activity
 *   contributions   the console's combined read
 *   recall          Validate, reply-time recall, lessons block
 *   memoryExtract   batch import of raw memories
 */
export {
  PROJECT_EVERMIND_ROOT,
  projectEvermindBase,
  projectEvermindRef,
  invalidateProjectEvermindHead,
  getProjectEvermindHead,
} from './projectEvermind/head';
export type { ProjectEvermindMode, ProjectEvermindHead } from './projectEvermind/head';

export {
  invalidateEvermindGrouping,
  resolveEffectiveEvermindProjectId,
  resolveEvermindTargets,
  isLiveLearnTarget,
} from './projectEvermind/grouping';

export {
  coordinatorName,
  coordinatorStub,
  dispatchProjectEvermindLearnText,
  flushProjectEvermind,
  reindexProjectEvermindRecall,
  discardProjectEvermindPending,
  forgetProjectEvermindMemories,
} from './projectEvermind/coordinator';
export type { LearnDispatchResult } from './projectEvermind/coordinator';

export { contributeTextToProjectEverminds } from './projectEvermind/fanout';

export {
  putProjectEvermindVersion,
  seedProjectEvermind,
  reseedProjectEvermind,
  generateDefaultEvermindBase,
  ensureProjectEvermindSeeded,
  provisionDefaultProjectEvermind,
  recordProjectEvermindMerge,
} from './projectEvermind/seeding';

// The ref grammar's one spelling, straight from the contract package (no local alias).
export { PROJECT_EVERMIND_PREFIX } from '@builderforce/model-artifact';

export {
  QUARANTINE_FAILURE_STREAK,
  resolveProjectEvermindModelPin,
  resolveProjectInferenceModel,
  setProjectEvermindInference,
  recordEvermindServeOutcome,
  quarantineProjectEvermind,
  setProjectEvermindTeacher,
  setProjectEvermindMode,
} from './projectEvermind/inference';
export type { EvermindServeReadiness } from './projectEvermind/inference';

export {
  getProjectEvermindActivity,
  getProjectEvermindContributionStatus,
  listProjectEvermindMemories,
} from './projectEvermind/activity';
export type {
  ProjectEvermindRecentEntry,
  ProjectEvermindTrainingPoint,
  ProjectEvermindEvalPoint,
  ProjectEvermindActivity,
} from './projectEvermind/activity';

export { computeProjectAffect } from './projectEvermind/affect';
export type { ProjectEvermindAffect } from './projectEvermind/affect';

export { getProjectEvermindContributions } from './projectEvermind/contributions';
export type { ProjectEvermindContributions } from './projectEvermind/contributions';

export {
  validateProjectEvermindRecall,
  recallProjectEvermindMemory,
  buildEvermindLessonsBlock,
} from './projectEvermind/recall';

export { MEMORY_EXTRACT_MAX_ENTRIES, extractMemoriesToEvermind } from './projectEvermind/memoryExtract';
export type { MemoryExtractEntry } from './projectEvermind/memoryExtract';
