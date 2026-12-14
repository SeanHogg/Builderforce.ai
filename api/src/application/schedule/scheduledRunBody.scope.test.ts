import { describe, expect, it } from 'vitest';
import { approveGrants } from '@builderforce/agent-workforce/grant-approval';
import { runScopeOf, scheduledRunUrl, sessionContainerRunBody } from './scheduledRunBody';

const issued = {
  webToken: 'w', tenantToken: 't', user: { id: 'u1', email: 'a@b.c' }, tenant: { id: 3, name: 'Acme' },
  appBaseUrl: 'https://builderforce.ai', ttlSeconds: 1_200,
};
const approval = approveGrants({ name: 'g', autonomy: 'supervised', agents: [], externalActions: [], alwaysApprove: [], sources: [], ceiling: {} }, 'u1', new Date('2026-12-12T00:00:00Z'));
const spec = { projectId: 9, files: { 'builderforce.json': '{}' }, apiBaseUrl: 'https://api.builderforce.ai' };

describe('the run body carries the wake\'s scope', () => {
  it('regression: the approved grant set and the due objects ride in the workforce body', () => {
    const request = { runId: 'r1', sessionId: 's1', tenantId: 3, ownerUserId: 'u1', maxRunMs: 1, sessionDue: false, dueObjectIds: ['o1', 'o2'], approvedGrants: approval };
    const body = sessionContainerRunBody(request, issued, spec);
    expect(body.workforce).toEqual({ ...spec, sessionId: 's1', approvedGrants: approval, dueObjectIds: ['o1', 'o2'], sessionDue: false });
    expect(body.sessionUrl).toBe('https://builderforce.ai/create/s1?surface=app&play=scheduled&run=r1&objects=o1,o2&session=0');
  });
  it('the board-driven body carries the same scope beside the URL', () => {
    const body = sessionContainerRunBody({ runId: 'r1', sessionId: 's1', tenantId: 3, ownerUserId: 'u1', maxRunMs: 1, dueObjectIds: ['o1'], sessionDue: true }, issued, null);
    expect(body.scope).toEqual({ dueObjectIds: ['o1'] });
    expect(body.sessionUrl).toContain('&objects=o1');
    expect(body.sessionUrl).not.toContain('session=0');
  });
  it('a plain session-level run adds nothing', () => {
    expect(runScopeOf({ runId: 'r', sessionId: 's', tenantId: 1, ownerUserId: 'u', maxRunMs: 1, sessionDue: true, dueObjectIds: [], approvedGrants: null })).toEqual({});
    expect(scheduledRunUrl('https://x.y', 's', 'r')).toBe('https://x.y/create/s?surface=app&play=scheduled&run=r');
  });
});
