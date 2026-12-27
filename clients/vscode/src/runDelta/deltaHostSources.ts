/**
 * The host seams the run delta reads, as types only: what one repository root offers ({@link RepoHostSources}) and the L3
 * tier's analyzers and gate ({@link L3Scheduler}). Here, not in `finalizeRunDelta.ts`, so the preparation
 * (`prepareRepoDelta.ts`) and the session delta (`sessionDelta.ts`) depend on the seams and not on run finalization.
 */

import type { ConsolidationIntent } from "@builderforce/agent-tools/run-delta";
import type { PreparedAnalyzers } from "./analyzers/repoAnalyzers";
import type { RepoGit } from "./gitSide";
import type { PreparedDelta } from "./preparedPorts";
import type { KnowledgeContext } from "./sideFacts";
import type { PreimageReader } from "./sideTexts";

/** Phase 2's seams (PRD 41 §6 step 4): the analyzers of one repository, and the L3 gate's queue (`knowledge/l3Tasks.ts`). */
export interface L3Scheduler {
  /** `intent`: what the run's task names (a consolidation measures the packages it names too, run-delta `namedDirs`). */
  analyze(root: string, prepared: PreparedDelta, signal: AbortSignal, intent?: ConsolidationIntent): Promise<PreparedAnalyzers>;
  queue(root: string, run: (signal: AbortSignal) => Promise<void>): void;
}

/** What one repository root offers the delta. Every member is optional: a missing one degrades that part, never the run. */
export interface RepoHostSources {
  git?: RepoGit;
  preimages?: { read: PreimageReader };
  knowledge?: KnowledgeContext;
}
