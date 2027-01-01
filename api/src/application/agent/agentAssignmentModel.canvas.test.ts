import { describe, expect, it } from 'vitest';
import { ROUTABLE_SCOPES, toAssignment } from './agentAssignmentModel';

const at = new Date('2026-12-31T00:00:00.000Z');
const row = (scope: string) => ({
  id: 'a', tenantId: 7, segmentId: null, agentKind: 'workforce', agentRef: 'agent-1', scope, scopeId: '1', executionScope: 'project', role: 'default', name: null,
  runtime: null, target: null, taskTemplate: 'Do it', requiredCapabilities: null, model: 'm-1', position: 0, agentHandle: 1, projectId: null, governance: null,
  access: { default: 'edit' }, addedBy: null, createdAt: at, updatedAt: at,
});

describe('the canvas scope', () => {
  it('regression: the generic assignment API does not serve it — it cannot check the board role', () => {
    expect(ROUTABLE_SCOPES).not.toContain('canvas');
  });

  it('only a canvas row carries what the agent does and may touch', () => {
    expect(toAssignment(row('canvas')).session).toEqual({ taskTemplate: 'Do it', model: 'm-1', access: { default: 'edit' } });
    expect(toAssignment(row('project'))).not.toHaveProperty('session');
  });
});
