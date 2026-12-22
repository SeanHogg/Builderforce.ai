import { afterEach, describe, expect, it } from 'vitest';
import { clearConsoleEntries, readAllConsoleEntries, recordConsoleMessage, type ConsoleEntry } from './previewConsole';
import { MAX_ROWS, MAX_WORKSPACES, previewConsoleLines } from './previewConsoleSection';
import { canvasDiagnosticsSection } from './canvasDiagnosticsSection';

const entry = (level: ConsoleEntry['level'], text: string, n = 0): ConsoleEntry => ({ id: n, level, text, at: n, lastAt: n, count: 1 });

describe('previewConsoleLines', () => {
  afterEach(() => clearConsoleEntries('local:console-section-test'));

  it('lists only errors and warnings, per workspace, and says when nothing was recorded', () => {
    const out = previewConsoleLines([{ workspaceId: 'local:a', entries: [entry('log', 'hello'), entry('error', 'Boom'), entry('warn', 'Careful')] }]).join('\n');
    expect(out).toContain('-- Preview console (errors & warnings, newest last) --');
    expect(out).toContain('workspace local:a · 2 error/warning row(s)');
    expect(out).toContain('[error] Boom');
    expect(out).toContain('[warn] Careful');
    expect(out).not.toContain('hello');
    expect(previewConsoleLines(undefined)).toEqual(['-- Preview console (errors & warnings, newest last) --', '  (none recorded)']);
  });

  it('keeps the newest rows when a workspace logged more than the cap', () => {
    const entries = Array.from({ length: MAX_ROWS + 5 }, (_, i) => entry('error', `e${i}`, i));
    const out = previewConsoleLines([{ workspaceId: '7', entries }]).join('\n');
    expect(out).toContain(`newest ${MAX_ROWS} shown`);
    expect(out).toContain(`e${MAX_ROWS + 4}`);
    expect(out).not.toMatch(/\[error\] e0$/m);
  });

  it('regression: reports only the most recently active workspaces when the caller names none, and only the named ones when it does', () => {
    const workspaces = Array.from({ length: MAX_WORKSPACES + 2 }, (_, i) => ({ workspaceId: `local:w${i}`, entries: [entry('error', `from w${i}`, (i + 1) * 1000)] }));
    const out = previewConsoleLines(workspaces).join('\n');
    // Newest first by lastAt: the last MAX_WORKSPACES are kept, the oldest are dropped.
    for (let i = 2; i < MAX_WORKSPACES + 2; i += 1) expect(out).toContain(`workspace local:w${i} `);
    expect(out).not.toContain('workspace local:w0 ');
    expect(out).not.toContain('workspace local:w1 ');
    const named = previewConsoleLines(workspaces, ['local:w0']).join('\n');
    expect(named).toContain('workspace local:w0 ');
    expect(named).not.toContain('workspace local:w4 ');
  });

  it('regression: folds a multi-line message (a stack) onto its one row before capping it', () => {
    const out = previewConsoleLines([{ workspaceId: 'local:s', entries: [entry('error', 'TypeError: boom\n    at App (App.jsx:3)\n    at render', 5)] }]);
    const row = out.find((line) => line.includes('TypeError: boom'))!;
    expect(row).toContain('TypeError: boom ⏎ at App (App.jsx:3) ⏎ at render');
    expect(out.some((line) => line.trim().startsWith('at App'))).toBe(false);
  });

  it('regression: the one report\'s Canvas section carries what the preview console recorded', () => {
    recordConsoleMessage('local:console-section-test', { level: 'error', text: 'Uncaught TypeError: x is undefined' });
    const workspaces = readAllConsoleEntries().filter((w) => w.workspaceId === 'local:console-section-test');
    expect(workspaces).toHaveLength(1);
    const out = canvasDiagnosticsSection({
      sessionId: 's', title: 'T', persistence: 'local', role: 'owner', revision: 1, realtimeState: 'local',
      objects: [], connectionCount: 0, selectedObjectIds: [], hiddenObjectCount: 0, lockedObjectCount: 0, redactedObjectCount: 0,
      canonicalResourceCount: 0, memberCount: 1, pendingInvitationCount: 0,
      brain: { scope: 'canvas', thinking: false, proposedChangeCount: 0, actionCount: 0 },
      previewConsole: workspaces,
    }).join('\n');
    expect(out).toContain('workspace local:console-section-test · 1 error/warning row(s)');
    expect(out).toContain('[error] Uncaught TypeError: x is undefined');
  });
});
