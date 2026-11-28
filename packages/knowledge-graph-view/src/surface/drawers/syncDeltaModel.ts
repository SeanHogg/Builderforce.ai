/**
 * The Sync drawer's readings beyond the pipeline (`syncModel.ts`): the delta feed (commits
 * since the last review), the real excluded folders (the review recorded them in the same
 * `skipped` list as skipped files; they are told apart by reason), the rejected-upload count
 * the scene banner names, and the action a data source offers. Pure over what the host
 * reported; nothing is invented.
 */

import { fillTemplate } from '../../template';
import type { Commit, SkippedFile, SyncStatus } from '../../types';

export type DeltaState = 'pending' | 'applied';

export interface DeltaRow {
    sha: string;
    title: string;
    at: string;
    files: number;
    author?: string;
    /** `pending` = after the last review (not in the picture yet); `applied` = at or before it. */
    state: DeltaState;
}

export const MAX_DELTA_ROWS = 8;

/** A commit time as an instant (any offset, any spelling); an unreadable one sorts oldest. */
const instant = (iso: string): number => { const n = Date.parse(iso); return Number.isFinite(n) ? n : 0; };

/** The newest commits first, each marked against the last review. No review time ⇒ nothing is called applied. */
export function deltaFeed(commits: readonly Commit[], lastReviewedAt: string | undefined): DeltaRow[] {
    const reviewed = lastReviewedAt ? Date.parse(lastReviewedAt) : Number.NaN;
    return [...commits]
        .sort((a, b) => instant(b.at) - instant(a.at))
        .slice(0, MAX_DELTA_ROWS)
        .map((c) => ({
            sha: c.sha, title: c.title, at: c.at, files: c.refs.length,
            ...(c.author ? { author: c.author } : {}),
            state: Number.isFinite(reviewed) && instant(c.at) <= reviewed ? 'applied' as const : 'pending' as const,
        }));
}

/** How many commits are after the last review. */
export const pendingCount = (rows: readonly DeltaRow[]): number => rows.filter((r) => r.state === 'pending').length;

/** The recorded reason of a folder the walk left out (agent-tools `SkippedFolderReason`) and the label key naming it. */
export const FOLDER_REASONS = {
    'nested-checkout': 'nested',
    worktrees: 'worktrees',
    'local-state': 'local',
    'vendored-src': 'vendored',
} as const;
export type FolderKind = (typeof FOLDER_REASONS)[keyof typeof FOLDER_REASONS];

export interface ExcludedFolder { path: string; kind: FolderKind }

export interface SkippedSplit {
    files: SkippedFile[];
    folders: ExcludedFolder[];
}

/** A binary file stored as an asset node is stored, not skipped: a host that still records it in the skipped list does not make it "not stored". */
export const isAssetSkip = (s: SkippedFile): boolean => s.reason === 'asset' || s.reason === 'binary';

/** The skipped list without the stored assets: what is really not stored. */
export const notStored = (skipped: readonly SkippedFile[]): SkippedFile[] => skipped.filter((s) => !isAssetSkip(s));

/** The review's one skipped list, split into skipped files and the folders it never read. Stored assets are in neither. */
export function splitSkipped(skipped: readonly SkippedFile[]): SkippedSplit {
    const out: SkippedSplit = { files: [], folders: [] };
    for (const s of notStored(skipped)) {
        const kind = (FOLDER_REASONS as Record<string, FolderKind | undefined>)[s.reason];
        if (kind) out.folders.push({ path: s.path, kind }); else out.files.push(s);
    }
    return out;
}

export type SourceRow = SyncStatus['sources'][number];

/** What a data source offers. `compose` asks the agent; `record` has the host run the tests with the recorder on; `panel` opens a drawer. */
export type SourceAction =
    | { kind: 'compose'; label: 'actionSetUpV8'; request: 'setUpV8Request' }
    | { kind: 'record'; label: 'actionTurnOn' | 'actionRecordAgain' | 'actionTryAgain' }
    | { kind: 'stop'; label: 'actionStop' }
    | { kind: 'panel'; label: 'actionGenerate'; panel: 'api' }
    | { kind: 'none' };

/** The label keys the traces row's words come from. */
export type SourceNoteLabels = Record<
    'tracesRunsOne' | 'tracesRunsOther' | 'tracesUnparsed' | 'tracesRecording' | 'tracesNoTests' | 'tracesUnsupportedRunner' | 'tracesFailedToStart' | 'tracesDependenciesMissing' | 'tracesNoTraces' | 'tracesNoNewTraces' | 'tracesDesktopOnly',
    string
>;

/** `at` is later than `latest` (no `latest` ⇒ nothing to be older than); a time that cannot be read is not newer. */
function isNewer(at: string, latest: string | undefined): boolean {
    const a = Date.parse(at);
    if (Number.isNaN(a)) return false;
    const l = latest ? Date.parse(latest) : NaN;
    return Number.isNaN(l) || a > l;
}

/**
 * What a source row says under its name: the traces row from its structured fields (recording now, why the last recording
 * did not produce traces, runs, newest, unreadable lines), any other row its host `note`. `canRecord`: the host can run the tests.
 */
export function sourceNote(src: SourceRow, t: SourceNoteLabels, canRecord: boolean): string | undefined {
    if (src.id !== 'traces') return src.note;
    if (src.recording) return t.tracesRecording;
    const last = src.lastRecording;
    const problem = last?.problem === 'no-tests' ? t.tracesNoTests
        : last?.problem === 'unsupported-runner' ? t.tracesUnsupportedRunner
            : last?.problem === 'failed-to-start' ? t.tracesFailedToStart
                : last?.problem === 'dependencies-missing' ? t.tracesDependenciesMissing
                    : undefined;
    if (src.state === 'collected') {
        // Traces are there, but the LAST recording did not add to them: its problem, or a failed run newer than the newest trace.
        if (problem) return problem;
        if (last?.exitCode !== undefined && last.exitCode !== 0 && isNewer(last.at, src.latest)) return fillTemplate(t.tracesNoNewTraces, { code: String(last.exitCode) });
    }
    if (src.state === 'absent') {
        if (problem) return problem;
        if (last?.exitCode !== undefined) return fillTemplate(t.tracesNoTraces, { code: String(last.exitCode) });
        if (src.unparsed) return fillTemplate(t.tracesUnparsed, { count: src.unparsed.toLocaleString() });
        return canRecord ? undefined : t.tracesDesktopOnly;
    }
    if (!src.runs) return undefined;
    const at = src.latest ? new Date(src.latest) : null;
    const when = at && !Number.isNaN(at.getTime()) ? at.toLocaleDateString(undefined, { dateStyle: 'medium' }) : '';
    return fillTemplate(src.runs === 1 ? t.tracesRunsOne : t.tracesRunsOther, { count: src.runs.toLocaleString(), when });
}

/**
 * The traces row's one action: Stop while recording (so a run that hangs can always be ended), Record again once files are
 * there (collected, or present but unreadable: a new recording replaces them), Try again after a refusal (the person may have
 * fixed it: tests added, dependencies installed) or a run that wrote nothing, else Turn on.
 */
function tracesAction(src: SourceRow, canStop: boolean): SourceAction {
    if (src.recording) return canStop ? { kind: 'stop', label: 'actionStop' } : { kind: 'none' };
    if (src.state === 'collected' || src.unparsed) return { kind: 'record', label: 'actionRecordAgain' };
    const last = src.lastRecording;
    return { kind: 'record', label: last?.problem !== undefined || last?.exitCode !== undefined ? 'actionTryAgain' : 'actionTurnOn' };
}

/** `canRecord`: the source can run the tests (`recordTraces`); without it the traces row has no button. `canStop`: it can end a run (`stopRecording`). */
export function sourceAction(src: SourceRow, canRecord: boolean, canStop: boolean): SourceAction {
    if (src.id === 'coverage' && src.state !== 'collected') return { kind: 'compose', label: 'actionSetUpV8', request: 'setUpV8Request' };
    if (src.id === 'traces') return canRecord ? tracesAction(src, canStop) : { kind: 'none' };
    if (src.id === 'openapi' && src.state !== 'collected') return { kind: 'panel', label: 'actionGenerate', panel: 'api' };
    return { kind: 'none' };
}
