import { beforeEach, describe, expect, it, vi } from 'vitest';

const issue = vi.hoisted(() => vi.fn());
const revoke = vi.hoisted(() => vi.fn());
vi.mock('../database/connection', () => ({ buildDatabase: () => ({}) }));
vi.mock('../../application/schedule/scheduledRunSession', () => ({ issueScheduledRunSession: issue, revokeScheduledRunSession: revoke }));
vi.mock('./sessionContainerWorkforceSpec', () => ({ loadWorkforceRunSpec: async () => ({ projectId: 9, files: { 'builderforce.json': '{}' } }) }));
vi.mock('./SessionContainerDO', () => ({ SESSION_CONTAINER_PREFIX: 'session:' }));
vi.mock('../../env', () => ({ resolveApiOrigin: () => 'https://api.example.test' }));

import { sessionContainerRunHost } from './sessionContainerRunHost';

describe('sessionContainerRunHost: the run is the schedule owner', () => {
  beforeEach(() => {
    issue.mockReset().mockResolvedValue({
      authSessionId: 'a', webToken: 'w', tenantToken: 't', user: { id: 'owner-1', email: 'o@example.test' }, tenant: { id: 3, name: 'Acme' }, appBaseUrl: 'https://builderforce.ai', ttlSeconds: 1_200,
    });
    revoke.mockReset().mockResolvedValue(undefined);
  });

  it('regression: a cloud workforce run carries the owner\'s session, so its canvas tool calls are a board member\'s, not refused for having no userId', async () => {
    let sent: { session: { user: { id: string }; tenantToken: string }; workforce: { sessionId: string } } | undefined;
    const env = {
      SESSION_CONTAINER: {
        idFromName: (name: string) => name,
        get: () => ({ fetch: async (_url: string, init: { body: string }) => { sent = JSON.parse(init.body); return Response.json({ status: 'succeeded' }); } }),
      },
    } as never;
    const outcome = await sessionContainerRunHost(env).run({ runId: 'r1', sessionId: 's1', tenantId: 3, ownerUserId: 'owner-1', maxRunMs: 60_000 } as never);
    expect(outcome.status).toBe('succeeded');
    // The session is minted FOR the schedule's owner (the accountable member) …
    expect(issue.mock.calls[0]![2]).toMatchObject({ tenantId: 3, userId: 'owner-1', sessionId: 's1' });
    // … and handed to the container with the board it speaks in, so the workforce calls the API as that member.
    expect(sent?.session.user.id).toBe('owner-1');
    expect(sent?.session.tenantToken).toBe('t');
    expect(sent?.workforce.sessionId).toBe('s1');
    expect(revoke).toHaveBeenCalledTimes(1);
  });
});
