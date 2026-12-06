import { describe, expect, it } from 'vitest';
import { CodeAnalysisSchema } from './codeAnalysisSchema';

const snapshot = (tools: Array<{ name: string; status?: string; reason?: string }>) => ({
  version: 1, id: '7568a9b0-2cb0-4a1a-8e42-97c26bf63e19', capturedAt: '2026-12-06T12:00:00.000Z',
  source: { commit: null, branch: 'main', dirty: false },
  tools: tools.map((t) => ({ version: '1.0.0+oxc-0.161.0', status: 'complete', ...t })), nodes: [], edges: [], issues: [],
});

describe('CodeAnalysisSchema tools', () => {
  it('regression: accepts the in-house import graph, and a not_measured analyzer with its reason', () => {
    expect(CodeAnalysisSchema.safeParse(snapshot([{ name: 'import-graph' }, { name: 'jscpd' }, { name: 'knip' }])).success).toBe(true);
    const parsed = CodeAnalysisSchema.safeParse(snapshot([{ name: 'import-graph', status: 'not_measured', reason: 'analyzer-unavailable' }, { name: 'jscpd' }, { name: 'knip' }]));
    expect(parsed.success && parsed.data.tools[0]).toMatchObject({ status: 'not_measured', reason: 'analyzer-unavailable' });
  });

  it('still accepts a client from before the replacement (dependency-cruiser), during the expand phase', () => {
    expect(CodeAnalysisSchema.safeParse(snapshot([{ name: 'dependency-cruiser' }, { name: 'jscpd' }, { name: 'knip' }])).success).toBe(true);
  });

  it('wants exactly one dependency graph and each analyzer once', () => {
    expect(CodeAnalysisSchema.safeParse(snapshot([{ name: 'import-graph' }, { name: 'dependency-cruiser' }, { name: 'knip' }])).success).toBe(false);
    expect(CodeAnalysisSchema.safeParse(snapshot([{ name: 'import-graph' }, { name: 'knip' }, { name: 'knip' }])).success).toBe(false);
    expect(CodeAnalysisSchema.safeParse(snapshot([{ name: 'import-graph' }, { name: 'jscpd' }, { name: 'knip' }, { name: 'madge' }])).success).toBe(false);
  });
});
