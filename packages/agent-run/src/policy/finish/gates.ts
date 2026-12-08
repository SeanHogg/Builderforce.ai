/**
 * policy/finish/gates.ts — the cloud run's FINISH GATES, ported from
 * `api/src/application/runtime/cloudAgent/finishGates.ts`.
 *
 * What a `finish` must clear before the run may end. Each gate yields a NAMED verdict —
 * the verifier cascade (D1) needs to know not just that a finish was refused but WHY:
 * a red CI or a stub is the model's failure and earns a stronger model; CI still running
 * is nobody's failure and must not.
 *
 * In order, each yielding a block the model reads and corrects (null = ship):
 *   0. the required reviewer verdict (sign-off);
 *   1. the completeness self-review (no code deliverable — once);
 *   2. the changed-file source/config policy (`verifyWrittenFiles`, in `policy/guards`);
 *   3. branch CI (red and pending block up to a cap; a pass for a prior revision is stale and blocks);
 *   4. honesty (a claimed check that could not have run — once);
 *   5. anti-stub (placeholder code, up to a cap).
 *
 * The API engine's repo/db couplings the original folded in (branch-CI polling, the
 * placeholder scan, the structural completion-claim record, live-child tracking) have
 * no counterpart in this package's PORTS contract, so they arrive as OPTIONAL ports a
 * surface supplies. Absent, that gate is an honest no-op rather than an invented check —
 * the behaviour the port must keep is the DECISION and the counters, which persist
 * across durable ticks in {@link FinishGateState}.
 *
 * No `node:*` imports, no DOM.
 */

import { verifyWrittenFiles, type VerifyResult } from "../guards/sourcePolicy.js";
import {
  MAX_PLACEHOLDER_FINISH_BLOCKS,
  assertsUnrunVerification,
  hasNoCodeDeliverable,
} from "./finishTools.js";

// ── The contract (mirrored from the source) ──────────────────────────────────

export type RequiredReviewSignoff = { roleKey: string; laneKey?: string };

/** Accept evidence only for the exact accountability slot that caused this run. */
export function matchesRequiredReviewSignoff(
  required: RequiredReviewSignoff | undefined,
  toolName: string,
  args: Record<string, unknown>,
  succeeded: boolean,
): boolean {
  if (!required || !succeeded || toolName !== "builtin_kanban_signoff") return false;
  const roleKey = typeof args.roleKey === "string" ? args.roleKey.trim() : "";
  const laneKey = typeof args.laneKey === "string" ? args.laneKey.trim() : undefined;
  return roleKey === required.roleKey && laneKey === required.laneKey;
}

export function missingReviewVerdictMessage(required: RequiredReviewSignoff): string {
  const lane = required.laneKey ? ` and laneKey='${required.laneKey}'` : "";
  return `Cannot finish this reviewer assignment until you call builtin_kanban_signoff with roleKey='${required.roleKey}'${lane} and an explicit approved or changes_requested verdict. A narrative summary is not acceptance evidence.`;
}

/** The gate counters a run carries. `ciVerified` / `finishBlockedOnce` are per tick, as they always were. */
export interface FinishGateState {
  noDeliverableBlocked: boolean;
  reviewVerdictRecorded: boolean;
  placeholderBlocks: number;
  ciPendingBlocks: number;
  ciFailureBlocks: number;
  ciVerified: boolean;
  finishBlockedOnce: boolean;
  codeHealthRounds?: number;
}

/** The persisted half of {@link FinishGateState} (fields of `CloudLoopState`). */
export type FinishGateSnapshot = Pick<
  FinishGateState,
  "noDeliverableBlocked" | "reviewVerdictRecorded" | "placeholderBlocks" | "ciPendingBlocks" | "ciFailureBlocks"
>;

/** Resume the counters, or start them. */
export function initialFinishGateState(resume: Partial<FinishGateSnapshot> | undefined): FinishGateState {
  return {
    noDeliverableBlocked: resume?.noDeliverableBlocked ?? false,
    reviewVerdictRecorded: resume?.reviewVerdictRecorded ?? false,
    placeholderBlocks: resume?.placeholderBlocks ?? 0,
    ciPendingBlocks: resume?.ciPendingBlocks ?? 0,
    ciFailureBlocks: resume?.ciFailureBlocks ?? 0,
    ciVerified: false,
    finishBlockedOnce: false,
  };
}

export function finishGateSnapshot(g: FinishGateState): FinishGateSnapshot {
  return {
    noDeliverableBlocked: g.noDeliverableBlocked,
    reviewVerdictRecorded: g.reviewVerdictRecorded,
    placeholderBlocks: g.placeholderBlocks,
    ciPendingBlocks: g.ciPendingBlocks,
    ciFailureBlocks: g.ciFailureBlocks,
  };
}

export type FinishBlockReason =
  | "children_running" | "review_verdict_missing" | "no_deliverable" | "source_quality"
  | "branch_ci" | "branch_ci_pending" | "branch_ci_stale" | "honesty" | "placeholders" | "claim_evidence";

export interface FinishGateVerdict {
  block: string | null;
  reason?: FinishBlockReason;
  /** The run's written set once its descendants' writes were folded in (set only when it grew). */
  writtenPaths?: readonly string[];
}

/** Blocks that are not the MODEL's failure — waiting on CI, or on its own children. */
export function isInconclusiveFinishBlock(reason: FinishBlockReason | undefined): boolean {
  return reason === "branch_ci_pending" || reason === "children_running";
}

// ── The optional engine ports (a surface supplies what it can) ───────────────

/** A branch CI status, as `pollCommitCiStatus.ciFinishDecision` produces it. */
export interface CiFinishDecision {
  block: string | null;
  ciVerified: boolean;
  pendingBlocks: number;
  failureBlocks: number;
  /** The commit the CI verdict was computed for. Null/absent ⇒ unknown, never treated as stale. */
  revision?: string | null;
}

/** A placeholder scan result, as `scanForPlaceholders` produces it. */
export interface PlaceholderScan {
  flagged: Array<{ path: string; markers: string[] }>;
}

export interface FinishGatePorts {
  /** Called once at the start of every finish attempt, before any other port: a surface that memoises reads for an attempt starts a fresh memo here (the model edits files between attempts). */
  beginAttempt?: () => void;
  /** Read a written file's committed content (enables the source/config policy). */
  read?: (path: string) => Promise<string | null>;
  /** The surface's own changed-file validation, when it has a better one than reading each file (the cloud's repo-backed one). Wins over `read`. */
  verify?: (paths: readonly string[]) => Promise<VerifyResult>;
  /** Poll the branch's CI and decide whether it blocks finish. The run's counters tell the decision how many pending / failed blocks it has already spent. */
  pollBranchCi?: (counters: { pendingBlocks: number; failureBlocks: number }) => Promise<CiFinishDecision>;
  /** The revision (commit SHA) of the run's current diff. With `CiFinishDecision.revision` it binds the CI evidence to the exact diff: a mismatch holds the finish. Null/absent ⇒ unknown, never blocks. */
  currentRevision?: () => Promise<string | null>;
  /** Scan the written files for placeholder/stub code. */
  scanPlaceholders?: (paths: readonly string[]) => Promise<PlaceholderScan>;
  /** The sub-agents the run started that are still working → the block text; null when none is live. */
  liveChildren?: () => Promise<string | null>;
  /** Fold the files the run's descendants committed into the run's written set (they committed from their own runs). */
  absorbChildWrites?: (paths: Set<string>) => Promise<void>;
  /** Record the structural evidence for a completion claim; `ok: false` refuses the finish. */
  recordClaim?: (statement: string, paths: readonly string[]) => Promise<{ ok: boolean; error?: string }>;
  /** The run is bound to a repository. Absent ⇒ bound. Only a bound run is held to the deliverable, CI, placeholder and claim gates. */
  bound?: boolean;
  /** Told of every block, for the run's timeline. */
  onBlocked?: (reason: FinishBlockReason, block: string, detail: Record<string, unknown>, result: string) => Promise<void> | void;
}

export interface FinishGateArgs {
  /** The files the run wrote (empty ⇒ no deliverable / nothing to verify). */
  writtenPaths: readonly string[];
  requiredSignoff: RequiredReviewSignoff | undefined;
  /** The run is a node of a delegation tree: its live children block a finish and its descendants' writes join its own. */
  delegated: boolean;
  summary: string;
  output: string;
  gates: FinishGateState;
  /** The run just performed its verification action: move the policy into `verify`. */
  enterVerify: () => void;
  /** The optional engine couplings a surface supplies. */
  ports?: FinishGatePorts;
}

/** Run every gate; the first that blocks wins. Validation is AUTOMATIC: a model that
 *  rushes straight to `finish` cannot skip it. Every block is told to the surface's
 *  `onBlocked` port, so the run's timeline names what refused the finish and why. */
export async function evaluateFinishGates(a: FinishGateArgs): Promise<FinishGateVerdict> {
  const { requiredSignoff, summary, gates } = a;
  let writtenPaths = a.writtenPaths;
  let absorbed: readonly string[] | undefined;
  a.ports?.beginAttempt?.();

  const blocked = async (reason: FinishBlockReason, block: string, detail: Record<string, unknown>, result: string): Promise<FinishGateVerdict> => {
    await a.ports?.onBlocked?.(reason, block, detail, result);
    return { block, reason, ...(absorbed ? { writtenPaths: absorbed } : {}) };
  };

  if (a.delegated && a.ports?.liveChildren) {
    // An owner never ends with children still working (their reports would strand).
    const childBlock = await a.ports.liveChildren();
    if (childBlock) return { block: childBlock, reason: "children_running" };
    if (a.ports.absorbChildWrites) {
      // The children committed from their own runs; the pull request is the whole tree's.
      const merged = new Set(writtenPaths);
      await a.ports.absorbChildWrites(merged);
      if (merged.size !== writtenPaths.length) {
        writtenPaths = [...merged];
        absorbed = writtenPaths;
      }
    }
  }
  const bound = a.ports?.bound !== false;
  const wrote = bound && writtenPaths.length > 0;
  // A run bound to a repository (it has a way to read its committed files) is held to
  // the deliverable gate even before it has written anything: "only the PRD (or nothing)".
  const codeBound = bound && (wrote || a.ports?.read !== undefined || a.ports?.verify !== undefined);
  const verification = wrote && a.ports?.verify
    ? await a.ports.verify(writtenPaths)
    : wrote && a.ports?.read
      ? await verifyWrittenFiles(a.ports.read, writtenPaths)
      : null;
  // Branch CI is polled once static validation is clean; its decision is applied in
  // order below so a green/none result still falls through to honesty + anti-stub.
  let ci: CiFinishDecision | null = null;
  let ciPending = false;
  if (a.ports?.pollBranchCi && wrote && verification?.ok !== false) {
    ci = await a.ports.pollBranchCi({ pendingBlocks: gates.ciPendingBlocks, failureBlocks: gates.ciFailureBlocks });
    // A pending block is the one that spent a pending allowance.
    ciPending = ci.pendingBlocks > gates.ciPendingBlocks;
    gates.ciPendingBlocks = ci.pendingBlocks;
    gates.ciFailureBlocks = ci.failureBlocks;
    gates.ciVerified = ci.ciVerified;
  }
  // Completion evidence is bound to the exact diff: a passing CI decision computed for an
  // earlier revision is not evidence for this one. Unknown on either side ⇒ no opinion.
  let ciStale: { evidence: string; current: string } | null = null;
  if (ci && !ci.block && ci.revision && a.ports?.currentRevision) {
    const current = await a.ports.currentRevision();
    if (current && current !== ci.revision) {
      ciStale = { evidence: ci.revision, current };
      gates.ciVerified = false;
    }
  }
  // The run has just PERFORMED its verification action, so every turn a block below
  // forces is asked as `verify`. Idempotent, so a second blocked finish is a no-op.
  if (wrote) a.enterVerify();

  if (requiredSignoff && !gates.reviewVerdictRecorded) {
    const block = missingReviewVerdictMessage(requiredSignoff);
    return blocked("review_verdict_missing", block, { ...requiredSignoff }, block);
  }
  if (codeBound && !gates.noDeliverableBlocked && hasNoCodeDeliverable(writtenPaths)) {
    // A code-bound run is finishing with NO code deliverable: block ONCE and make it
    // self-review the requirements. A legitimate no-op run finishes on the retry.
    gates.noDeliverableBlocked = true;
    return blocked(
      "no_deliverable",
      "Before finishing: you have not committed any code changes for this task — only the PRD (or nothing) is on the branch. Re-read the task requirements and verify EACH is actually implemented. If work remains, use search_code/read_file to find the right place and write_file to implement it, then finish. If — and only if — this task genuinely requires no code change, call finish again and state explicitly why no change was needed.",
      {},
      "Blocked finish: no code deliverable — self-review required",
    );
  }
  if (verification && !verification.ok) {
    const block =
      `Cannot finish — changed-file validation found ${verification.errors.length} issue(s). ` +
      "Repair every issue, then finish again. This is a shell-free source policy, not a claim that the full project type-check ran.\n" +
      verification.errors.map((e) => `- ${e.path}${e.line ? `:${e.line}` : ""}${e.ruleId ? ` [${e.ruleId}]` : ""}: ${e.message}`).join("\n");
    return blocked("source_quality", block, { errors: verification.errors }, `Blocked finish: ${verification.errors.length} source/config quality issue(s)`);
  }
  if (ci?.block) {
    // Branch commit status / check-runs are this executor's build/type-check/test.
    // The timeline keeps its one reason ("branch_ci") for a red and a pending CI; the verdict NAMES a pending one, because
    // waiting on CI is nobody's failure and the cascade must not punish it.
    const recorded = await blocked("branch_ci", ci.block, { pendingBlocks: gates.ciPendingBlocks, failureBlocks: gates.ciFailureBlocks }, ci.block.slice(0, 300));
    return ciPending ? { ...recorded, reason: "branch_ci_pending" } : recorded;
  }
  if (ciStale) {
    const block =
      `Cannot finish — the green CI result belongs to a prior revision (${ciStale.evidence.slice(0, 7)}), not the current diff (${ciStale.current.slice(0, 7)}). ` +
      "Push your latest changes, then call run_checks to re-verify CI against the current diff, and finish again.";
    return blocked("branch_ci_stale", block, { evidenceRevision: ciStale.evidence, currentRevision: ciStale.current }, block.slice(0, 300));
  }
  if (summary && !gates.finishBlockedOnce && !gates.ciVerified && assertsUnrunVerification(summary)) {
    // The summary claims a check passed, but nothing was (or could be) run. Block once.
    gates.finishBlockedOnce = true;
    return {
      block: "You stated that a build/type-check/lint/test passed or is resolved, but this executor cannot run a local shell and in-run CI did not report success. Call run_checks (it polls branch CI) or finish again with a summary that does NOT claim a check passed.",
      reason: "honesty",
      ...(absorbed ? { writtenPaths: absorbed } : {}),
    };
  }
  if (wrote && gates.placeholderBlocks < MAX_PLACEHOLDER_FINISH_BLOCKS && a.ports?.scanPlaceholders) {
    // Refuse to ship placeholder/scaffold code: implement it for real or delete it.
    const scan = await a.ports.scanPlaceholders(writtenPaths);
    if (scan.flagged.length) {
      gates.placeholderBlocks += 1;
      return blocked(
        "placeholders",
        `Cannot finish — ${scan.flagged.length} committed file(s) still contain placeholder/stub code instead of a real implementation. ` +
          "Replace each stub with a working implementation that uses the existing infrastructure (search_code for it first), or if a file is dead code that should not ship in this PR, remove it with delete_file. Then call finish again.\n" +
          scan.flagged.map((f) => `- ${f.path}: ${f.markers.join("; ")}`).join("\n"),
        { files: scan.flagged },
        `Blocked finish: ${scan.flagged.map((f) => f.path).join(", ")}`,
      );
    }
  }
  if (wrote && a.ports?.recordClaim) {
    const claim = await a.ports.recordClaim(summary || a.output || `Completed changes to ${writtenPaths.join(", ")}`, writtenPaths);
    if (!claim.ok) {
      return {
        block: `Cannot finish — no structural evidence record supports this completion claim (${claim.error ?? "no evidence"}). Retry the successful write or verification, then finish again.`,
        reason: "claim_evidence",
        ...(absorbed ? { writtenPaths: absorbed } : {}),
      };
    }
  }
  return absorbed ? { block: null, writtenPaths: absorbed } : { block: null };
}
