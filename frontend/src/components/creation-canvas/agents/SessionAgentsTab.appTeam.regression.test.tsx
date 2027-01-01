/** What the World's Agents tab shows before the session can hold agents of its own, and when the app's own agents are open. */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasBoardBridge } from '../canvasBoardBridge';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
const list = vi.hoisted(() => vi.fn(async (_sessionId: string) => []));
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: { list }, sessionAgentRunsApi: { list: async () => [] } }));
vi.mock('../canvasRuntimeContext', () => ({ useCanvasLensScope: () => ({ sessionApp: { app: null }, showApp: () => undefined }) }));
vi.mock('@/lib/team/useTeamRoster', () => ({ useTeamRoster: () => ({ members: [] }) }));
vi.mock('./SessionAgentPanel', () => ({ SessionAgentPanel: () => null }));
vi.mock('./DraftSessionSave', () => ({ DraftSessionSave: () => null }));
vi.mock('./SessionAgentPicker', () => ({ SessionAgentPicker: () => <p>picker</p> }));

import { SessionAgentsTab } from './SessionAgentsTab';

const board = (patch: Partial<CanvasBoardBridge>) => ({
  sessionId: 's1', persistence: 'server', objects: [], edits: {}, agentNodes: [{ id: 'manifest:lead', data: { manifestAgent: { id: 'lead', tools: [] } } }], ...patch,
}) as unknown as CanvasBoardBridge;
const tab = (patch: Partial<CanvasBoardBridge>, focus?: { agentId?: string; nonce: number }) =>
  <SessionAgentsTab board={board(patch)} focus={focus} canRun workforce={<button type="button">Launch</button>} />;
const team = () => screen.getByText('Launch').closest('details')!;

beforeEach(() => vi.clearAllMocks());

describe('the app\'s own agents', () => {
  it('regression: in a draft session, where no other agent can work, they are open', () => {
    render(tab({ persistence: 'local' }));
    expect(team().open).toBe(true);
  });

  it('regression: "Open World Agents" opens them, and again when asked again; a person can fold them', async () => {
    const view = render(tab({}, { nonce: 1 }));
    await screen.findByText('picker');
    expect(team().open).toBe(true);
    team().open = false;
    view.rerender(tab({}, { nonce: 1 }));
    expect(team().open).toBe(false);
    view.rerender(tab({}, { nonce: 2 }));
    expect(team().open).toBe(true);
  });

  it('stay folded in a saved session nobody asked for them in, or where one agent was asked for', async () => {
    const view = render(tab({}));
    await screen.findByText('picker');
    expect(team().open).toBe(false);
    view.rerender(tab({}, { agentId: 'lead', nonce: 1 }));
    expect(team().open).toBe(false);
  });
});

it('regression: a session still being saved says so and asks for no agents, then lists them once it is saved', async () => {
  const view = render(tab({ sessionId: 's2', awaitingServer: 'saving' }));
  expect(screen.getByText(/^This session is being saved to your workspace\./)).toBeInTheDocument();
  expect(team().open).toBe(false);
  expect(list).not.toHaveBeenCalled();
  view.rerender(tab({ sessionId: 's2', awaitingServer: null }));
  expect(await screen.findByText('picker')).toBeInTheDocument();
  expect(list).toHaveBeenCalledWith('s2');
});

it.each([
  ['opening', /still opening/, false],
  ['refused', /could not be saved to your workspace/, true],
  ['unreadable', /was deleted or is no longer shared with you/, true],
  ['unreachable', /could not be loaded from your workspace/, false],
] as const)('regression: a session that is %s is not said to be being saved; the app\'s own agents are open only where no other can work', (awaitingServer, text, open) => {
  render(tab({ sessionId: 's3', awaitingServer }));
  expect(screen.getByText(text)).toBeInTheDocument();
  expect(screen.queryByText(/is being saved/)).toBeNull();
  expect(team().open).toBe(open);
  expect(list).not.toHaveBeenCalled();
});
