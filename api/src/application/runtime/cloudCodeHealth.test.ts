import { describe, expect, it, vi } from 'vitest';

const measured = vi.hoisted(() => ({ calls: 0 }));

vi.mock('@builderforce/agent-tools/run-delta', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/agent-tools/run-delta')>()),
  staticSessionDelta: async () => {
    measured.calls += 1;
    return {
      runId: 'r', headline: 'worse', blocking: [], changedFiles: ['src/a.ts'], truncated: false, analyzers: [],
      counts: { introduced: 1, changed: 0, resolved: 0, persisting: 0 },
      findings: [{ ruleId: 'import-cycle', dimension: 'quality', severity: 'warn', lineage: 'introduced', files: ['src/a.ts'], params: {}, blocking: false, confidence: 'measured' }],
    };
  },
}));
vi.mock('./cloudSideTree', () => ({
  createCloudDuplicates: () => ({ manifests: async () => [], analyze: () => async () => ({ tool: 'duplicates', version: '', status: 'skipped', findings: [] }) }),
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.mock('../repos/readRepoContents', () => ({ readRepoFile: async () => ({ ok: false, reason: 'file not found on base' }) }));

const { cloudCodeHealth, fixRoundsOf } = await import('./cloudCodeHealth');

const dbOf = (settings: unknown) => ({
  select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ settings }] }) }) }),
}) as never;

const stopFor = (settings: unknown) => cloudCodeHealth({
  db: dbOf(settings), env: undefined as never, run: { executionId: 1, tenantId: 2 } as never,
  repoCtx: { repo: 'r', branch: 'b' } as never, baseRef: 'main',
});
const ask = (stop: ReturnType<typeof stopFor>, roundsSpent: number) =>
  stop({ codeChanged: true, touchedFiles: ['src/a.ts'], roundsSpent, task: 'consolidate the duplicate slugify copies' } as never);

describe('fixRoundsOf', () => {
  it('a tenant that never set the setting is the default, not explicit', () => {
    expect(fixRoundsOf({})).toEqual({ rounds: 2, explicit: false });
    expect(fixRoundsOf(undefined)).toEqual({ rounds: 2, explicit: false });
    expect(fixRoundsOf('not json')).toEqual({ rounds: 2, explicit: false });
  });

  it('a number in the tenant settings is explicit and clamped', () => {
    expect(fixRoundsOf({ 'runDelta.fixRounds': 1 })).toEqual({ rounds: 1, explicit: true });
    expect(fixRoundsOf(JSON.stringify({ 'runDelta.fixRounds': 0 }))).toEqual({ rounds: 0, explicit: true });
    expect(fixRoundsOf({ 'runDelta.fixRounds': 9 })).toEqual({ rounds: 2, explicit: true });
  });

  it('a value that is not a number is the default, not explicit', () => {
    expect(fixRoundsOf({ 'runDelta.fixRounds': 'many' })).toEqual({ rounds: 2, explicit: false });
  });
});

describe('cloudCodeHealth explicit rounds', () => {
  it('regression: a tenant that set fixRounds keeps it as the ceiling on a consolidation task', async () => {
    measured.calls = 0;
    expect(await ask(stopFor({ 'runDelta.fixRounds': 1 }), 1)).toBeNull();
    expect(measured.calls).toBe(0);
  });

  it('regression: a tenant on the default leaves a consolidation task the consolidation ceiling', async () => {
    measured.calls = 0;
    expect(await ask(stopFor({}), 2)).not.toBeNull();
    expect(measured.calls).toBe(1);
  });
});
