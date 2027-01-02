/** "Give it a task" for one of the app's own agents: offered only while the app's workforce, which hands it the task, is launched. */
import { act, cleanup, render, screen } from '@testing-library/react';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DockedBrainProvider } from '@/lib/brain/dockedBrain';
import { publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import { assignment, fakeAppSession } from '@/lib/sessionAgents/sessionAgentTestkit';
import type { SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import { HostWorldProvider } from '../hostWorld/hostWorldContext';
import { hostWorldPorts } from '../testing/hostWorldPorts';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: {}, sessionAgentRunsApi: { list: async () => [] } }));
vi.mock('@/components/llm/ModelSelect', () => ({ ModelSelect: () => null }));
vi.mock('@/components/creation-sessions/SessionScheduleSettings', () => ({ SessionScheduleSettings: () => null }));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => async () => true }));
const tab = vi.hoisted(() => ({ launched: undefined as unknown, listeners: new Set<() => void>() }));
vi.mock('@/lib/workforce/tabWorkforces', () => ({
  workforceFor: (projectId: string) => (projectId === '3' ? tab.launched : undefined),
  runStopped: () => false,
  subscribeWorkforces: (listener: () => void) => { tab.listeners.add(listener); return () => { tab.listeners.delete(listener); }; },
}));

import { SessionAgentPanel } from './SessionAgentPanel';

let app: ReturnType<typeof fakeAppSession>;
let count = 0;
const launch = (agents: string[] | null) => act(() => {
  tab.launched = agents && { org: { agents: agents.map((id) => ({ id })) }, session: app.session };
  for (const listener of [...tab.listeners]) listener();
});
const option: SessionAgentOption = { kind: 'manifest', ref: 'manifest:content', name: 'content', role: 'Writer', area: null };
const panel = (siteId = 'site') => (
  <DockedBrainProvider reveal={() => undefined} seed={() => undefined}>
    <SessionAgentPanel
      sessionId={`task-${++count}`} option={option} assigned={assignment()} objects={[]} canEdit canRun
      app={{ projectKey: '3', siteId, open: () => undefined }} onBack={() => undefined} onShow={() => undefined} onAnswer={() => undefined}
    />
  </DockedBrainProvider>
);
const task = () => screen.queryByRole('button', { name: 'Give it a task' });

beforeEach(() => {
  app = fakeAppSession();
  publishActiveRun({ projectId: '3', siteId: 'site', session: app.session, declined: [], blueprint: null });
});
afterEach(() => { cleanup(); withdrawActiveRun('3', app.session); tab.launched = undefined; tab.listeners.clear(); });

it('regression: an app\'s agent is offered a task only while the app\'s workforce is launched and it is in it', async () => {
  render(panel());
  // Its work can be run here all the same.
  expect(await screen.findByTestId('session-agent-next')).toBeInTheDocument();
  expect(task()).toBeNull();
  launch(['content', 'research']);
  expect(task()).toBeInTheDocument();
  launch(['research']);
  expect(task()).toBeNull();
  launch(['content']);
  expect(task()).toBeInTheDocument();
  launch(null);
  expect(task()).toBeNull();
});

it('regression: the workforce of a copied card takes no task for this one', async () => {
  launch(['content']);
  render(panel('copy'));
  expect(await screen.findByTestId('session-agent-next')).toBeInTheDocument();
  expect(task()).toBeNull();
});

it('regression: a host\'s chat, which has no workforce of this tab, is not offered for it', async () => {
  launch(['content']);
  render(<HostWorldProvider ports={hostWorldPorts()} world={initialWorld()} log={emptyReplayLog()}>{panel()}</HostWorldProvider>);
  expect(await screen.findByTestId('session-agent-next')).toBeInTheDocument();
  expect(task()).toBeNull();
});
