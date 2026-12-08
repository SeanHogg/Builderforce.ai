/**
 * The preview gate's ONE decision (DEFER-G015).
 *
 * "Block preview on failed checks" used to read only `runProjectChecks` results, so a failed
 * agent build (`canvas_run_build_command` exiting non-zero) never blocked the preview and an
 * unstyled, broken build was served. The verdict now weighs both: the check results AND the
 * agent build failures not yet followed by a successful run of the same command.
 *
 * The verdict is computed by one pure function that only {@link evaluatePreviewGate} uses; the
 * run and the agent's launch both call that, and it records the verdict it used, so the copied
 * diagnostics never disagree with the gate.
 */

import { readBuildFailures } from '@/lib/buildDiagnostics';
import type { CheckResult } from '@/lib/browserRuntime/projectChecks';
import {
  readUnresolvedBuildFailures,
  recordPreviewGateDecision,
  type CanvasBuildFailureRecord,
} from '@/lib/canvasBuildEvidence';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';

export interface PreviewGateVerdict {
  /** Anything failed: a check, or an unresolved agent build. */
  failed: boolean;
  /** The gate is on and something failed: the preview must not be served. */
  blocked: boolean;
  /** Failed check labels then failed build commands, comma-joined (the blocked message's `summary`). */
  summary: string;
  /** Human reason recorded with the decision. */
  reason: string;
}

/** What a failed build is called in the summary: its command, else "build". */
const buildLabel = (record: Pick<CanvasBuildFailureRecord, 'command'>): string => record.command ?? 'build';

function previewGateVerdict(
  checks: ReadonlyArray<CheckResult> | null,
  buildFailures: ReadonlyArray<Pick<CanvasBuildFailureRecord, 'command'>>,
  gateEnabled: boolean,
): PreviewGateVerdict {
  const checkLabels = (checks ?? []).filter((check) => check.status === 'fail').map((check) => check.label);
  const buildLabels = [...new Set(buildFailures.map(buildLabel))];
  const failed = checkLabels.length + buildLabels.length > 0;
  const blocked = failed && gateEnabled;
  const summary = [...checkLabels, ...buildLabels].join(', ');
  if (!failed) {
    return { failed, blocked, summary, reason: checks ? 'no failed checks or builds' : 'no check results yet' };
  }
  const what = [
    checkLabels.length ? `failed checks (${checkLabels.join(', ')})` : '',
    buildLabels.length ? `failed agent builds (${buildLabels.join(', ')})` : '',
  ].filter(Boolean).join(' and ');
  return { failed, blocked, summary, reason: gateEnabled ? `blocked: ${what}` : `gate off: served despite ${what}` };
}

/** The verdict for a workspace right now, recorded as the gate's decision. */
export function evaluatePreviewGate(
  workspace: WorkspaceId,
  checks: ReadonlyArray<CheckResult> | null,
  gateEnabled: boolean,
): PreviewGateVerdict {
  const verdict = previewGateVerdict(checks, readUnresolvedBuildFailures(workspace), gateEnabled);
  recordPreviewGateDecision(workspace, {
    allowed: !verdict.blocked,
    gateEnabled,
    reason: verdict.reason,
    checks: (checks ?? []).map(({ label, status, detail }) => ({ label, status, ...(detail ? { detail } : {}) })),
    buildFailuresSeen: readBuildFailures(workspace).filter((failure) => failure.source === 'build').length,
  });
  return verdict;
}
