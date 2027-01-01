import { beforeEach, describe, expect, it, vi } from 'vitest';
import { agentRun } from '@/lib/sessionAgents/sessionAgentTestkit';

const list = vi.hoisted(() => vi.fn());
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentRunsApi: { list } }));
const host = vi.hoisted(() => ({ steerSessionRun: vi.fn(), stopSessionRun: vi.fn() }));
vi.mock('@/lib/sessionAgents/sessionAgentHost', () => host);

import { runAgentControl } from './agentRunControl';

const args = { sessionId: 's1', agentId: 'content', message: ' Shorter ' };

beforeEach(() => {
  list.mockReset().mockResolvedValue([agentRun()]);
  host.steerSessionRun.mockReset().mockResolvedValue(undefined);
  host.stopSessionRun.mockReset().mockResolvedValue(undefined);
});

describe('runAgentControl', () => {
  it('steers and stops the agent\'s open run', async () => {
    expect(await runAgentControl('steer', args)).toEqual({ ok: true });
    expect(host.steerSessionRun).toHaveBeenCalledWith('s1', 7, 'Shorter');
    expect(await runAgentControl('cancel', args)).toEqual({ ok: true });
    expect(host.stopSessionRun).toHaveBeenCalledWith('s1', 7);
  });

  it('regression: never answers done when nothing runs', async () => {
    list.mockResolvedValue([agentRun({ status: 'succeeded' })]);
    expect(await runAgentControl('cancel', args)).toEqual({ ok: false, code: 'no_run' });
    expect(await runAgentControl('cancel', { ...args, sessionId: null })).toEqual({ ok: false, code: 'no_run' });
    expect(host.stopSessionRun).not.toHaveBeenCalled();
  });

  it('regression: a refusal is a refusal, with its reason', async () => {
    host.steerSessionRun.mockRejectedValue(new Error('The run is over.'));
    expect(await runAgentControl('steer', args)).toEqual({ ok: false, code: 'refused', reason: 'The run is over.' });
  });
});
