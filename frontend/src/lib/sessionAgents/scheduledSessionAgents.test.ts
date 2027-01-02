import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentRun, assignment } from './sessionAgentTestkit';

const api = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn() }));
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: { list: api.list }, sessionAgentRunsApi: { get: api.get } }));
const host = vi.hoisted(() => ({ startSessionAgent: vi.fn(), startFailureOf: vi.fn(() => null as unknown) }));
vi.mock('./sessionAgentHost', () => host);

import { runScheduledAgents } from './scheduledSessionAgents';
import { endStart, setStarting } from './tabRuns';

beforeEach(() => {
  api.get.mockReset().mockResolvedValue(agentRun({ status: 'succeeded' }));
  host.startSessionAgent.mockReset().mockResolvedValue({ runId: 7, over: Promise.resolve() });
  host.startFailureOf.mockReset().mockReturnValue(null);
});

describe('runScheduledAgents', () => {
  it('runs every assigned agent that has something to do, in the app that is up', async () => {
    api.list.mockResolvedValue([assignment(), assignment({ agentRef: 'idle', instructions: ' ' })]);
    expect(await runScheduledAgents('s1', '3')).toEqual({ ran: 1, failures: [] });
    expect(host.startSessionAgent).toHaveBeenCalledOnce();
    expect(host.startSessionAgent).toHaveBeenCalledWith('s1', 'manifest:content', expect.objectContaining({ projectKey: '3' }));
  });

  it('regression: the app\'s card goes with the start, so an app with no manifest hosts a scheduled run too', async () => {
    api.list.mockResolvedValue([assignment()]);
    await runScheduledAgents('s1', '3', { siteId: 'site', title: 'Shop' });
    expect(host.startSessionAgent).toHaveBeenCalledWith('s1', 'manifest:content', expect.objectContaining({ projectKey: '3', siteId: 'site', title: 'Shop' }));
  });

  it('regression: an agent the API does not start on a schedule is skipped, with the reason', async () => {
    api.list.mockResolvedValue([assignment({ agentRef: 'b', name: 'Scout' })]);
    host.startSessionAgent.mockResolvedValue(null);
    host.startFailureOf.mockReturnValue({ code: 'author_may_not_run', error: Object.assign(new Error('saved by someone else'), { code: 'author_may_not_run' }) });
    expect(await runScheduledAgents('s1', '3')).toEqual({ ran: 0, failures: [], skipped: ['Scout: saved by someone else'] });
  });

  it('regression: a start somebody cancelled is skipped with its own reason, and is no failure', async () => {
    api.list.mockResolvedValue([assignment({ agentRef: 'b', name: 'Scout' })]);
    host.startSessionAgent.mockResolvedValue(null);
    expect(await runScheduledAgents('s1', '3')).toEqual({ ran: 0, failures: [], skipped: ['Scout: its start was cancelled'] });
  });

  it('regression: an agent that is being started already is named as that, not as cancelled', async () => {
    api.list.mockResolvedValue([assignment({ agentRef: 'b', name: 'Scout' })]);
    setStarting('s1', 'b', 'run');
    expect(await runScheduledAgents('s1', '3')).toEqual({ ran: 0, failures: ['Scout: it is already being started'] });
    expect(host.startSessionAgent).not.toHaveBeenCalled();
    endStart('s1', 'b');
  });

  it('names each agent that did not start or did not succeed, and lets the others run', async () => {
    api.list.mockResolvedValue([assignment(), assignment({ agentRef: 'b', name: 'Scout' }), assignment({ agentRef: 'c', name: 'Third' })]);
    host.startSessionAgent.mockImplementation(async (_session: string, ref: string) => (ref === 'b' ? null : { runId: ref === 'c' ? 9 : 7, over: Promise.resolve() }));
    host.startFailureOf.mockReturnValue({ code: 'already_running', error: new Error('It is already working.') });
    api.get.mockImplementation(async (_session: string, id: number) => agentRun(id === 9 ? { status: 'failed', error: 'No model' } : { status: 'succeeded' }));
    expect(await runScheduledAgents('s1', '3')).toEqual({ ran: 1, failures: ['Scout: It is already working.', 'Third: No model'] });
  });
});
