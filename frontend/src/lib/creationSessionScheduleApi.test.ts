import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('./apiClient', () => ({ apiRequest }));

import { creationSessionScheduleApi } from './creationSessionScheduleApi';

const schedule = { enabled: true, everyMinutes: 60 as const, timezone: 'UTC' };

beforeEach(() => apiRequest.mockReset().mockResolvedValue({}));

describe('creationSessionScheduleApi.set', () => {
  it('regression: a 409 (grants_changed / grants_unknown) is an expected answer, so it is not reported as a failure', async () => {
    await creationSessionScheduleApi.set('s1', schedule);
    expect(apiRequest).toHaveBeenCalledWith('/api/creation-sessions/s1/schedule', expect.objectContaining({ method: 'PUT', expectedErrors: [409] }));
  });

  it('sends the approval only when one is given: undefined keeps, null revokes', async () => {
    await creationSessionScheduleApi.set('s1', schedule);
    await creationSessionScheduleApi.set('s1', schedule, null);
    const bodies = apiRequest.mock.calls.map((call) => JSON.parse((call[1] as { body: string }).body) as Record<string, unknown>);
    expect(bodies[0]).not.toHaveProperty('grantApproval');
    expect(bodies[1]).toHaveProperty('grantApproval', null);
  });

  it('regression: the object-schedule fingerprint travels with the save only when the settings have one', async () => {
    await creationSessionScheduleApi.set('s1', schedule, undefined, 'abc123');
    await creationSessionScheduleApi.set('s1', schedule);
    const bodies = apiRequest.mock.calls.map((call) => JSON.parse((call[1] as { body: string }).body) as Record<string, unknown>);
    expect(bodies[0]).toHaveProperty('objectsFingerprint', 'abc123');
    expect(bodies[1]).not.toHaveProperty('objectsFingerprint');
  });
});
