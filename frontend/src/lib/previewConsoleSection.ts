import { capText } from '@builderforce/diagnostics-report';
import { formatConsoleEntry, type ConsoleEntry } from './previewConsole';

/**
 * The PREVIEW CONSOLE block of the one diagnostics report: the errors and warnings the
 * running app printed (`previewConsole`, the bottom panel's Console tab), per workspace.
 * A section module of its own, composed by `canvasDiagnosticsSection`, so the report
 * builder does not grow a block for every store it reads.
 *
 * Only errors and warnings: the log/info/debug lines are the app talking to itself, and a
 * render loop can fill the store with them. WHICH workspaces: the caller's own (`workspaceIds`)
 * when it knows them; otherwise the {@link MAX_WORKSPACES} most recently active — the store is
 * the tab's, and a workspace opened an hour ago on another board is not this report's subject.
 * Bounded to the newest {@link MAX_ROWS} per workspace; a multi-line message (a stack) is folded
 * onto its row before it is capped, so one entry is one line. PURE; English, like the rest of
 * the canvas section.
 */

/** @internal test-only. Newest error/warning rows kept per workspace. */
export const MAX_ROWS = 30;
/** @internal test-only. Most recently active workspaces reported when the caller names none. */
export const MAX_WORKSPACES = 3;
const MAX_ROW_CHARS = 400;

export interface PreviewConsoleWorkspace {
  workspaceId: string;
  entries: ConsoleEntry[];
}

const problemsOf = (entries: readonly ConsoleEntry[]) => entries.filter((entry) => entry.level === 'error' || entry.level === 'warn');
const latestAt = (entries: readonly ConsoleEntry[]) => entries.reduce((max, entry) => Math.max(max, entry.lastAt), 0);
const oneLine = (text: string) => text.replace(/\s*\r?\n\s*/g, ' ⏎ ');

/** The workspaces the block reports: the named ones, else the most recently active with something to report. */
function reported(workspaces: readonly PreviewConsoleWorkspace[], workspaceIds?: readonly string[]): PreviewConsoleWorkspace[] {
  const withProblems = workspaces.filter((workspace) => problemsOf(workspace.entries).length > 0);
  if (workspaceIds) return withProblems.filter((workspace) => workspaceIds.includes(workspace.workspaceId));
  return [...withProblems].sort((a, b) => latestAt(b.entries) - latestAt(a.entries)).slice(0, MAX_WORKSPACES);
}

export function previewConsoleLines(workspaces: readonly PreviewConsoleWorkspace[] | undefined, workspaceIds?: readonly string[]): string[] {
  const rows: string[] = [];
  for (const { workspaceId, entries } of reported(workspaces ?? [], workspaceIds)) {
    const problems = problemsOf(entries);
    const kept = problems.slice(-MAX_ROWS);
    rows.push(`  workspace ${workspaceId} · ${problems.length} error/warning row(s)${problems.length > kept.length ? ` · newest ${kept.length} shown` : ''}`);
    for (const entry of kept) rows.push(`    [${new Date(entry.lastAt).toISOString()}] ${capText(oneLine(formatConsoleEntry(entry)), MAX_ROW_CHARS)}`);
  }
  return ['-- Preview console (errors & warnings, newest last) --', ...(rows.length ? rows : ['  (none recorded)'])];
}
