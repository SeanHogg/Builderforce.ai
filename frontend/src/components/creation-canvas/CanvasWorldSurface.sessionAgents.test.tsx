// @vitest-environment jsdom
/** On a board the World's Agents tab is where an agent is given its work; anywhere else it is the app's workforce alone. */
import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AgentWorldSurfaceProps } from '@builderforce/knowledge-graph-view';
import { CanvasBoardBridgeProvider, type CanvasBoardBridge } from './canvasBoardBridge';

const seen = vi.hoisted(() => ({ props: undefined as AgentWorldSurfaceProps | undefined }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  AgentWorldSurface: (props: AgentWorldSurfaceProps) => { seen.props = props; return null; },
}));

import { SessionAgentsTab } from './agents/SessionAgentsTab';
import { CanvasWorldSurface } from './CanvasWorldSurface';

const board = { sessionId: 's1', persistence: 'local', objects: [], agentNodes: [], edits: null, viewer: null, notice: vi.fn() } as unknown as CanvasBoardBridge;

beforeEach(() => { seen.props = undefined; });

it('regression: the Agents tab of a board is the session\'s agents, opened on the agent somebody asked for', () => {
  const agentsRequest = { agentId: 'content', nonce: 1 };
  render(<CanvasBoardBridgeProvider value={board}><CanvasWorldSurface projectId={null} reading="room" agentsRequest={agentsRequest} canRun={false} /></CanvasBoardBridgeProvider>);
  const tab = seen.props?.tabPanels?.agents as ReactElement<{ focus: unknown; canRun: boolean }>;
  expect(tab.type).toBe(SessionAgentsTab);
  expect(tab.props).toMatchObject({ focus: agentsRequest, canRun: false });
});

it('away from a board there is no session to assign an agent to', () => {
  render(<CanvasWorldSurface projectId={null} />);
  expect(seen.props?.tabPanels?.agents).toBeUndefined();
});
