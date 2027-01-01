/**
 * A brand-new session is on screen before the server has accepted it. Asked about it then, the server answers "Session not found",
 * and the page covered its own Add and Send buttons with those errors. Nothing is asked until the server holds the session, and
 * everything is as soon as it does.
 */
import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { initialWorld } from '@builderforce/agent-world';
import { CanvasBoardBridgeProvider, serverSessionOf, type CanvasBoardBridge } from '../canvasBoardBridge';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
const asked = vi.hoisted(() => ({
  approvals: vi.fn(async (_sessionId: string) => []),
  agents: vi.fn(async (_sessionId: string) => []),
  runs: vi.fn(async (_sessionId: string) => []),
  widget: vi.fn(async (_sessionId: string, _widgetId: string) => null),
}));
vi.mock('@/lib/sessionAgentsApi', () => ({
  sessionAgentsApi: { approvals: asked.approvals, list: asked.agents },
  sessionAgentRunsApi: { list: asked.runs },
}));
vi.mock('@/lib/canvasWidgetApi', () => ({ resolveCanvasWidget: asked.widget }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

import { useWidgetPlacement } from '@/components/canvas-widgets/useWidgetPlacement';
import { useSessionAgentWorld } from './useSessionAgentWorld';
import { useSessionApprovalInbox } from './useSessionApprovalInbox';

const everything = Object.values(asked);
const bridge = (sessionId: string, patch: Partial<CanvasBoardBridge> = {}) => ({
  sessionId, persistence: 'server', edits: {}, objects: [], agentNodes: [], notice: vi.fn(), ...patch,
}) as unknown as CanvasBoardBridge;

beforeEach(() => vi.clearAllMocks());

describe('a session the server does not hold yet', () => {
  it('regression: nothing is asked about it, and everything is as soon as the server holds it', async () => {
    const desk = { worldState: initialWorld(), onAnswer: async () => undefined };
    let board = bridge('new-session', { awaitingServer: 'saving' });
    const wrapper = ({ children }: { children: ReactNode }) => <CanvasBoardBridgeProvider value={board}>{children}</CanvasBoardBridgeProvider>;
    const page = renderHook(() => {
      useSessionApprovalInbox(desk);
      useSessionAgentWorld(desk.worldState);
      useWidgetPlacement('object', 'widget');
    }, { wrapper });
    await new Promise((resolve) => setTimeout(resolve, 20));
    for (const ask of everything) expect(ask).not.toHaveBeenCalled();

    board = bridge('new-session', { awaitingServer: null });
    page.rerender();
    await waitFor(() => { for (const ask of everything) expect(ask).toHaveBeenCalled(); });
    for (const ask of everything) expect(ask.mock.calls[0]![0]).toBe('new-session');
  });

  it('a board that says nothing about waiting is held; a draft and no board have no session to ask about', () => {
    expect(serverSessionOf(bridge('s1'))).toBe('s1');
    for (const awaitingServer of ['opening', 'saving', 'refused', 'unreadable', 'unreachable'] as const) {
      expect(serverSessionOf(bridge('s1', { awaitingServer }))).toBeNull();
    }
    expect(serverSessionOf(bridge('s1', { persistence: 'local' }))).toBeNull();
    expect(serverSessionOf(null)).toBeNull();
  });
});
