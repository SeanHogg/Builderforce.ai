import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { BrainRunSnapshot, RunKey } from '@seanhogg/builderforce-brain-embedded';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { roomStationInstances } from '@/lib/canvas/roomStations';
import type { CanvasBoardBridge } from '../canvasBoardBridge';
import { appManifestAgentNodes } from '@/lib/canvas/manifestAgents';

/**
 * A WORKFORCE agent's station: its steer and cancel reach the workforce running in this tab (assign / cancelAgent), never the
 * server's run store, which has no run for it. An agent no workforce runs is controlled by its session run (`agentStation.test.tsx`).
 */

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const cells = vi.hoisted(() => new Map<string, Partial<BrainRunSnapshot>>());
vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>();
  return {
    ...actual,
    useRunSnapshot: (key: RunKey | null) => {
      const snapshot = actual.useRunSnapshot(key);
      const override = key == null ? undefined : cells.get(String(key));
      return override ? { ...snapshot, ...override } : snapshot;
    },
  };
});

const callTool = vi.hoisted(() => vi.fn(async (_tool: string, _args: Record<string, unknown>) => ({ ok: true })));
vi.mock('@/lib/runTarget/runtimeTools/runtimeToolRouter', () => ({ callServerRuntimeTool: callTool }));

vi.mock('../phase/CanvasPhaseContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../phase/CanvasPhaseContext')>()),
  useCanvasPhase: () => ({ askBrain: vi.fn() }),
}));

const workforce = vi.hoisted(() => ({
  assign: vi.fn((_agentId: string, _task: string, _by?: string) => ({ ok: true as const, assignmentId: 'task-1' }) as { ok: true; assignmentId: string } | { ok: false; error: string }),
  cancelAgent: vi.fn((_agentId: string) => true),
  assignments: () => [],
}));
const published = vi.hoisted(() => ({ current: undefined as undefined | { org: { agents: Array<{ id: string }> }; workforce: unknown } }));
vi.mock('@/lib/workforce/publishWorkforceRuns', () => ({ publishedWorkforceFor: () => published.current }));

const { ROOM_STATION_VIEWS } = await import('./registry');
const { CanvasBoardBridgeProvider } = await import('../canvasBoardBridge');

const SESSION = 'agent-station-workforce';
const MANIFEST = { version: 1, capabilities: { agents: {} }, agents: { reviewer: { role: 'code-review', tools: ['env.run'] } } };
const OBJECTS: CanvasObject[] = [
  { id: 'manifest', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'code', title: 'Manifest', path: '.builderforce/builderforce.json', language: 'json', content: JSON.stringify(MANIFEST) } as CanvasObject['data'] },
];
const RUNNING: Partial<BrainRunSnapshot> = { running: true, activity: { phase: 'thinking', startedAt: Date.now(), step: 1 }, turn: null };

function renderPanel() {
  const bridge: CanvasBoardBridge = { sessionId: SESSION, title: 'Agents', persistence: 'local', settled: true, objects: OBJECTS, appManifest: null, agentNodes: appManifestAgentNodes(OBJECTS), viewer: { userId: 'u1', displayName: 'Ada' }, edits: null, notice: vi.fn() };
  const [instance] = roomStationInstances(OBJECTS).filter((candidate) => candidate.station === 'agents');
  const { Panel } = ROOM_STATION_VIEWS.agents;
  render(<CanvasBoardBridgeProvider value={bridge}><Panel instance={instance} /></CanvasBoardBridgeProvider>);
}

afterEach(() => {
  cells.clear();
  published.current = undefined;
  callTool.mockClear();
  workforce.assign.mockClear();
  workforce.cancelAgent.mockClear();
});

describe('a workforce agent in the room', () => {
  it('regression: steer assigns the direction to the workforce and never calls the server tools', async () => {
    published.current = { org: { agents: [{ id: 'reviewer' }] }, workforce };
    cells.set(`agent:${SESSION}:reviewer`, RUNNING);
    renderPanel();
    fireEvent.change(screen.getByLabelText('Direction for the agent'), { target: { value: '  Only review the API folder ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Steer' }));
    await waitFor(() => expect(workforce.assign).toHaveBeenCalledWith('reviewer', 'Only review the API folder', 'person'));
    expect(await screen.findByText('Direction sent to the agent.')).toBeInTheDocument();
    expect(callTool).not.toHaveBeenCalled();
  });

  it('regression: cancel cancels the agent in the workforce and never calls the server tools', async () => {
    published.current = { org: { agents: [{ id: 'reviewer' }] }, workforce };
    cells.set(`agent:${SESSION}:reviewer`, RUNNING);
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel run' }));
    await waitFor(() => expect(workforce.cancelAgent).toHaveBeenCalledWith('reviewer'));
    expect(await screen.findByText('Cancel sent to the agent.')).toBeInTheDocument();
    expect(callTool).not.toHaveBeenCalled();
  });

  it('regression: a refusal by the workforce says so in words, not as an unreachable agent', async () => {
    published.current = { org: { agents: [{ id: 'reviewer' }] }, workforce };
    workforce.cancelAgent.mockReturnValueOnce(false);
    cells.set(`agent:${SESSION}:reviewer`, RUNNING);
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel run' }));
    expect(await screen.findByText(/The workforce did not accept that/)).toBeInTheDocument();
    expect(screen.queryByText('The agent could not be reached. Try again.')).toBeNull();
  });

  it('an agent no workforce runs is not told to the workforce: a draft session has no run of its own to cancel', async () => {
    cells.set(`agent:${SESSION}:reviewer`, RUNNING);
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel run' }));
    expect(await screen.findByText('Nothing was sent: this agent has no run open in this session.')).toBeInTheDocument();
    expect(workforce.cancelAgent).not.toHaveBeenCalled();
  });
});
