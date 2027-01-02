import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionAgentBrief, SessionAgentRunEvent, SessionAgentRunReport } from '@/lib/sessionAgentsApi';
import { runAgentInRuntime, type HostedRunDeps } from './runAgentInRuntime';
import { RUNTIME_STOPPED } from '@builderforce/agent-workforce/session-run/contract';
import { agentRun, fakeAppSession, OBJECT_ID } from './sessionAgentTestkit';

/** One agent, worked by the real kernel in a fake app, with a scripted model. */

const AGENT = { id: 'manifest:content', name: 'Content', runId: 7 };
const BRIEF: SessionAgentBrief = {
  runId: 7, sessionId: 's1', projectId: 3, agent: { ref: 'manifest:content', kind: 'manifest', name: 'Content' }, model: 'worker-1',
  instructions: 'Write the plan', tools: ['canvas.objects.update'], access: { objects: {}, default: 'ask', askFirst: [] }, acceptance: [],
  canvasTool: { path: '/api/workforce/canvas-tool', agent: AGENT }, prompt: 'Write the plan.',
};
/** Each call to the API carries the signal that gives it up once its time is over. */
const TIME_LIMIT = expect.any(AbortSignal);
const RUNNING: SessionAgentRunReport = { status: 'running', accepted: true, controls: [] };
const says = (content: string) => ({ model: 'served-1', choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] });
const calls = (args: unknown) => ({
  model: 'served-1',
  choices: [{ message: { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'canvas_objects_update', arguments: JSON.stringify(args) } }] }, finish_reason: 'tool_calls' }],
});

let events: SessionAgentRunEvent[];
const report = vi.fn<HostedRunDeps['api']['report']>();
const finish = vi.fn(async () => agentRun({ status: 'succeeded' }));
const review = vi.fn(async () => agentRun({ status: 'succeeded' }));
const complete = vi.fn<HostedRunDeps['complete']>();
const canvas = { call: vi.fn(async () => ({ ok: true as const, result: {} })) };

beforeEach(() => {
  events = [];
  for (const mock of [finish, review, canvas.call]) mock.mockClear();
  complete.mockReset();
  report.mockReset().mockImplementation(async (_session, _run, sent) => { events.push(...sent); return RUNNING; });
});

function host(app = fakeAppSession()) {
  return runAgentInRuntime({ brief: BRIEF, runtime: { id: 'web:1', session: app.session }, api: { report, finish, review }, complete, canvas, onStored: vi.fn() });
}

describe('runAgentInRuntime', () => {
  it('works through the brief\'s canvas route, reports what it saw, finishes with the models that answered, and asks for the review', async () => {
    const args = { objectId: OBJECT_ID, fields: { title: 'Plan' } };
    complete.mockResolvedValueOnce(calls(args)).mockResolvedValue(says('The plan is written.'));
    await host().over;
    expect(canvas.call).toHaveBeenCalledWith({ sessionId: 's1', agent: AGENT, tool: 'canvas.objects.update', args });
    expect(complete.mock.calls[0]![0]).toMatchObject({ model: 'worker-1' });
    expect(events).toContainEqual(expect.objectContaining({ type: 'note', title: 'The plan is written.' }));
    expect(events).toContainEqual(expect.objectContaining({ type: 'check', title: 'Web: live', ok: true }));
    expect(finish).toHaveBeenCalledWith('s1', 7, { outcome: 'succeeded', summary: 'The plan is written.', models: ['served-1'] }, TIME_LIMIT);
    expect(finish.mock.invocationCallOrder[0]!).toBeLessThan(review.mock.invocationCallOrder[0]!);
  });

  it('regression: a run stopped by a person is not finished by this host', async () => {
    report.mockResolvedValue({ ...RUNNING, status: 'cancelled' });
    complete.mockImplementation((_body, signal) => new Promise((_resolve, reject) => {
      if (signal?.aborted) reject(new Error('aborted'));
      signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const run = host();
    await vi.waitFor(() => expect(complete).toHaveBeenCalled());
    await run.hear();
    await run.over;
    expect(finish).not.toHaveBeenCalled();
    expect(review).not.toHaveBeenCalled();
  });

  it('fails the run when the app it works in is stopped', async () => {
    const app = fakeAppSession();
    complete.mockImplementation((_body, signal) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const run = host(app);
    await vi.waitFor(() => expect(complete).toHaveBeenCalled());
    app.stop();
    await run.over;
    expect(finish).toHaveBeenCalledWith('s1', 7, expect.objectContaining({ outcome: 'failed', error: RUNTIME_STOPPED }), TIME_LIMIT);
  });

  it('regression: an app that was stopped before the agent began ends the run, though it says nothing more', async () => {
    const app = fakeAppSession();
    app.stop();
    complete.mockImplementation((_body, signal) => new Promise((_resolve, reject) => {
      if (signal?.aborted) reject(new Error('aborted'));
      signal?.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    await host(app).over;
    expect(finish).toHaveBeenCalledWith('s1', 7, expect.objectContaining({ outcome: 'failed', error: RUNTIME_STOPPED }), TIME_LIMIT);
  });

  it('regression: a message that comes after the agent finished is noted as unread, not given to it or lost', async () => {
    complete.mockResolvedValue(says('Done.'));
    report.mockImplementation(async (_session, _run, sent, delivered) => {
      events.push(...sent);
      const finished = events.some(({ title }) => title === 'Done.');
      return { ...RUNNING, controls: finished && !delivered.includes(3) ? [{ id: 3, message: 'In euros' }] : [] };
    });
    await host().over;
    expect(events).toContainEqual(expect.objectContaining({ type: 'note', tool: 'person.message_unread', title: 'In euros' }));
    expect(events).not.toContainEqual(expect.objectContaining({ tool: 'person.message' }));
    expect(finish).toHaveBeenCalledWith('s1', 7, expect.objectContaining({ outcome: 'succeeded' }), TIME_LIMIT);
  });
});

describe('regression: a completed run is not lost to a failed request', () => {
  /** As either host's transport throws it. */
  const refusal = (status: number, code?: string) => Object.assign(new Error('refused'), { status, code });
  const DONE = { outcome: 'succeeded', summary: 'Done.', models: ['served-1'] };
  const onUnsaved = vi.fn<NonNullable<HostedRunDeps['onUnsaved']>>();
  const hostFinished = () => runAgentInRuntime({
    brief: BRIEF, runtime: { id: 'web:1', session: fakeAppSession().session }, api: { report, finish, review }, complete, canvas, onStored: vi.fn(), onUnsaved, saveWithinMs: 5_000,
  });

  beforeEach(() => {
    vi.useFakeTimers();
    onUnsaved.mockClear();
    complete.mockResolvedValue(says('Done.'));
  });
  afterEach(() => void vi.useRealTimers());

  const settle = async (run: { over: Promise<void> }, ms = 30_000) => { await vi.advanceTimersByTimeAsync(ms); await run.over; };

  it('a finish that failed once is told again', async () => {
    finish.mockRejectedValueOnce(new Error('offline'));
    await settle(hostFinished());
    expect(finish).toHaveBeenCalledTimes(2);
    expect(finish).toHaveBeenLastCalledWith('s1', 7, DONE, TIME_LIMIT);
    expect(review).toHaveBeenCalledOnce();
    expect(onUnsaved).not.toHaveBeenCalled();
  });

  it('steps that could not be sent are sent before the run is finished', async () => {
    report.mockRejectedValueOnce(new Error('offline'));
    await settle(hostFinished());
    expect(events).toContainEqual(expect.objectContaining({ title: 'Done.' }));
    expect(finish).toHaveBeenCalledOnce();
  });

  it('a run the API already ended is done', async () => {
    finish.mockRejectedValueOnce(refusal(409, 'not_running'));
    await settle(hostFinished());
    expect(finish).toHaveBeenCalledOnce();
    expect(onUnsaved).not.toHaveBeenCalled();
  });

  it('a report refused for good still tells how the run ended', async () => {
    report.mockRejectedValue(refusal(401));
    await settle(hostFinished());
    expect(finish).toHaveBeenCalledOnce();
  });

  it('what could never be stored is handed over, and nothing tries for ever', async () => {
    finish.mockRejectedValue(new Error('offline'));
    await settle(hostFinished());
    expect(onUnsaved).toHaveBeenCalledOnce();
    const tried = finish.mock.calls.length;
    await vi.advanceTimersByTimeAsync(600_000);
    expect(finish).toHaveBeenCalledTimes(tried);
    finish.mockReset().mockResolvedValue(agentRun({ status: 'succeeded' }));
    await expect(onUnsaved.mock.calls[0]![0]()).resolves.toBe(true);
    expect(finish).toHaveBeenCalledWith('s1', 7, DONE, TIME_LIMIT);
  });

  it('a model call that never answers ends, and the run with it', async () => {
    let given: AbortSignal | undefined;
    complete.mockReset().mockImplementation((_body, signal) => { given ??= signal; return new Promise(() => undefined); });
    const run = hostFinished();
    await vi.advanceTimersByTimeAsync(3_600_000);
    await run.over;
    expect(given?.aborted).toBe(true);
    expect(finish).toHaveBeenCalledWith('s1', 7, expect.objectContaining({ outcome: 'failed' }), TIME_LIMIT);
  });
});
