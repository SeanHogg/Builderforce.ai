import { describe, expect, it } from 'vitest';
import { buildBrainTriageReport } from './brainTriage';
import { isWorkspaceParkedRun } from './workspaceParkDiagnostics';

const PARK = { tenantId: 1, keyTenantId: 14, reason: 'unreachable' as const, since: 1 };

describe('isWorkspaceParkedRun', () => {
  it('needs both a park and a non-blank conversation error', () => {
    expect(isWorkspaceParkedRun({ workspacePark: PARK }, 'boom')).toBe(true);
    expect(isWorkspaceParkedRun({ workspacePark: PARK }, '  ')).toBe(false);
    expect(isWorkspaceParkedRun({ workspacePark: null }, 'boom')).toBe(false);
    expect(isWorkspaceParkedRun(undefined, 'boom')).toBe(false);
  });
});

describe('buildBrainTriageReport', () => {
  const report = (workspaceParked?: boolean) =>
    buildBrainTriageReport({ capturedAt: '2026-12-08T10:00:00.000Z', events: [], error: 'policy gates unavailable', workspaceParked });

  it('regression: a refused run with a park yields the workspace-parked Likely cause line', () => {
    expect(report(true)).toContain('Likely cause: WORKSPACE PARKED');
  });
  it('regression: without the signal the report has no such line', () => {
    expect(report()).not.toContain('WORKSPACE PARKED');
  });
});
