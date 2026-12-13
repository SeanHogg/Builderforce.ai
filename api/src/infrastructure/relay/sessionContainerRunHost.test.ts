import { describe, expect, it } from 'vitest';
import { scheduledRunUrl, sessionContainerRunBody } from './sessionContainerRunHost';

const request = { runId: 'r1', sessionId: 's1', tenantId: 3, ownerUserId: 'u1', maxRunMs: 900_000 };
const issued = {
  webToken: 'w', tenantToken: 't', user: { id: 'u1', email: 'a@b.c' }, tenant: { id: 3, name: 'Acme' },
  appBaseUrl: 'https://builderforce.ai', ttlSeconds: 1_200,
};

describe('sessionContainerRunBody', () => {
  it('without a workforce spec the body is the board-driven run it always was', () => {
    const body = sessionContainerRunBody(request, issued, null);
    expect(body).toEqual({ runId: 'r1', sessionUrl: scheduledRunUrl('https://builderforce.ai', 's1', 'r1'), maxRunMs: 900_000, session: issued });
    expect('workforce' in body).toBe(false);
  });

  it('regression: a session whose app declares agents sends the container its project files and the API origin, so it boots the runtime itself', () => {
    const body = sessionContainerRunBody(request, issued, { projectId: 9, files: { 'builderforce.json': '{}' }, apiBaseUrl: 'https://api.builderforce.ai' });
    // The session id rides with it: the workforce speaks in that board's chat (`chatPublisher.mjs`).
    expect(body.workforce).toEqual({ projectId: 9, files: { 'builderforce.json': '{}' }, apiBaseUrl: 'https://api.builderforce.ai', sessionId: 's1' });
    expect(body.session.tenantToken).toBe('t');
  });
});
