import { describe, expect, it, vi } from 'vitest';
import { initialWorld, rewindReplay } from '@builderforce/agent-world';
import { getRunSnapshot, type BrainRunSnapshot } from '@seanhogg/builderforce-brain-embedded';
import { foldRunFacts, worldRunFacts } from './worldRunFacts';
import { createWorldRunLog } from './worldRunLog';

const idle = getRunSnapshot(7201);
const agentId = 'chat:7201';
const wrote = (ms: number, path: string) => ({ category: 'tool' as const, label: 'write_file', ts: new Date(ms).toISOString(), args: { path } });
const factsOf = (snapshot: Partial<BrainRunSnapshot>, ask?: { id: string; ts: number }) =>
  worldRunFacts({ agentId, snapshot: { ...idle, ...snapshot }, inRun: snapshot.running === true, held: [], ask });
const thinking = { running: true, activity: { phase: 'thinking' as const, step: 1, startedAt: 1000 } };

describe('the log of a run', () => {
  it('regression: every event has its own higher seq, so a scrub rebuilds the World (they were all 0 and the reducer dropped them)', () => {
    const log = createWorldRunLog('run:7201');
    log.observe(factsOf({ ...thinking, trace: [wrote(1000, 'a.ts'), wrote(2000, 'b.ts')] }), 3000);
    const { history } = log.get();
    expect(history.map((event) => event.seq)).toEqual(history.map((_, index) => index + 1));
    const then = rewindReplay(log.get(), 1500);
    expect(then.agents.map((agent) => agent.id)).toEqual([agentId]);
    expect(then.files.map((file) => file.path)).toEqual(['a.ts']);
    expect(rewindReplay(log.get(), 3000).files.map((file) => file.path)).toEqual(['a.ts', 'b.ts']);
  });

  it('records a fact once, however often the run is looked at, and tells its listeners only of news', () => {
    const log = createWorldRunLog('run:7201');
    const heard = vi.fn();
    log.subscribe(heard);
    const facts = { ...thinking, trace: [wrote(1000, 'a.ts')] };
    log.observe(factsOf(facts), 2000);
    const first = log.get();
    log.observe(factsOf(facts), 2100);
    expect(log.get()).toBe(first);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('time never runs back, though a step is reported after it happened', () => {
    const log = createWorldRunLog('run:7201');
    log.observe(factsOf(thinking), 2000);
    log.observe(factsOf({ ...thinking, trace: [wrote(1500, 'a.ts')] }), 2500);
    const times = log.get().history.map((event) => event.ts);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('the newest moment is the World the live view shows, through a whole run', () => {
    const log = createWorldRunLog('run:7201');
    const moments: Array<Partial<BrainRunSnapshot>> = [
      { running: true },
      { running: true, activity: { phase: 'tool', label: 'write_file', step: 1, startedAt: 1000 } },
      { ...thinking, trace: [wrote(1100, 'a.ts')] },
      { running: true, activity: { phase: 'tool', label: 'read_file', step: 2, startedAt: 1200 }, trace: [wrote(1100, 'a.ts')] },
      { ...thinking, trace: [wrote(1100, 'a.ts')] },
      { running: false, trace: [wrote(1100, 'a.ts')] },
    ];
    moments.forEach((moment, index) => {
      const now = 1150 + index * 100;
      const facts = factsOf(moment);
      log.observe(facts, now);
      const shown = ({ agents: [agent], files }: ReturnType<typeof foldRunFacts>) => ({ state: agent?.state, focus: agent?.focus, files: files.map((file) => file.path) });
      expect(shown(rewindReplay(log.get(), now))).toEqual(shown(foldRunFacts(initialWorld(), facts)));
    });
  });

  it('an ask is open from when it was put until it was answered', () => {
    const log = createWorldRunLog('run:7201');
    const pendingConfirm = { name: 'publish', args: {} };
    log.observe(factsOf(thinking), 1000);
    log.observe(factsOf({ running: true, pendingConfirm }, { id: 'ask-1', ts: 2000 }), 2000);
    log.observe(factsOf(thinking), 3000);
    expect(rewindReplay(log.get(), 1500).asks).toEqual([]);
    expect(rewindReplay(log.get(), 2500).asks.map((ask) => ask.id)).toEqual(['ask-1']);
    expect(rewindReplay(log.get(), 2500).agents[0]?.state).toBe('waiting');
    expect(rewindReplay(log.get(), 3000).asks).toEqual([]);
    expect(rewindReplay(log.get(), 3000).agents[0]?.state).toBe('thinking');
  });

  it("regression: a second run's scrubbed World does not list the files of the run before it", () => {
    const log = createWorldRunLog('run:7201');
    const run = { agentId };
    const first = [wrote(1000, 'a.ts')];
    log.observe(factsOf({ ...thinking, trace: first }), 1100, run);
    log.observe(factsOf({ running: false, trace: first }), 1200);
    // The chat's trace goes on over its runs; an engine's starts empty. Both start the World's files afresh.
    log.observe(factsOf({ ...thinking, trace: first }), 2000, run);
    log.observe(factsOf({ ...thinking, trace: [...first, wrote(2100, 'b.ts')] }), 2200, run);
    log.observe(factsOf({ running: false, trace: [...first, wrote(2100, 'b.ts')] }), 2300);
    log.observe(factsOf({ ...thinking, trace: [] }), 3000, run);
    const files = (at: number) => rewindReplay(log.get(), at).files.map((file) => file.path);
    expect(files(1150)).toEqual(['a.ts']);
    expect(files(1900)).toEqual(['a.ts']);
    expect(files(2000)).toEqual([]);
    expect(files(2200)).toEqual(['b.ts']);
    expect(files(3000)).toEqual([]);
    expect(rewindReplay(log.get(), 2200).agents.map((agent) => agent.state)).toEqual(['thinking']);
  });

  it('two named runs with nothing seen between them are two runs; one still being named is one', () => {
    const log = createWorldRunLog('run:7201');
    const facts = factsOf({ ...thinking, trace: [wrote(1000, 'a.ts')] });
    log.observe(facts, 1100, { agentId });
    log.observe(facts, 1200, { agentId, id: 'one' });
    expect(rewindReplay(log.get(), 1200).files).toHaveLength(1);
    log.observe(factsOf(thinking), 1300, { agentId, id: 'two' });
    expect(rewindReplay(log.get(), 1300).files).toEqual([]);
  });

  it('regression: facts that are all gone are ended, and the listeners are told', () => {
    const log = createWorldRunLog('run:7201');
    log.observe(factsOf({ running: true, pendingConfirm: { name: 'publish', args: {} } }, { id: 'ask-1', ts: 1000 }), 1000);
    const heard = vi.fn();
    log.subscribe(heard);
    log.observe([], 2000);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(rewindReplay(log.get(), 1500).asks).toHaveLength(1);
    expect(rewindReplay(log.get(), 2000).asks).toEqual([]);
    log.observe([], 2100);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('regression: a run that starts with nothing to say yet is told, and still starts the files afresh', () => {
    const log = createWorldRunLog('run:7201');
    log.observe(factsOf({ running: false, trace: [wrote(1000, 'a.ts')] }), 1100);
    log.observe([], 1200);
    const heard = vi.fn();
    log.subscribe(heard);
    log.observe([], 2000, { agentId });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(rewindReplay(log.get(), 2000).files).toEqual([]);
  });

  it('keeps who was there when its oldest events are let go', () => {
    const log = createWorldRunLog('run:7201', 3);
    log.observe(factsOf({ ...thinking, trace: [1, 2, 3, 4].map((n) => wrote(1000 * n, `${n}.ts`)) }), 5000);
    expect(log.get().history).toHaveLength(3);
    const now = rewindReplay(log.get(), 5000);
    expect(now.agents.map((agent) => agent.id)).toEqual([agentId]);
    expect(now.files.map((file) => file.path)).toEqual(['1.ts', '2.ts', '3.ts', '4.ts']);
  });
});
