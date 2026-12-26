/** What the cloud host asks the database when it opens a run, by COUNT, through the bench driver's real entry and full schema. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BENCH_READ_ONLY_PROMPT } from '@builderforce/pipeline-bench/driver-kit';
import { scriptedBenchModel } from '@builderforce/pipeline-bench/scripted-model';
import type { BenchPrompt } from '@builderforce/pipeline-bench/contract';
import { fullSchemaDatabase } from '../../test/pgliteSchema';
import { benchDatabase } from './__fixtures__/benchDatabase';
import { cloudBenchDriver } from './benchDriver';
import { runSubmitterLimitsExempt } from './cloudAgent/routing';
import { readRunTokenCap } from './costLoop/runBudget';
import { resolveRunTokenCap } from '../../domain/containment/runLimits';
import type { Env } from '../../env';

const h = vi.hoisted(() => ({ operation: 'closed' }));

vi.mock('../../infrastructure/database/connection', async original => (await import('./__fixtures__/benchDatabase')).withBenchCore(await original<object>()));
vi.mock('./cloudRunHost', async (original) => {
  const actual = await original<typeof import('./cloudRunHost')>();
  const NEXT = { host_policy_gates: 'host_identity_bind', host_identity_bind: 'host_model_setup', host_model_setup: 'closed', host_grounding: 'closed', host_tool_catalog: 'closed' };
  const openCloudRunHost: typeof actual.openCloudRunHost = (rc, input, opts, completed) => {
    if (completed) h.operation = 'host_policy_gates';
    return actual.openCloudRunHost(rc, input, opts, completed && ((operation) => { completed(operation); h.operation = NEXT[operation]; }));
  };
  return { ...actual, openCloudRunHost };
});

afterEach(() => { vi.restoreAllMocks(); });

/** The run's statements during the host's opening steps, by the step that sent them. */
async function openingStatements(prompt: BenchPrompt): Promise<Record<string, string[]>> {
  const { pg } = await fullSchemaDatabase();
  const sent: Record<string, string[]> = { host_policy_gates: [], host_identity_bind: [], host_model_setup: [] };
  const query = pg.query.bind(pg);
  vi.spyOn(pg, 'query').mockImplementation(((sql: string, ...rest: unknown[]) => {
    sent[h.operation]?.push(sql);
    return (query as (...args: unknown[]) => unknown)(sql, ...rest);
  }) as typeof pg.query);
  const run = await cloudBenchDriver(benchDatabase).start(prompt, scriptedBenchModel(), new AbortController().signal);
  expect(run.error).toBeUndefined();
  return sent;
}

const readsOf = (table: string, statements: string[]) => statements.filter((sql) => /^\s*select/i.test(sql) && sql.includes(`from "${table}"`));

describe('regression: opening a cloud run reads the execution and its ticket once', () => {
  it('model setup of a model-bound run reads neither row again', async () => {
    const sent = await openingStatements(BENCH_READ_ONLY_PROMPT);
    expect(readsOf('executions', sent.host_policy_gates!)).toHaveLength(1);
    expect(readsOf('tasks', sent.host_policy_gates!)).toHaveLength(0);
    expect(readsOf('executions', sent.host_identity_bind!)).toHaveLength(0);
    expect(sent.host_model_setup!.length).toBeGreaterThan(0);
    expect(readsOf('executions', sent.host_model_setup!)).toHaveLength(0);
    expect(readsOf('tasks', sent.host_model_setup!)).toHaveLength(0);
  }, 180_000);

  it('nor does a greeting\'s', async () => {
    const sent = await openingStatements({ ...BENCH_READ_ONLY_PROMPT, id: 'greeting', prompt: 'Hello!' });
    expect(readsOf('executions', sent.host_policy_gates!)).toHaveLength(1);
    expect(readsOf('tasks', sent.host_policy_gates!)).toHaveLength(0);
    expect(readsOf('executions', sent.host_identity_bind!)).toHaveLength(0);
    expect(sent.host_model_setup!.length).toBeGreaterThan(0);
    expect(readsOf('executions', sent.host_model_setup!)).toHaveLength(0);
  }, 180_000);
});

describe('regression: a held run row answers without a statement, and answers the same', () => {
  const select = vi.fn(() => { throw new Error('the row is already held'); });
  function held<T extends object>(row: T): T {
    return Object.assign(row, { select });
  }

  it('the token cap is the payload\'s, or the plan\'s when it names none', async () => {
    const capped = { payload: JSON.stringify({ containmentLimits: { maxTokens: 5_000 } }) };
    expect(await readRunTokenCap('free', held(capped))).toBe(5_000);
    expect(await readRunTokenCap('free', held({ payload: null }))).toBe(resolveRunTokenCap('free'));
    expect(select).not.toHaveBeenCalled();
  });

  it('a machine-dispatched run is metered', async () => {
    expect(await runSubmitterLimitsExempt({} as Env, 1, 1, held({ submittedBy: 'system:sweep' }))).toBe(false);
    expect(select).not.toHaveBeenCalled();
  });
});
