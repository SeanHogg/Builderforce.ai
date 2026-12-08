// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearBuildFailures } from '@/lib/buildDiagnostics';
import { readCanvasBuildEvidence, readUnresolvedBuildFailures, recordCanvasBuildFailure, resetCanvasBuildEvidence } from '@/lib/canvasBuildEvidence';
import { usePreviewGate } from './usePreviewGate';

const WS = 'local:preview-gate-hook' as const;
const failBuild = (command: string) => recordCanvasBuildFailure(WS, { command, exitCode: 1, output: 'x', problems: [] });

beforeEach(() => {
  resetCanvasBuildEvidence();
  clearBuildFailures(WS);
});

describe('usePreviewGate', () => {
  it('starts with the gate on and no check results', () => {
    const { result } = renderHook(() => usePreviewGate(WS));
    expect(result.current.gateRunOnChecks).toBe(true);
    expect(result.current.checkResults).toBeNull();
  });

  it('regression: a blocked launch writes a gate record', () => {
    failBuild('npm run build');
    const { result } = renderHook(() => usePreviewGate(WS));

    const verdict = result.current.evaluate();

    expect(verdict.blocked).toBe(true);
    expect(readCanvasBuildEvidence().gates).toHaveLength(1);
    expect(readCanvasBuildEvidence().gates[0]).toMatchObject({ allowed: false, gateEnabled: true });
  });

  it('turning the gate off lets the same failure through, and records that', () => {
    failBuild('npm run build');
    const { result } = renderHook(() => usePreviewGate(WS));
    act(() => result.current.setGateRunOnChecks(false));

    expect(result.current.evaluate()).toMatchObject({ failed: true, blocked: false });
    expect(readCanvasBuildEvidence().gates[0]).toMatchObject({ allowed: true, gateEnabled: false });
  });

  it('a failed check blocks the gate', () => {
    const { result } = renderHook(() => usePreviewGate(WS));
    act(() => { result.current.beginCheck()([{ label: 'build', status: 'fail' }]); });
    expect(result.current.checkResults).toEqual([{ label: 'build', status: 'fail' }]);
    expect(result.current.evaluate().blocked).toBe(true);
  });

  it('a clean Check clears the failed builds recorded before it started', () => {
    failBuild('npm run build');
    const { result } = renderHook(() => usePreviewGate(WS));
    act(() => { result.current.beginCheck()([{ label: 'build', status: 'pass' }]); });
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(0);
    expect(result.current.evaluate().blocked).toBe(false);
  });

  it('a failed Check does not clear the failed builds', () => {
    failBuild('npm run build');
    const { result } = renderHook(() => usePreviewGate(WS));
    act(() => { result.current.beginCheck()([{ label: 'lint', status: 'fail' }]); });
    expect(readUnresolvedBuildFailures(WS)).toHaveLength(1);
  });

  it('regression: a clean Check keeps a build failure recorded while it was running', () => {
    const { result } = renderHook(() => usePreviewGate(WS));
    let publish!: ReturnType<typeof result.current.beginCheck>;
    act(() => { publish = result.current.beginCheck(); });
    failBuild('npm run build'); // an agent build fails mid-Check
    act(() => publish([{ label: 'build', status: 'pass' }]));
    expect(readUnresolvedBuildFailures(WS).map((f) => f.command)).toEqual(['npm run build']);
    expect(result.current.evaluate().blocked).toBe(true);
  });
});
