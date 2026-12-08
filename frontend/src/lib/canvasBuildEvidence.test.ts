import { beforeEach, describe, expect, it } from 'vitest';
import { clearBuildFailures, recordBuildFailure } from './buildDiagnostics';
import {
  clearUnresolvedBuildFailures, evidenceSeq, forgetWorkspaceEvidence,
  MAX_EVIDENCE_RECORDS, MAX_OUTPUT_CHARS, MAX_OUTPUT_LINES, MAX_UNRESOLVED_COMMANDS, OUTPUT_TRUNCATION_MARKER,
  problemsForEvidence, readCanvasBuildEvidence, readUnresolvedBuildFailures, recordCanvasBuildFailure,
  recordCanvasBuildSuccess, recordPreviewGateDecision, resetCanvasBuildEvidence, tailCap,
} from './canvasBuildEvidence';
import { canvasDiagnosticsSection } from './canvasDiagnosticsSection';

const WS = 'local:evidence-test' as const;
const OTHER = 'local:other' as const;

beforeEach(() => {
  resetCanvasBuildEvidence();
  clearBuildFailures(WS);
});

describe('tailCap', () => {
  it('leaves short output untouched', () => {
    expect(tailCap('a\nb')).toBe('a\nb');
  });

  it('keeps the last lines with a truncation marker', () => {
    const text = Array.from({ length: MAX_OUTPUT_LINES + 50 }, (_, i) => `line ${i}`).join('\n');
    const out = tailCap(text);
    expect(out.startsWith(OUTPUT_TRUNCATION_MARKER)).toBe(true);
    expect(out).toContain(`line ${MAX_OUTPUT_LINES + 49}`);
    expect(out).not.toContain('line 0\n');
    // The marker line plus exactly the last MAX_OUTPUT_LINES lines.
    expect(out.split('\n')).toHaveLength(MAX_OUTPUT_LINES + 1);
    expect(out).toContain('line 50\n');
    expect(out).not.toContain('line 49\n');
  });

  it('caps characters, keeping the end', () => {
    const out = tailCap(`${'x'.repeat(MAX_OUTPUT_CHARS * 2)}END`);
    expect(out.length).toBeLessThanOrEqual(MAX_OUTPUT_CHARS + OUTPUT_TRUNCATION_MARKER.length + 1);
    expect(out.endsWith('END')).toBe(true);
    expect(out.startsWith(OUTPUT_TRUNCATION_MARKER)).toBe(true);
  });
});

describe('evidence store', () => {
  it('evicts the oldest failure records past the cap', () => {
    for (let i = 0; i < MAX_EVIDENCE_RECORDS + 3; i += 1) {
      recordCanvasBuildFailure(WS, { command: `cmd ${i}`, exitCode: 1, output: 'x', problems: [] });
    }
    const { failures } = readCanvasBuildEvidence();
    expect(failures).toHaveLength(MAX_EVIDENCE_RECORDS);
    expect(failures[0]!.command).toBe('cmd 3');
  });

  it('evicts the oldest gate records past the cap', () => {
    for (let i = 0; i < MAX_EVIDENCE_RECORDS + 2; i += 1) {
      recordPreviewGateDecision(WS, { allowed: true, gateEnabled: true, reason: `r${i}`, checks: [], buildFailuresSeen: 0 });
    }
    const { gates } = readCanvasBuildEvidence();
    expect(gates).toHaveLength(MAX_EVIDENCE_RECORDS);
    expect(gates[0]!.reason).toBe('r2');
  });

  it('keeps the cap per workspace', () => {
    for (let i = 0; i < MAX_EVIDENCE_RECORDS + 1; i += 1) {
      recordCanvasBuildFailure(WS, { command: `a${i}`, output: 'a', problems: [] });
    }
    recordCanvasBuildFailure(OTHER, { output: 'b', problems: [] });
    const { failures } = readCanvasBuildEvidence();
    expect(failures.filter((f) => f.workspaceId === WS)).toHaveLength(MAX_EVIDENCE_RECORDS);
    expect(failures.filter((f) => f.workspaceId === OTHER)).toHaveLength(1);
  });

  it('forgetWorkspaceEvidence drops one workspace\'s failures, gates and unresolved, and only its own', () => {
    recordCanvasBuildFailure(WS, { command: 'npm run build', output: 'a', problems: [] });
    recordCanvasBuildFailure(OTHER, { command: 'npm run build', output: 'b', problems: [] });
    recordPreviewGateDecision(WS, { allowed: true, gateEnabled: true, reason: 'r', checks: [], buildFailuresSeen: 0 });

    forgetWorkspaceEvidence(WS);

    const evidence = readCanvasBuildEvidence();
    expect(evidence.failures.map((f) => f.workspaceId)).toEqual([OTHER]);
    expect(evidence.gates).toHaveLength(0);
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(0);
    expect(readUnresolvedBuildFailures(OTHER)).toHaveLength(1);
  });
});

describe('unresolved build failures (the preview gate input)', () => {
  const fail = (command: string, extra: { blocksPreview?: boolean } = {}) =>
    recordCanvasBuildFailure(WS, { command, exitCode: 1, output: 'x', problems: [], ...extra });

  it('a failure is unresolved until the same command succeeds', () => {
    fail('npm run build');
    expect(readUnresolvedBuildFailures(WS).map((f) => f.command)).toEqual(['npm run build']);
    recordCanvasBuildSuccess(WS, 'npm run build');
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(0);
  });

  it('a different command\'s success leaves the failure in place', () => {
    fail('npm run build');
    recordCanvasBuildSuccess(WS, 'ls');
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(1);
  });

  it('is isolated per workspace', () => {
    fail('npm run build');
    expect(readUnresolvedBuildFailures(OTHER)).toHaveLength(0);
    recordCanvasBuildSuccess(OTHER, 'npm run build');
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(1);
  });

  it('regression: more failures than the evidence cap of distinct commands still block', () => {
    for (let i = 0; i < MAX_EVIDENCE_RECORDS + 1; i += 1) fail(`cmd ${i}`);
    expect(readCanvasBuildEvidence().failures).toHaveLength(MAX_EVIDENCE_RECORDS);
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(MAX_EVIDENCE_RECORDS + 1);
  });

  it('keeps its own cap of distinct commands, dropping the oldest', () => {
    for (let i = 0; i < MAX_UNRESOLVED_COMMANDS + 2; i += 1) fail(`cmd ${i}`);
    const commands = readUnresolvedBuildFailures(WS).map((f) => f.command);
    expect(commands).toHaveLength(MAX_UNRESOLVED_COMMANDS);
    expect(commands[0]).toBe('cmd 2');
  });

  it('a repeated failure of one command is one entry', () => {
    fail('npm run build');
    fail('npm run build');
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(1);
  });

  it('regression: a timed-out dev server is evidence but never an unresolved failure', () => {
    fail('npm run dev', { blocksPreview: false });
    expect(readCanvasBuildEvidence().failures).toHaveLength(1);
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(0);
  });

  it('clearUnresolvedBuildFailures clears every failure when no sequence is given', () => {
    fail('a');
    fail('b');
    clearUnresolvedBuildFailures(WS);
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(0);
  });

  it('regression: a clean Check does not clear a failure recorded while it ran', () => {
    fail('before');
    const since = evidenceSeq(); // the Check starts
    fail('during'); // an agent build fails while it runs
    clearUnresolvedBuildFailures(WS, since); // the Check finishes clean
    expect(readUnresolvedBuildFailures(WS).map((f) => f.command)).toEqual(['during']);
  });

  it('regression: "Clear problems" clears what the gate remembers', () => {
    recordBuildFailure(WS, { source: 'build', command: 'npm run build', message: 'failed' });
    fail('npm run build');
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(1);
    clearBuildFailures(WS);
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(0);
  });

  it('a new Problems row does not clear it', () => {
    fail('npm run build');
    recordBuildFailure(WS, { source: 'runtime', message: 'boom' });
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(1);
  });
});

describe('canvas build evidence section', () => {
  const base = {
    sessionId: 's', title: 'T', persistence: 'local' as const, role: 'owner', revision: 1, realtimeState: 'online',
    objects: [], connectionCount: 0, selectedObjectIds: [], hiddenObjectCount: 0, lockedObjectCount: 0,
    redactedObjectCount: 0, canonicalResourceCount: 0, memberCount: 1, pendingInvitationCount: 0,
    brain: { scope: 'canvas', thinking: false, proposedChangeCount: 0, actionCount: 0 },
  };

  it('says so when nothing was recorded', () => {
    const out = canvasDiagnosticsSection({ ...base, buildEvidence: readCanvasBuildEvidence() }).join('\n');
    expect(out).toContain('-- Build failures & preview gate --');
    expect(out).toContain('no build failures or preview-gate decisions recorded');
  });

  // regression: a failed canvas build lands in the copied diagnostics with its output tail and Problems detail
  it('regression: a failed canvas build lands in the copied diagnostics with its output tail and Problems detail', () => {
    recordBuildFailure(WS, { source: 'build', command: 'npm run build', exitCode: 1, message: 'Command failed (exit 1).', detail: 'src/App.jsx:12:3 Unexpected token' });
    recordCanvasBuildFailure(WS, {
      command: 'npm run build', exitCode: 1,
      output: 'vite v5 building\nerror: Unexpected token',
      problems: problemsForEvidence(WS),
    });
    const out = canvasDiagnosticsSection({ ...base, buildEvidence: readCanvasBuildEvidence() }).join('\n');
    expect(out).toContain('npm run build · exit 1');
    expect(out).toContain('error: Unexpected token');
    expect(out).toContain('Command failed (exit 1).');
    expect(out).toContain('src/App.jsx:12:3 Unexpected token');
  });

  // regression: a preview the gate let through after a failed build is recorded as allowed with the failing check
  it('regression: a preview the gate let through after a failed build is recorded as allowed with the failing check', () => {
    recordPreviewGateDecision(WS, {
      allowed: true, gateEnabled: false, reason: 'gate off: served despite failed checks (build)',
      checks: [{ label: 'build', status: 'fail', detail: 'exit 1' }], buildFailuresSeen: 1,
    });
    const out = canvasDiagnosticsSection({ ...base, buildEvidence: readCanvasBuildEvidence() }).join('\n');
    expect(out).toContain('ALLOWED');
    expect(out).toContain('build=fail (exit 1)');
    expect(out).toContain('buildFailuresSeen: 1');
  });
});
