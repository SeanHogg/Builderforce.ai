import { beforeEach, describe, expect, it, vi } from 'vitest';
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
    expect(finish).toHaveBeenCalledWith('s1', 7, { outcome: 'succeeded', summary: 'The plan is written.', models: ['served-1'] });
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
    expect(finish).toHaveBeenCalledWith('s1', 7, expect.objectContaining({ outcome: 'failed', error: RUNTIME_STOPPED }));
  });
});
