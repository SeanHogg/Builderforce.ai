/**
 * What a replay holds, against REAL Postgres (PGlite): order, pages, what never leaves the server, where detail ends.
 */
import type { ProtocolEvent, WorldReplayPage } from '@builderforce/agent-world/replay-page';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { DAY_MS } from '../../domain/shared/time';
import { ann, at, boss, call, FROM, NOW, openReplayDb, OTHER_PROJECT, PROJECT, run, TENANT, TO, type ReplayDb } from './__fixtures__/replayDb';
import { readWorldReplay, type ReplayRangeInput } from './readWorldReplay';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

const env = { AUTH_CACHE_KV: undefined } as unknown as Env;
let store: ReplayDb;

beforeAll(async () => { store = await openReplayDb(); });
afterAll(async () => { await store.client.close(); });
beforeEach(async () => {
  __clearL1CacheForTests();
  await store.reset();
});

const read = async (input: ReplayRangeInput = {}, now = NOW, who = boss): Promise<WorldReplayPage> =>
  (await readWorldReplay(env, store.db, who, { kind: 'project', projectId: PROJECT }, { from: String(FROM), to: String(TO), ...input }, now))!;
/** The events of the records, without the joins each page repeats. */
const own = (page: WorldReplayPage): ProtocolEvent[] => page.events.filter((event) => event.type !== 'agent.joined');

describe('one run', () => {
  beforeEach(async () => {
    await store.insert('executions', run(1, 10, 1, 9));
    await store.insert('tool_audit_events',
      call(1, 1, 2, 'write_file', { args: JSON.stringify({ path: 'src/a.ts', content: 'password = hunter2' }), result: 'the file body' }),
      call(2, 1, 3, 'run_command', { args: JSON.stringify({ command: 'echo hunter2', path: 'src/b.ts' }) }),
      call(3, 1, 4, 'gpt', { category: 'llm' }));
  });

  it('reads as the agent starting, working and finishing', async () => {
    const page = await read();
    expect(page.events.map((event) => event.type)).toEqual(['agent.joined', 'agent.status', 'agent.tool', 'file.changed', 'agent.tool', 'agent.status']);
    expect(page.events[0]).toMatchObject({ agentId: 'agent-7', name: 'Bob' });
    expect(page.events[1]).toMatchObject({ state: 'executing', newRun: true, task: 'Build it', ts: FROM + 60_000 });
    expect(page.events[3]).toMatchObject({ path: 'src/a.ts', change: 'edit' });
    expect(page.events.at(-1)).toMatchObject({ state: 'idle', settled: true });
    expect(page).toMatchObject({ more: false, through: TO });
  });

  it('a call\'s arguments and results never leave the server', async () => {
    const text = JSON.stringify(await read());
    expect(text).not.toContain('hunter2');
    expect(text).not.toContain('the file body');
    // Only a file tool's path is one: another tool's `path` argument is an argument.
    expect(text).not.toContain('src/b.ts');
  });

  it('a run already going when the range begins is at work from its first moment', async () => {
    const page = await read({ from: String(FROM + 5 * 60_000) });
    expect(page.events.map((event) => [event.type, event.ts])).toEqual([
      ['agent.joined', FROM + 5 * 60_000], ['agent.status', FROM + 5 * 60_000], ['agent.status', FROM + 9 * 60_000],
    ]);
  });

  it('rehearsals, sub-agents and another project\'s runs are not replayed', async () => {
    await store.client.exec('DELETE FROM executions');
    await store.insert('executions',
      run(1, 10, 1, 9, { mode: 'rehearsal' }), run(2, 10, 1, 9, { parent_execution_id: 9 }), run(3, 20, 1, 9), run(4, 20, 1, 9, { tenant_id: 8 }));
    expect((await read()).events).toEqual([]);
    expect(OTHER_PROJECT).not.toBe(PROJECT);
  });

  it('regression: a run abandoned more than a day ago is not followed, and one that did end is', async () => {
    const days = (n: number) => -n * 24 * 60;
    await store.client.exec('DELETE FROM executions; DELETE FROM tool_audit_events');
    await store.insert('executions', run(1, 10, days(3), null), run(2, 10, days(3), 9), run(3, 10, days(0.5), null));
    await store.insert('tool_audit_events', call(1, 1, 2, 'abandoned'), call(2, 2, 3, 'long_run'), call(3, 3, 4, 'still_going'));
    const tools = (await read()).events.flatMap((event) => (event.type === 'agent.tool' ? [event.tool] : []));
    expect(tools).toEqual(['long_run', 'still_going']);
  });
});

describe('pages', () => {
  const moves = async (count: number) => {
    // Pairs share a microsecond, and pairs of pairs a millisecond: neither may be split wrongly by a page's end.
    await store.insert('task_status_transitions', ...Array.from({ length: count }, (_, i) => ({
      id: i + 1, tenant_id: TENANT, project_id: PROJECT, task_id: 10, from_status: 'todo', to_status: `s${i}`, actor_kind: 'human', actor_ref: 'ann',
      occurred_at: at(Math.floor(i / 4), Math.floor((i % 4) / 2) * 100),
    })));
  };

  it('joined together are the whole range, in the same numbers', async () => {
    await moves(11);
    const whole = own(await read());
    expect(whole).toHaveLength(11);
    const paged: ProtocolEvent[] = [];
    let cursor: string | undefined;
    let pages = 0;
    for (let more = true; more && pages < 20; pages++) {
      const page = await read({ limit: '3', cursor });
      paged.push(...own(page));
      ({ cursor, more } = page);
    }
    expect(paged).toEqual(whole);
    expect(pages).toBe(4);
    const seqs = whole.map((event) => event.seq);
    expect(seqs).toEqual([...new Set(seqs)].sort((a, b) => a - b));
  });

  it('a range that reaches the present is read on from its cursor', async () => {
    await moves(1);
    const now = FROM + 60_000;
    const first = await read({}, now);
    expect(own(first)).toHaveLength(1);
    expect(first.more).toBe(false);
    expect(first.through).toBeLessThan(now);
    await store.insert('task_status_transitions', { id: 9, tenant_id: TENANT, project_id: PROJECT, task_id: 10, to_status: 'late', actor_kind: 'human', actor_ref: 'ann', occurred_at: at(2) });
    const next = await read({ cursor: first.cursor });
    expect(own(next).map((event) => ('label' in event ? event.label : ''))).toEqual(['#10 late']);
    expect(next.events.every((event) => event.seq > own(first)[0]!.seq)).toBe(true);
  });

  it('a system move has nobody to show', async () => {
    await store.insert('task_status_transitions', { id: 1, tenant_id: TENANT, project_id: PROJECT, task_id: 10, to_status: 'done', actor_kind: 'system', actor_ref: null, occurred_at: at(1) });
    expect((await read()).events).toEqual([]);
  });

  it('reads the database as often for many records as for few', async () => {
    const count = async () => {
      __clearL1CacheForTests();
      const query = vi.spyOn(store.client, 'query');
      await read();
      const calls = query.mock.calls.length;
      query.mockRestore();
      return calls;
    };
    await moves(2);
    const few = await count();
    await store.client.exec('DELETE FROM task_status_transitions');
    await moves(40);
    expect(await count()).toBe(few);
  });
});

describe('where detail ends', () => {
  it('says so for the source that reduces what it keeps, and for no other', async () => {
    const { sources } = await read();
    const today = Math.floor(NOW / DAY_MS) * DAY_MS;
    expect(sources.find((source) => source.id === 'tools')).toMatchObject({ detailFrom: today - 30 * DAY_MS, pathsFrom: NOW - 14 * DAY_MS });
    expect(sources.filter((source) => source.detailFrom !== null).map((source) => source.id)).toEqual(['tools']);
  });

  it('a day past it comes back as a summary, only for an agent that worked for no other project that day', async () => {
    const later = NOW + 40 * DAY_MS;
    const day = new Date(FROM).toISOString().slice(0, 10);
    const tally = (id: number, agent: string) => ({ id, tenant_id: TENANT, day, tool_name: 'read_file', category: 'tool', cloud_agent_ref: agent, events: 12, distinct_executions: 1, first_ts: at(2), last_ts: at(8) });
    await store.insert('tasks', { id: 12, project_id: 3, title: 'Other work', task_type: 'task' });
    await store.insert('executions', run(1, 10, 1, 9), run(2, 10, 1, 9, { cloud_agent_ref: 'busy' }), run(3, 12, 1, 9, { cloud_agent_ref: 'busy' }));
    await store.insert('tool_audit_daily', tally(1, 'agent-7'), tally(2, 'busy'), tally(3, 'stranger'));
    expect((await read({}, later)).days).toEqual([
      { day, source: 'tools', agentId: 'agent-7', name: 'Bob', tool: 'read_file', calls: 12, firstAt: FROM + 2 * 60_000, lastAt: FROM + 8 * 60_000 },
    ]);
    // Within full detail there is nothing to summarise.
    __clearL1CacheForTests();
    expect((await read()).days).toEqual([]);
  });
});

describe('a summarised day holds only calls of runs', () => {
  it('regression: a call no run made, which may be another project\'s, is not in it, and a pull request a run opened is', async () => {
    const day = new Date(FROM).toISOString().slice(0, 10);
    const tally = (id: number, tool: string, runs: number) => ({ id, tenant_id: TENANT, day, tool_name: tool, category: 'tool', cloud_agent_ref: 'agent-7', events: 3, distinct_executions: runs, first_ts: at(2), last_ts: at(8) });
    await store.insert('executions', run(1, 10, 1, 9));
    await store.insert('tool_audit_daily', tally(1, 'read_file', 1), tally(2, 'pr_opened', 1), tally(3, 'runless', 0));
    const named = { day, source: 'tools', agentId: 'agent-7', name: 'Bob' };
    expect((await read({}, NOW + 40 * DAY_MS)).days).toEqual([
      // One of the three was a run's: counted once, at the time the run was at work, never at the others' times.
      { ...named, tool: 'pr_opened', calls: 1, firstAt: FROM + 60_000, lastAt: FROM + 9 * 60_000 },
      { ...named, tool: 'read_file', calls: 3, firstAt: FROM + 2 * 60_000, lastAt: FROM + 8 * 60_000 },
    ]);
  });

  it('regression: pull requests only runs opened keep their own times', async () => {
    const day = new Date(FROM).toISOString().slice(0, 10);
    await store.insert('executions', run(1, 10, 1, 9), run(2, 10, 1, 9));
    await store.insert('tool_audit_daily', { id: 1, tenant_id: TENANT, day, tool_name: 'pr_opened', category: 'tool', cloud_agent_ref: 'agent-7', events: 2, distinct_executions: 2, first_ts: at(7), last_ts: at(8) });
    expect((await read({}, NOW + 40 * DAY_MS)).days).toMatchObject([{ tool: 'pr_opened', calls: 2, firstAt: FROM + 7 * 60_000, lastAt: FROM + 8 * 60_000 }]);
  });
});

describe('the page cache', () => {
  it('a closed range is read once, and never for another person', async () => {
    await store.insert('executions', run(1, 11, 1, 9));
    const first = await read();
    expect(first.events).not.toEqual([]);
    // The security ticket's run is in the manager's page and must not reach somebody who may not see that ticket.
    expect((await read({}, NOW, ann)).events).toEqual([]);
    await store.client.exec('DELETE FROM executions');
    expect(await read()).toEqual(first);
  });
});
