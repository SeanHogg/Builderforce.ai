import { describe, expect, it } from 'vitest';
import { renderDiagnosticsText } from '@seanhogg/builderforce-webcontainers-core/app/view';
import type { BuildFailure } from '@/lib/buildDiagnostics';
import { captureSections, evidenceOfWorkspace, workspaceIdOf } from './environmentCaptureSections';

const titles = {
  previewErrors: (count: number) => `Preview errors (${count})`,
  buildFailures: (count: number) => `Build and check failures (${count})`,
  buildEvidence: 'Build output and preview gate',
  none: '(none)',
};

const failure = (source: BuildFailure['source'], message: string): BuildFailure => ({ source, message, firstSeen: 1, lastSeen: 1, count: 1 });

describe('workspaceIdOf', () => {
  it('reads a numeric project id and a local key, and nothing else', () => {
    expect(workspaceIdOf('7')).toBe(7);
    expect(workspaceIdOf('local:abc')).toBe('local:abc');
    expect(workspaceIdOf('0')).toBeNull();
    expect(workspaceIdOf('local:')).toBeNull();
    expect(workspaceIdOf('x')).toBeNull();
  });
});

describe('evidenceOfWorkspace', () => {
  it('keeps only the records of the one workspace', () => {
    const record = (workspaceId: string) => ({ workspaceId, at: 1, command: 'npm run build', exitCode: 1, output: '', problems: [] });
    const gate = (workspaceId: string) => ({ workspaceId, at: 1, allowed: false, gateEnabled: true, reason: 'x', checks: [], buildFailuresSeen: 1 });
    const kept = evidenceOfWorkspace({ failures: [record('7'), record('8')], gates: [gate('8'), gate('7')] }, '7');
    expect(kept.failures.map((entry) => entry.workspaceId)).toEqual(['7']);
    expect(kept.gates.map((entry) => entry.workspaceId)).toEqual(['7']);
  });
});

describe('captureSections', () => {
  it('files runtime failures under preview errors and build failures under build and check failures', () => {
    const text = renderDiagnosticsText(captureSections({
      failures: [failure('runtime', 'TypeError: x is undefined'), failure('build', 'npm run build exited')],
      evidence: { failures: [], gates: [] },
      titles,
    }), { redact: (line: string) => line });
    expect(text).toContain('Preview errors (1)');
    expect(text).toContain('TypeError: x is undefined');
    expect(text).toContain('Build and check failures (1)');
    expect(text).toContain('npm run build exited');
    expect(text).toContain('Build output and preview gate');
  });

  it('says (none) for an empty capture', () => {
    const text = renderDiagnosticsText(captureSections({ failures: [], evidence: { failures: [], gates: [] }, titles }), { redact: (line: string) => line });
    expect(text).toContain('Preview errors (0)');
    expect(text).toContain('(none)');
  });
});
