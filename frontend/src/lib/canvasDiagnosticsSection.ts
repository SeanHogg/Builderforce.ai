import { capText, line, windowRows } from '@builderforce/diagnostics-report';
import { journalGaps, summarizeTimings, type CanvasAction } from './canvasActionJournal';
import type { CanvasBuildEvidence } from './canvasBuildEvidence';
import { canvasBuildEvidenceLines, type BuildEvidenceLabels } from './canvasBuildEvidenceSection';
import { previewConsoleLines, type PreviewConsoleWorkspace } from './previewConsoleSection';
import {
  canvasDeliverableLines,
  canvasObjectKindSummary,
  canvasObjectLines,
  type CreationCanvasDiagnosticsObject,
} from './creationCanvasDiagnostics';

/**
 * The Creation Canvas SURFACE SECTION of the one shared diagnostics report (PRD 51).
 *
 * The report is the shared one — `gatherChatDiagnostics` (identity, build, plan, wiring) +
 * `buildBrainTriageReport` (verdict, likely cause, run summary, trace, transcript) — and
 * this appends the facts only the canvas knows: the board's objects and the action journal. Model completions,
 * finish reasons and truncations come from the run trace in the shared triage. It is NOT a second report format and derives no verdict.
 *
 * PURE. The body is English except the build-evidence block, whose labels the caller supplies.
 */

export interface CanvasDiagnosticsSectionInput {
  sessionId: string;
  title: string;
  persistence: 'local' | 'server';
  role: string;
  revision: number;
  realtimeState: string;
  objects: CreationCanvasDiagnosticsObject[];
  connectionCount: number;
  selectedObjectIds: string[];
  hiddenObjectCount: number;
  lockedObjectCount: number;
  redactedObjectCount: number;
  canonicalResourceCount: number;
  memberCount: number;
  pendingInvitationCount: number;
  /** Whether the in-memory graph differs from what was last persisted. */
  unsavedChanges?: boolean | null;
  saveInFlight?: boolean | null;
  undoDepth?: number | null;
  brain: { scope: string; thinking: boolean; proposedChangeCount: number; actionCount: number };
  /** What the person and the agent actually DID, with durations (`canvasActionJournal`). */
  actions?: CanvasAction[];
  /** How many objects the last Brain turn could actually see. */
  scopedObjectCount?: number;
  /** Build failures (output tail + Problems) and preview-gate decisions (`canvasBuildEvidence`). */
  buildEvidence?: CanvasBuildEvidence;
  /** The words of the build-evidence block, read from the catalog by the caller; absent ⇒ English. */
  buildEvidenceLabels?: BuildEvidenceLabels;
  /** The running app's console errors and warnings, per workspace (`previewConsole`). */
  previewConsole?: readonly PreviewConsoleWorkspace[];
}

const ACTION_HEAD = 6;
const ACTION_TAIL = 40;

/**
 * The canvas section, as lines to append to the shared report. Starts with a rule line so a
 * reader sees where the shared report ends and the surface facts begin.
 */
export function canvasDiagnosticsSection(input: CanvasDiagnosticsSectionInput): string[] {
  const actions = input.actions ?? [];
  const scopedObjectCount = input.scopedObjectCount ?? input.objects.length;
  // Journal findings only (a turn still pending, a scope narrower than the board…). Truncation
  // and malformed-call verdicts are NOT re-derived here: the shared triage owns them.
  const gaps = journalGaps(actions, {
    objectCount: input.objects.length,
    scope: input.brain.scope,
    scopedObjectCount,
  });
  const objectRows = canvasObjectLines(input.objects);
  const deliverables = canvasDeliverableLines(input.objects);
  const timingRows = summarizeTimings(actions).map((row) => `  ${row.label} · n=${row.count}${row.pending ? ` · pending=${row.pending}` : ''}${row.failed ? ` · FAILED=${row.failed}` : ''} · p50=${row.p50Ms == null ? 'n/a' : `${row.p50Ms}ms`} · max=${row.maxMs == null ? 'n/a' : `${row.maxMs}ms`}`);
  const actionRows = actions.map((action) => `[${action.at}] ${action.kind}/${action.label}${action.durationMs == null ? ' (never completed)' : ` ${action.durationMs}ms`}${action.ok === false ? ' FAILED' : ''}${action.detail ? ` — ${capText(action.detail, 200)}` : ''}`);

  return [
    `=== Canvas surface — ${input.title} ===`,
    line('sessionId', input.sessionId),
    line('persistence', input.persistence),
    line('role', input.role),
    '',
    '-- Canvas gaps --',
    ...(gaps.length ? gaps.map((gap) => `  • ${gap}`) : ['  (none detected)']),
    '',
    '-- Canvas session state --',
    line('revision', input.revision),
    line('realtimeState', input.realtimeState),
    line('members', input.memberCount),
    line('pendingInvitations', input.pendingInvitationCount),
    line('objects', input.objects.length),
    line('connections', input.connectionCount),
    line('canonicalResources', input.canonicalResourceCount),
    line('hiddenObjects', input.hiddenObjectCount),
    line('lockedObjects', input.lockedObjectCount),
    line('redactedObjects', input.redactedObjectCount),
    line('unsavedChanges', input.unsavedChanges ?? null),
    line('saveInFlight', input.saveInFlight ?? null),
    line('undoDepth', input.undoDepth ?? null),
    line('selectedObjectIds', input.selectedObjectIds.join(', ') || null),
    line('objectKinds', canvasObjectKindSummary(input.objects) || null),
    '',
    '-- Canvas objects --',
    ...(objectRows.length ? objectRows : ['  (none)']),
    '',
    '-- Delivered outputs (provider-attributed) --',
    ...(deliverables.length ? deliverables : ['(none)']),
    '',
    '-- Canvas timings --',
    ...(timingRows.length ? timingRows : ['  (no timed actions recorded)']),
    '',
    `-- Canvas actions (${actions.length}) --`,
    ...(actionRows.length
      ? windowRows(actionRows, { head: ACTION_HEAD, tail: ACTION_TAIL, note: (elided) => [`… ${elided} earlier actions elided …`] })
      : ['  (none recorded)']),
    '',
    ...canvasBuildEvidenceLines(input.buildEvidence, input.buildEvidenceLabels),
    '',
    ...previewConsoleLines(input.previewConsole),
    '',
    '-- Canvas Brain --',
    line('scope', input.brain.scope),
    // The number whose absence let a scoped turn's answer read as a statement about the whole board.
    line('objectsVisibleToTurn', `${scopedObjectCount} of ${input.objects.length}`),
    line('thinking', input.brain.thinking),
    line('availableCanvasActions', input.brain.actionCount),
    line('proposedChangesAwaitingReview', input.brain.proposedChangeCount),
  ];
}
