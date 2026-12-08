/**
 * Canvas build evidence (DEFER-G015) — the capture at the failure point.
 *
 * A Canvas turn ran `canvas_run_build_command`, it exited 1 four times, and the preview
 * still served unstyled HTML with "Block preview on failed checks" on. Nobody could say why:
 * the output lived only in the terminal and the Problems detail, and the copyable
 * diagnostics report carried neither, and nothing recorded what the preview gate decided.
 *
 * Two bounded records, kept here and read by the ONE canvas diagnostics section:
 *   - a build FAILURE: the command, exit code, the output tail and the Problems rows
 *     that build produced;
 *   - a preview GATE decision: allowed or blocked, why, and the checks it saw.
 *
 * In memory and keyed by workspace for the life of the tab, like `buildDiagnostics` (a
 * stale failure outliving the tab would misreport a workspace that has since been fixed).
 * Capturing here is ADDITIVE: the failure is still recorded in `buildDiagnostics` (the
 * Problems ledger) and reported where it was before; this only keeps the evidence.
 */

import { readBuildFailures, subscribeBuildFailures } from '@/lib/buildDiagnostics';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';

/** @internal test-only. Most recent records kept per workspace, per kind. */
export const MAX_EVIDENCE_RECORDS = 5;
/** @internal test-only. Output lines kept from the END of a failed command's output. */
export const MAX_OUTPUT_LINES = 200;
/** @internal test-only. Output characters kept from the END of a failed command's output. */
export const MAX_OUTPUT_CHARS = 16 * 1024;
/** @internal test-only. Distinct failed commands the preview gate remembers per workspace. */
export const MAX_UNRESOLVED_COMMANDS = 20;

/** @internal test-only. */
export const OUTPUT_TRUNCATION_MARKER = '… [earlier output truncated] …';

interface BuildEvidenceProblem {
  source: string;
  /** File and line as the build gave them (`src/App.jsx:12:3`), when it did. */
  at?: string;
  message: string;
  severity: 'error';
  detail?: string;
}

export interface CanvasBuildFailureRecord {
  workspaceId: string;
  at: number;
  command: string | null;
  exitCode: number | null;
  /** Tail of stdout+stderr, capped by {@link tailCap}. */
  output: string;
  problems: BuildEvidenceProblem[];
}

interface GateCheckSeen {
  label: string;
  status: 'pass' | 'fail' | 'skip';
  detail?: string;
}

export interface PreviewGateRecord {
  workspaceId: string;
  at: number;
  allowed: boolean;
  gateEnabled: boolean;
  reason: string;
  checks: GateCheckSeen[];
  /** How many build failures the Problems ledger held when the gate decided. */
  buildFailuresSeen: number;
}

export interface CanvasBuildEvidence {
  failures: CanvasBuildFailureRecord[];
  gates: PreviewGateRecord[];
}

const failures = new Map<string, CanvasBuildFailureRecord[]>();
const gates = new Map<string, PreviewGateRecord[]>();
interface UnresolvedFailure {
  /** Position in the evidence sequence; a clean Check clears only what it started after. */
  seq: number;
  record: CanvasBuildFailureRecord;
}

/**
 * Failures with no later success of the same command, keyed workspace → command: the
 * preview gate's input. Its own, larger cap (a distinct command per entry) so an evicted
 * evidence record can never silently unblock the gate.
 */
const unresolved = new Map<string, Map<string, UnresolvedFailure>>();
let sequence = 0;

/** The evidence sequence now. Capture it when a Check starts; see {@link clearUnresolvedBuildFailures}. */
export function evidenceSeq(): number {
  return sequence;
}

// The Problems ledger is the authority on what is still wrong: when it is cleared ("Clear
// problems", a new run starting) nothing the gate remembers can outlive it. (A source edit
// does NOT clear the ledger — it only marks its failures stale — so it does not clear this.)
subscribeBuildFailures((workspaceId) => {
  if (readBuildFailures(workspaceId).length === 0) unresolved.delete(String(workspaceId));
});

/** The Problems rows (the `buildDiagnostics` ledger) a workspace holds right now. */
export function problemsForEvidence(workspaceId: WorkspaceId): BuildEvidenceProblem[] {
  return readBuildFailures(workspaceId).map((failure) => ({
    source: failure.source,
    ...(failure.at ? { at: failure.at } : {}),
    message: failure.count > 1 ? `${failure.message} (×${failure.count})` : failure.message,
    severity: 'error' as const,
    ...(failure.detail ? { detail: failure.detail } : {}),
  }));
}

/** @internal test-only export. Keep the END of the output (where the cause is), bounded by lines and characters. */
export function tailCap(text: string): string {
  const lines = text.replace(/\r\n/g, '\n').trimEnd().split('\n');
  let truncated = lines.length > MAX_OUTPUT_LINES;
  let out = truncated ? lines.slice(lines.length - MAX_OUTPUT_LINES).join('\n') : lines.join('\n');
  if (out.length > MAX_OUTPUT_CHARS) {
    out = out.slice(out.length - MAX_OUTPUT_CHARS);
    truncated = true;
  }
  return truncated ? `${OUTPUT_TRUNCATION_MARKER}\n${out}` : out;
}

function push<T>(map: Map<string, T[]>, key: string, record: T): void {
  const list = map.get(key) ?? [];
  list.push(record);
  if (list.length > MAX_EVIDENCE_RECORDS) list.splice(0, list.length - MAX_EVIDENCE_RECORDS);
  map.set(key, list);
}

/**
 * Keep the evidence of a failed build. A failure `blocksPreview` unless it is a timeout (how a
 * dev server is stopped here) or a Stop: those stay in the evidence and the Problems ledger but
 * never gate the preview.
 */
export function recordCanvasBuildFailure(
  workspace: WorkspaceId,
  input: { command?: string; exitCode?: number; output: string; problems: BuildEvidenceProblem[]; blocksPreview?: boolean },
): void {
  const workspaceId = String(workspace);
  const record: CanvasBuildFailureRecord = {
    workspaceId,
    at: Date.now(),
    command: input.command ?? null,
    exitCode: input.exitCode ?? null,
    output: tailCap(input.output),
    problems: input.problems,
  };
  push(failures, workspaceId, record);
  sequence += 1;
  if (input.blocksPreview === false) return;
  const byCommand = unresolved.get(workspaceId) ?? new Map<string, UnresolvedFailure>();
  const key = record.command ?? '';
  byCommand.delete(key); // a repeat moves to the newest position
  byCommand.set(key, { seq: sequence, record });
  while (byCommand.size > MAX_UNRESOLVED_COMMANDS) byCommand.delete(byCommand.keys().next().value as string);
  unresolved.set(workspaceId, byCommand);
}

/**
 * A command that exited 0 resolves the failures recorded for the SAME command (the agent
 * fixed it and re-ran it), so the preview gate stops blocking on them. A different command's
 * success proves nothing about the build that failed.
 */
export function recordCanvasBuildSuccess(workspace: WorkspaceId, command?: string): void {
  unresolved.get(String(workspace))?.delete(command ?? '');
}

/** Build failures not yet followed by a successful run of the same command: what the preview gate reads. */
export function readUnresolvedBuildFailures(workspace: WorkspaceId): CanvasBuildFailureRecord[] {
  return [...(unresolved.get(String(workspace))?.values() ?? [])].map((entry) => entry.record);
}

/**
 * A clean Check clears ALL build failures recorded before it started (it type-checks, builds and
 * lints the whole project, so it supersedes any earlier failed build). Pass the {@link evidenceSeq}
 * captured when the Check began: a failure recorded while it ran is newer than its verdict and stays.
 */
export function clearUnresolvedBuildFailures(workspace: WorkspaceId, since = Number.POSITIVE_INFINITY): void {
  const byCommand = unresolved.get(String(workspace));
  if (!byCommand) return;
  for (const [command, entry] of byCommand) if (entry.seq <= since) byCommand.delete(command);
}

/** A workspace was disposed: nothing captured for it may outlive it. */
export function forgetWorkspaceEvidence(workspace: WorkspaceId): void {
  const workspaceId = String(workspace);
  failures.delete(workspaceId);
  gates.delete(workspaceId);
  unresolved.delete(workspaceId);
}

export function recordPreviewGateDecision(workspace: WorkspaceId, input: Omit<PreviewGateRecord, 'workspaceId' | 'at'>): void {
  const workspaceId = String(workspace);
  push(gates, workspaceId, { ...input, workspaceId, at: Date.now() });
}

/** Everything captured this tab session, oldest first. */
export function readCanvasBuildEvidence(): CanvasBuildEvidence {
  const byTime = <T extends { at: number }>(a: T, b: T) => a.at - b.at;
  return {
    failures: [...failures.values()].flat().sort(byTime),
    gates: [...gates.values()].flat().sort(byTime),
  };
}

/** @internal test-only. */
export function resetCanvasBuildEvidence(): void {
  failures.clear();
  gates.clear();
  unresolved.clear();
}
