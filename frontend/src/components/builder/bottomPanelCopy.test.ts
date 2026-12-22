import { describe, expect, it } from 'vitest';
import { formatBuildFailureList, type BuildFailure } from '@/lib/buildDiagnostics';
import type { ConsoleEntry } from '@/lib/previewConsole';
import { bottomPanelCopyText, bottomPanelHasCopyText, formatConsoleForCopy } from './bottomPanelCopy';

const entry = (id: number, level: ConsoleEntry['level'], text: string, count = 1): ConsoleEntry => ({ id, level, text, at: id, lastAt: id, count });
const failure = (over: Partial<BuildFailure>): BuildFailure => ({ source: 'build', message: 'boom', firstSeen: 1, lastSeen: 1, count: 1, ...over });

describe('formatConsoleForCopy', () => {
  const entries = [entry(1, 'error', 'boom'), entry(2, 'log', 'hello'), entry(3, 'warn', 'careful', 3)];

  it('copies every entry as [level] text lines under "all"', () => {
    expect(formatConsoleForCopy(entries, 'all')).toBe('[error] boom\n[log] hello\n[warn ×3] careful');
  });

  it('regression: copies only the entries the filter shows', () => {
    expect(formatConsoleForCopy(entries, 'errors')).toBe('[error] boom');
    expect(formatConsoleForCopy(entries, 'warnings')).toBe('[warn ×3] careful');
  });

  it('is empty when nothing is shown', () => {
    expect(formatConsoleForCopy([], 'all')).toBe('');
  });
});

describe('bottomPanelCopyText', () => {
  const failures = [
    failure({ command: 'npm run build', message: 'Cannot find module x', detail: 'src/a.ts:1' }),
    failure({ source: 'runtime', message: 'x is undefined', at: 'main.js:4' }),
  ];
  const sources = { readTerminal: () => '$ npm run dev\nready', failures, consoleEntries: [entry(1, 'info', 'hi')], consoleFilter: 'all' as const };

  it('regression: copies the tab showing — terminal buffer, problems report, console lines', () => {
    expect(bottomPanelCopyText('terminal', sources)).toBe('$ npm run dev\nready');
    expect(bottomPanelCopyText('problems', sources)).toBe(formatBuildFailureList(failures));
    expect(bottomPanelCopyText('console', sources)).toBe('[info] hi');
  });

  it('regression: there is nothing to copy for an unloaded terminal, no problems, or a console filter that shows nothing', () => {
    const empty = { terminalReady: false, failures: [], consoleEntries: [entry(1, 'log', 'hi')], consoleFilter: 'errors' as const };
    expect(bottomPanelHasCopyText('terminal', empty)).toBe(false);
    expect(bottomPanelHasCopyText('problems', empty)).toBe(false);
    expect(bottomPanelHasCopyText('console', empty)).toBe(false);

    const full = { terminalReady: true, failures, consoleEntries: [entry(1, 'error', 'boom')], consoleFilter: 'errors' as const };
    expect(bottomPanelHasCopyText('terminal', full)).toBe(true);
    expect(bottomPanelHasCopyText('problems', full)).toBe(true);
    expect(bottomPanelHasCopyText('console', full)).toBe(true);
  });

  it('the problems text carries source, command, message, location and detail', () => {
    const text = bottomPanelCopyText('problems', sources);
    for (const part of ['BUILD', 'npm run build', 'Cannot find module x', 'src/a.ts:1', 'RUNTIME', 'x is undefined', 'main.js:4']) {
      expect(text).toContain(part);
    }
  });
});
