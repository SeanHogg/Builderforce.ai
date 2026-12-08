import { beforeEach, describe, expect, it } from 'vitest';
import type { CheckResult } from '@/lib/browserRuntime/projectChecks';
import { clearBuildFailures } from './buildDiagnostics';
import { readCanvasBuildEvidence, recordCanvasBuildFailure, resetCanvasBuildEvidence } from './canvasBuildEvidence';
import { evaluatePreviewGate } from './previewGate';

const WS = 'local:gate-test' as const;
const fail = (label: string): CheckResult => ({ label, status: 'fail' });
const pass = (label: string): CheckResult => ({ label, status: 'pass' });
const failBuild = (command: string | undefined) => recordCanvasBuildFailure(WS, { ...(command ? { command } : {}), exitCode: 1, output: 'x', problems: [] });

beforeEach(() => {
  resetCanvasBuildEvidence();
  clearBuildFailures(WS);
});

describe('evaluatePreviewGate', () => {
  it('allows when nothing failed', () => {
    expect(evaluatePreviewGate(WS, [pass('build')], true)).toMatchObject({ failed: false, blocked: false, reason: 'no failed checks or builds' });
  });

  it('says so when no checks have run', () => {
    expect(evaluatePreviewGate(WS, null, true)).toMatchObject({ failed: false, reason: 'no check results yet' });
  });

  it('blocks on a failed check when the gate is on', () => {
    expect(evaluatePreviewGate(WS, [fail('type-check'), pass('build')], true)).toMatchObject({
      failed: true, blocked: true, summary: 'type-check', reason: 'blocked: failed checks (type-check)',
    });
  });

  it('blocks on a failed agent build when the gate is on', () => {
    failBuild('npm run build');
    expect(evaluatePreviewGate(WS, [], true)).toMatchObject({
      failed: true, blocked: true, summary: 'npm run build', reason: 'blocked: failed agent builds (npm run build)',
    });
  });

  it('names both a failed check and a failed build', () => {
    failBuild('npm run build');
    failBuild(undefined);
    const verdict = evaluatePreviewGate(WS, [fail('lint')], true);
    expect(verdict.summary).toBe('lint, npm run build, build');
    expect(verdict.reason).toBe('blocked: failed checks (lint) and failed agent builds (npm run build, build)');
  });

  it('serves despite failures when the gate is off, and says so', () => {
    failBuild('npm run build');
    expect(evaluatePreviewGate(WS, [fail('lint')], false)).toMatchObject({
      failed: true, blocked: false, reason: expect.stringContaining('gate off: served despite'),
    });
  });

  it('records the verdict it used, every time it is asked', () => {
    failBuild('npm run build');
    evaluatePreviewGate(WS, [pass('lint')], true);
    evaluatePreviewGate(WS, [pass('lint')], false);
    const { gates } = readCanvasBuildEvidence();
    expect(gates).toHaveLength(2);
    expect(gates[0]).toMatchObject({ allowed: false, gateEnabled: true, checks: [{ label: 'lint', status: 'pass' }] });
    expect(gates[1]).toMatchObject({ allowed: true, gateEnabled: false });
    expect(gates[0]!.reason).toContain('npm run build');
  });
});
