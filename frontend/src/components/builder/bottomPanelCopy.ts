/**
 * What the workspace bottom panel's Copy action puts on the clipboard for the tab that is
 * showing. Pure, so the panel only wires it to the shared `CopyButton`.
 *
 * - Terminal: the whole scrollback (run, checks, publish build and shell), as plain text.
 * - Problems: every recorded failure in the SAME format the agent reads
 *   ({@link formatBuildFailureList}), so a pasted report matches what the agent was told.
 * - Console: the entries the current filter shows, one `[level] text` line each
 *   (`[level ×n] text` for a collapsed repeat).
 */
import { formatBuildFailureList, type BuildFailure } from '@/lib/buildDiagnostics';
import { formatConsoleEntry, matchesConsoleFilter, type ConsoleEntry, type ConsoleFilter } from '@/lib/previewConsole';
import type { BottomPanelTab } from '@/lib/workspace/workspaceCommands';

/** The console entries the filter shows, one line each, in the store's own line format ({@link formatConsoleEntry}). */
export function formatConsoleForCopy(entries: readonly ConsoleEntry[], filter: ConsoleFilter): string {
  return entries
    .filter((entry) => matchesConsoleFilter(entry.level, filter))
    .map(formatConsoleEntry)
    .join('\n');
}

export interface BottomPanelCopySources {
  readTerminal: () => string;
  failures: readonly BuildFailure[];
  consoleEntries: readonly ConsoleEntry[];
  consoleFilter: ConsoleFilter;
}

/**
 * Whether the tab showing has anything to copy — Copy is disabled otherwise, so it never
 * says "Copied" for an empty clipboard write. The terminal counts once its xterm has
 * loaded (it always prints its banner); Problems and Console by what they show.
 */
export function bottomPanelHasCopyText(
  tab: BottomPanelTab,
  { terminalReady, failures, consoleEntries, consoleFilter }: Omit<BottomPanelCopySources, 'readTerminal'> & { terminalReady: boolean },
): boolean {
  switch (tab) {
    case 'terminal': return terminalReady;
    case 'problems': return failures.length > 0;
    case 'console': return consoleEntries.some((entry) => matchesConsoleFilter(entry.level, consoleFilter));
  }
}

export function bottomPanelCopyText(tab: BottomPanelTab, sources: BottomPanelCopySources): string {
  switch (tab) {
    case 'terminal': return sources.readTerminal();
    case 'problems': return formatBuildFailureList(sources.failures);
    case 'console': return formatConsoleForCopy(sources.consoleEntries, sources.consoleFilter);
  }
}
