import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assignment } from './sessionAgentTestkit';

const api = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn(), remove: vi.fn(async () => undefined) }));
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: api }));

import { assignmentOf, canvasCallRoute, removeSessionAgent, saveSessionAgent, wasAssigned } from './sessionAssignments';

beforeEach(() => void api.list.mockReset());

describe('session assignments', () => {
  it('knows a manifest agent by its bare id and by its reference', () => {
    const agents = [assignment()];
    expect(assignmentOf(agents, 'content')).toBe(agents[0]);
    expect(assignmentOf(agents, 'manifest:content')).toBe(agents[0]);
    expect(assignmentOf(agents, 'other')).toBeUndefined();
  });

  it('regression: an assigned agent\'s canvas call goes through the API, an unassigned one stays in the tab', async () => {
    api.list.mockResolvedValue([assignment()]);
    expect(await canvasCallRoute('route', 'content')).toBe('session');
    expect(await canvasCallRoute('route', 'other')).toBe('tab');
    api.list.mockRejectedValue(new Error('offline'));
    expect(await canvasCallRoute('route', 'other')).toBe('session');
  });

  it('a saved or removed assignment is known at once', async () => {
    api.save.mockResolvedValue(assignment());
    expect(wasAssigned('known', 'content')).toBe(false);
    await saveSessionAgent('known', { agentKind: 'manifest', agentRef: 'manifest:content' });
    expect(wasAssigned('known', 'content')).toBe(true);
    await removeSessionAgent('known', 'manifest:content');
    expect(wasAssigned('known', 'content')).toBe(false);
  });
});
