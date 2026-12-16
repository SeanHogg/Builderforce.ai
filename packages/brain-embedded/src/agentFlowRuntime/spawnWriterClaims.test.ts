import { describe, expect, it, vi } from 'vitest';
import { createOwnerFlowState } from './ownerFlowState';
import { spawnWriterClaims } from './spawnWriterClaims';
import { toolRequestPorts } from './toolRequestPorts';

const CODE = { task: 'implement the parser module', role: 'code', label: 'parser' };
const REVIEW = { task: 'review the parser module', role: 'review' };

const flowState = () => createOwnerFlowState<number>({
  ownerRequested: () => undefined,
  ownerServed: () => ['m/owner'],
  servedBy: () => [],
  notifySameModel: vi.fn(),
  report: vi.fn(),
  pollMs: 2,
  maxWaitMs: 60,
});

/** A claims helper over a real flow state, recording each handle it begins. */
function claimsOver(flow = flowState()) {
  const begun: Array<{ order: number; done: ReturnType<typeof vi.fn>; handle: { done(): void } }> = [];
  const claims = spawnWriterClaims((order) => {
    const writer = flow.beginWriter(undefined, order);
    const done = vi.fn(() => writer.done());
    const handle = { done };
    begun.push({ order, done, handle });
    return handle;
  });
  return { claims, begun, flow };
}

describe('spawnWriterClaims', () => {
  it('regression: a call named as dispatching whose execute never ran (a Stop in between) leaves no stale id for the next take', () => {
    const { claims } = claimsOver();
    claims.onRequested(CODE, 'c1');
    claims.onDispatching('c1');
    claims.onSettled(['c1']);
    // A later direct run (no call id, no dispatching) claims by arguments; a stale 'c1' would make its take look for id c1 and miss.
    claims.onRequested(CODE);
    expect(claims.take(CODE).handle).toBeDefined();
  });

  it('regression: an abandoned (declined) dispatching call clears the dispatching id too', () => {
    const { claims } = claimsOver();
    claims.onRequested(CODE, 'r1');
    claims.onDispatching('r1');
    claims.onAbandoned(CODE, 'r1');
    claims.onRequested(CODE);
    expect(claims.take(CODE).handle).toBeDefined();
  });

  it('claims a writer on request and hands the SAME claim to the call that runs', () => {
    const { claims, begun } = claimsOver();
    claims.onRequested(CODE, 'c1');
    claims.onDispatching('c1');
    const taken = claims.take(CODE);
    expect(begun).toHaveLength(1);
    expect(taken.handle).toBeDefined();
  });

  it('regression: a claim is found by tool_call id, so arguments rewritten by a gate or directive do not lose it', () => {
    const { claims, begun } = claimsOver();
    claims.onRequested(CODE, 'c1');
    claims.onDispatching('c1');
    const taken = claims.take({ ...CODE, task: `${CODE.task} (with the directive's note)` });
    expect(taken.handle).toBeDefined();
    // Taken: the step's end leaves nothing to settle.
    claims.onSettled(['c1']);
    expect(begun[0]!.done).not.toHaveBeenCalled();
  });

  it('regression: two identical calls claim twice and each takes its OWN claim by id', () => {
    const { claims, begun } = claimsOver();
    claims.onRequested(CODE, 'a');
    claims.onRequested(CODE, 'b');
    claims.onDispatching('b');
    expect(claims.take(CODE).handle).toBe(begun[1]!.handle);
    claims.onDispatching('a');
    expect(claims.take(CODE).handle).toBe(begun[0]!.handle);
  });

  it('regression: a call the step skipped is settled by `onSettled`, an untaken claim only', () => {
    const { claims, begun } = claimsOver();
    claims.onRequested(CODE, 'ran');
    claims.onRequested({ ...CODE, label: 'second' }, 'skipped');
    claims.onDispatching('ran');
    claims.take(CODE);
    claims.onSettled(['ran', 'skipped']);
    expect(begun[0]!.done).not.toHaveBeenCalled();
    expect(begun[1]!.done).toHaveBeenCalledTimes(1);
  });

  it('regression: a declined call settles its claim by id', () => {
    const { claims, begun } = claimsOver();
    claims.onRequested(CODE, 'c1');
    claims.onAbandoned({ ...CODE, task: 'changed by a directive' }, 'c1');
    expect(begun[0]!.done).toHaveBeenCalledTimes(1);
  });

  it('claims nothing for a review, or a named agent', () => {
    const { claims, begun } = claimsOver();
    claims.onRequested(REVIEW, 'r');
    claims.onRequested({ ...CODE, as_agent: 'dev' }, 'n');
    expect(begun).toHaveLength(0);
  });

  it('claims nothing when the owner has no flow state to keep (begin answers undefined)', () => {
    const claims = spawnWriterClaims(() => undefined);
    claims.onRequested(CODE, 'c1');
    claims.onDispatching('c1');
    expect(claims.take(CODE).handle).toBeUndefined();
  });

  it('tells the running call its place among the batch spawns', () => {
    const { claims } = claimsOver();
    claims.onRequested(REVIEW, 'r');
    claims.onRequested(CODE, 'w');
    claims.onDispatching('w');
    expect(claims.take(CODE).order).toBe(1);
    claims.onDispatching('r');
    expect(claims.take(REVIEW).order).toBe(0);
  });

  it('regression: a reviewer waits only for writers ordered before it - never for a keyless claim ordered after it', async () => {
    const { claims, flow } = claimsOver();
    // The reviewer is listed first, the writer's claim is ordered after it and cannot start until the reviewer returns.
    claims.onRequested(REVIEW, 'r');
    claims.onRequested(CODE, 'w');
    claims.onDispatching('r');
    const { order } = claims.take(REVIEW);
    const started = Date.now();
    await flow.pickFor('review', { excludeOwnerModel: true }, {}, undefined, order);
    expect(Date.now() - started).toBeLessThan(40);
  });

  it('a reviewer still waits for a writer ordered BEFORE it (until it is settled)', async () => {
    const { claims, flow } = claimsOver();
    claims.onRequested(CODE, 'w');
    claims.onRequested(REVIEW, 'r');
    claims.onDispatching('r');
    const { order } = claims.take(REVIEW);
    const started = Date.now();
    await flow.pickFor('review', { excludeOwnerModel: true }, {}, undefined, order);
    expect(Date.now() - started).toBeGreaterThanOrEqual(50);
  });
});

describe('toolRequestPorts: the dispatching and settled ports', () => {
  it('tells each call its id, names the dispatching call, and settles a step per tool', () => {
    const seen: string[] = [];
    const ports = toolRequestPorts(
      (name) => (name === 'spawn_agent' ? {
        onRequested: (args, id) => seen.push(`req:${String(args.task)}:${id}`),
        onDispatching: (id) => seen.push(`dispatch:${id}`),
        onSettled: (ids) => seen.push(`settled:${ids.join(',')}`),
        onAbandoned: (args, id) => seen.push(`gone:${id}`),
      } : undefined),
      vi.fn(),
    );
    ports.onToolsRequested([{ id: 'a', name: 'spawn_agent', args: { task: 'x' } }, { id: 'b', name: 'read_file', args: {} }]);
    ports.onToolDispatching({ id: 'a', name: 'spawn_agent', args: { task: 'x' } });
    ports.onToolAbandoned({ id: 'a', name: 'spawn_agent', args: {} });
    ports.onToolsSettled([{ id: 'a', name: 'spawn_agent' }, { id: 'b', name: 'read_file' }, { id: 'c', name: 'spawn_agent' }]);
    expect(seen).toEqual(['req:x:a', 'dispatch:a', 'gone:a', 'settled:a,c']);
  });

  it('regression: a settle hook that throws is reported and never breaks the turn', () => {
    const report = vi.fn();
    const ports = toolRequestPorts(() => ({ onSettled: () => { throw new Error('boom'); } }), report);
    expect(() => ports.onToolsSettled([{ id: 'a', name: 'spawn_agent' }])).not.toThrow();
    expect(report).toHaveBeenCalledWith('spawn_agent', expect.any(Error));
  });
});
