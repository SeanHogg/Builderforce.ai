/** Fixtures the session-agent tests share: one assignment, one run, one step, and an app that is up. */
import type { RunSession } from '@/lib/runTarget/runTarget';
import type { SessionAgent, SessionAgentRunDetail, SessionAgentRunStep } from '@/lib/sessionAgentsApi';

export const OBJECT_ID = '11111111-1111-4111-8111-111111111111';

export const assignment = (patch: Partial<SessionAgent> = {}): SessionAgent => ({
  id: 'a1', agentKind: 'manifest', agentRef: 'manifest:content', name: 'Content', instructions: 'Write the plan', model: null,
  access: { objects: {}, default: 'read', askFirst: [] }, acceptance: [], savedBy: 'u1', updatedAt: '2026-01-01T00:00:00.000Z', ...patch,
});

export const agentRun = (patch: Partial<SessionAgentRunDetail> = {}): SessionAgentRunDetail => ({
  id: 7, sessionId: 's1', agentRef: 'manifest:content', agentName: 'Content', status: 'running', startedBy: 'u1',
  startedAt: '2026-01-01T00:01:00.000Z', finishedAt: null, summary: null, error: null, models: [], review: null, checks: [], waiting: 0, steps: [], ...patch,
});

export const runStep = (patch: Partial<SessionAgentRunStep> = {}): SessionAgentRunStep => ({
  id: 1, at: '2026-01-01T00:02:00.000Z', type: 'canvas', title: 'canvas.objects.update', detail: null, tool: 'canvas.objects.update',
  objectIds: [], ok: true, source: 'server', evidence: false, ...patch,
});

/** An app that is up until `stop()`. */
export function fakeAppSession() {
  const listeners = new Set<() => void>();
  let stopped = false;
  const session = {
    targetId: 'browser', services: () => [{ id: 'web', label: 'Web', state: 'live' }], stopped: () => stopped,
    onState: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  } as unknown as RunSession;
  return { session, stop: () => { stopped = true; for (const listener of [...listeners]) listener(); } };
}
