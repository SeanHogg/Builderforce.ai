/**
 * The cloud bench driver: the read-only conformance prompt through the REAL engine (`resolveAgentEngine` → `runCloudAgent`), ticked as the Durable Object ticks
 * it, on the full API schema (PGlite), with a scripted bench model. Only the env-resolved core handle is pointed at that same
 * database (the existing `buildDatabase` seam the PGlite sweep tests use), so the host's env-keyed reads (plan, credentials,
 * routing) reach the seeded rows instead of a Neon URL. The env itself is the shared in-memory KV fixture.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../infrastructure/database/connection', async (original) => (await import('./__fixtures__/benchDatabase')).withBenchCore(await original<object>()));
/** Each tick the driver runs, counted, with a hook after it returns (a Stop pressed between ticks). */
const h = vi.hoisted(() => ({ ticks: 0, afterTick: undefined as undefined | (() => void) }));
vi.mock('./cloudAgentEngine', async (original) => {
  const actual = await original<typeof import('./cloudAgentEngine')>();
  return {
    ...actual,
    resolveAgentEngine: (rc: Parameters<typeof actual.resolveAgentEngine>[0]) => {
      const engine = actual.resolveAgentEngine(rc);
      return { id: engine.id, run: async (input: Parameters<typeof engine.run>[0]) => { const result = await engine.run(input); h.ticks += 1; h.afterTick?.(); return result; } };
    },
  };
});
vi.setConfig({ hookTimeout: 180_000, testTimeout: 180_000 });

import { CONFORMANCE_ANSWER, CONFORMANCE_SCRIPT, CONFORMANCE_TOOL, type ModelTransport } from '@builderforce/agent-run';
import type { BenchModel } from '@builderforce/pipeline-bench/contract';
import { BENCH_READ_ONLY_PROMPT } from '@builderforce/pipeline-bench/driver-kit';
import { scriptedBenchModel } from '@builderforce/pipeline-bench/scripted-model';
import { eq } from 'drizzle-orm';
import { agentMemory, executions, tasks, tenants } from '../../infrastructure/database/schema';
import { benchDatabase } from './__fixtures__/benchDatabase';
import { benchToolCalls, cloudBenchDriver, type BenchTimelineRow } from './benchDriver';

const READ_ONLY = BENCH_READ_ONLY_PROMPT;

/** A scripted model that presses Stop (aborts `controller`) as its first answer is handed back. */
function stoppingModel(controller: AbortController): BenchModel {
  const inner = scriptedBenchModel();
  const transport: ModelTransport = {
    complete: async (request, signal) => {
      const answer = await inner.decorateTransport().complete(request, signal);
      controller.abort();
      return answer;
    },
  };
  return { ...inner, decorateTransport: () => transport };
}

describe('the cloud bench driver', () => {
  it('runs the read-only prompt through runCloudAgent and reads its spans back from the persisted timeline', async () => {
    const run = await cloudBenchDriver(benchDatabase).start(READ_ONLY, scriptedBenchModel(), new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(run.surface).toBe('cloud');
    expect(run.outcomeText).toBe(CONFORMANCE_ANSWER);
    expect(run.workflow.length).toBeGreaterThan(0);
    expect(run.workflow.every((m) => m.entryPoint === 'cloud')).toBe(true);
    expect(run.toolCalls.map((c) => c.name)).toEqual([CONFORMANCE_TOOL]);
    expect(Object.values(run.modelTurns).reduce((a, b) => a + b, 0)).toBe(2);
  });

  it('regression: two runs on the shared database each read only their own spans', async () => {
    const driver = cloudBenchDriver(benchDatabase);
    const first = await driver.start(READ_ONLY, scriptedBenchModel(), new AbortController().signal);
    const second = await driver.start(READ_ONLY, scriptedBenchModel(), new AbortController().signal);
    const runIds = (spans: typeof first.workflow) => new Set(spans.map((m) => m.runId));
    expect(runIds(first.workflow).size).toBe(1);
    expect(runIds(second.workflow).size).toBe(1);
    expect([...runIds(first.workflow)][0]).not.toBe([...runIds(second.workflow)][0]);
  });

  it('regression: a Stop pressed during a tick ends the run as cancelled, as the Durable Object does, instead of failing after the tick cap', async () => {
    const controller = new AbortController();
    const run = await cloudBenchDriver(benchDatabase).start(READ_ONLY, stoppingModel(controller), controller.signal);
    expect(run.error).toBeUndefined();
    expect(Object.values(run.modelTurns).reduce((a, b) => a + b, 0)).toBeLessThan(CONFORMANCE_SCRIPT.length);
    expect(run.outcomeText).not.toBe(CONFORMANCE_ANSWER);
  });

  it('regression: building the database is not part of the run', async () => {
    let built = false;
    const slow = async () => { const ready = await benchDatabase(); await new Promise((resolve) => setTimeout(resolve, 300)); built = true; return ready; };
    const began = Date.now();
    const run = await cloudBenchDriver(slow).start(READ_ONLY, scriptedBenchModel(), new AbortController().signal);
    const wall = Date.now() - began;
    expect(built).toBe(true);
    expect(run.error).toBeUndefined();
    // The clock starts once the database is ready: the 300ms build pause is outside the run (50ms of margin for timer jitter).
    expect(run.endToEndMs).toBeLessThanOrEqual(wall - 250);
  });

  it('regression: the prompt\'s memory is written through the cloud\'s real memory port before the run', async () => {
    const database = await benchDatabase();
    const key = `decision.bench-${Date.now()}`;
    const run = await cloudBenchDriver(async () => database).start({ ...READ_ONLY, id: 'memory-recall', memory: [{ key, text: 'The release branch is named release/next.' }] }, scriptedBenchModel(), new AbortController().signal);
    expect(run.error).toBeUndefined();
    const rows = await database.db.select({ content: agentMemory.content }).from(agentMemory).where(eq(agentMemory.key, key));
    expect(rows.map((row) => row.content)).toEqual(['The release branch is named release/next.']);
  });

  it('regression: a Stop pressed between ticks ends the run before the next tick, as the Durable Object does', async () => {
    const controller = new AbortController();
    h.ticks = 0;
    h.afterTick = () => controller.abort();
    try {
      const run = await cloudBenchDriver(benchDatabase).start(READ_ONLY, scriptedBenchModel(), controller.signal);
      expect(run.error).toBeUndefined();
      expect(h.ticks).toBe(1);
      expect(Object.values(run.modelTurns).reduce((a, b) => a + b, 0)).toBe(1);
      expect(run.outcomeText).not.toBe(CONFORMANCE_ANSWER);
    } finally {
      h.afterTick = undefined;
    }
  });

  it('regression: the run\'s tenant, task and execution are seeded before the clock starts', async () => {
    const ready = await benchDatabase();
    let clockReads = 0;
    const clockAtSeed: number[] = [];
    const seedTables: unknown[] = [tenants, tasks, executions];
    const db = new Proxy(ready.db, {
      get(target, key) {
        if (key === 'insert') {
          return (table: Parameters<typeof target.insert>[0]) => {
            if (seedTables.includes(table)) clockAtSeed.push(clockReads);
            return target.insert(table);
          };
        }
        const value = Reflect.get(target, key, target) as unknown;
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
    const now = () => { clockReads += 1; return Date.now(); };
    const run = await cloudBenchDriver(async () => ({ ...ready, db }), { now }).start(READ_ONLY, scriptedBenchModel(), new AbortController().signal);
    expect(run.error).toBeUndefined();
    // The three seed rows were written before the recorder first read its clock.
    expect(clockAtSeed.slice(0, 3)).toEqual([0, 0, 0]);
    expect(clockReads).toBeGreaterThan(0);
  });
});

describe('the cloud bench driver\'s tool calls (read back from the timeline rows)', () => {
  const row = (over: Partial<BenchTimelineRow>): BenchTimelineRow => ({ category: 'tool', toolName: 'read_file', toolCallId: 'c1', args: null, result: null, ...over });

  it('regression: every dispatched tool row is a call, in order, and no other row is', () => {
    const rows = [
      row({ category: 'workflow', toolName: 'workflow.stage.1:1.completed', toolCallId: null }),
      row({ toolName: 'list_files', toolCallId: 'c1', result: '{"ok":true}' }),
      row({ toolName: 'pr_opened', toolCallId: null }),
      row({ category: 'llm', toolName: 'model.cascade', toolCallId: null }),
      row({ toolName: 'read_file', toolCallId: 'c2', result: '"text"' }),
    ];
    expect(benchToolCalls(rows)).toEqual([{ name: 'list_files', blocked: false }, { name: 'read_file', blocked: false }]);
  });

  it('regression: a refused call reads blocked, even when its stored result was cut at the cap', () => {
    const rows = [
      row({ toolName: 'write_file', result: '{"ok":false,"gate":"g","error":"Blocked by governance policy"}' }),
      row({ toolName: 'run_command', result: '{"ok":false,"gate":"g","error":"Blocked by gov' }),
      row({ toolName: 'read_file', result: 'not json' }),
    ];
    expect(benchToolCalls(rows)).toEqual([
      { name: 'write_file', blocked: true },
      { name: 'run_command', blocked: true },
      { name: 'read_file', blocked: false },
    ]);
  });
});
