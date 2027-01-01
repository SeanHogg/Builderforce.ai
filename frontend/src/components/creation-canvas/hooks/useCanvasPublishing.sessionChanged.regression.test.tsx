/** A publish in a session still being saved leaves its project link waiting; signing out left whatever waited for it waiting for good. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

interface TestNode { id: string; position: { x: number; y: number }; data: Record<string, unknown> }

const h = vi.hoisted(() => {
  const board = {
    nodes: [] as TestNode[], edges: [], setEdges: () => undefined,
    setNodes: (next: (current: TestNode[]) => TestNode[]) => { board.nodes = next(board.nodes); },
  };
  return { board, createProject: vi.fn(async () => ({ id: 7, name: 'Site' })), apiRequest: vi.fn(), setNotice: vi.fn(), session: { sessionId: '', persistence: 'server', requireAccount: () => undefined } };
});
vi.mock('@/lib/apiClient', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/apiClient')>()), apiRequest: h.apiRequest }));
vi.mock('@/lib/api', () => ({ createProject: h.createProject }));
vi.mock('@/lib/siteApi', () => ({ publishSite: async () => ({ url: 'https://s', pathUrl: 'https://p', subdomain: 's', assetCount: 1, totalBytes: 1, versionToken: 'v' }) }));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => async () => true }));
vi.mock('@/i18n/useErrorMessage', () => ({ useErrorText: () => String }));
vi.mock('../canvasBoardSlices', () => ({
  useCanvasGraph: () => h.board,
  useCanvasSelection: () => ({ selectedNode: null, setSelectedId: () => undefined, setSelectedIds: () => undefined }),
  useCanvasNoticeWriters: () => ({ setNotice: h.setNotice }),
  useCanvasFlowRefs: () => ({ layoutViewportRef: { current: () => ({}) }, placeAppendedRef: { current: (_current: unknown, added: unknown[]) => added } }),
  useCanvasI18nSlice: () => ({ t: (key: string) => key }),
  useCanvasDrawingSlice: () => ({ connectionKind: 'smoothstep' }),
  useCanvasBranchingSlice: () => ({ creatingBuild: false, setCreatingBuild: () => undefined }),
}));
vi.mock('../chrome/canvasSessionContext', () => ({ useCanvasSessionFacts: () => h.session }));
vi.mock('../canvasRuntimeContext', () => ({ useCanvasLensScope: () => ({ openApp: () => undefined, sessionApp: { provisionApp: async () => undefined } }) }));
vi.mock('./useRecordAppDeployments', () => ({ useRecordAppDeployments: () => undefined }));

import { noteSessionHeld } from '@/lib/activeCanvasSyncStatus';
import { clearSession } from '@/lib/auth';
import { useCanvasPublishing } from './useCanvasPublishing';

const siteStatus = () => h.board.nodes.find((node) => node.id === 'w1')!.data.status;
const settled = () => act(async () => { await new Promise((done) => setTimeout(done, 20)); });
const requests = () => h.apiRequest.mock.calls.map(([path]) => String(path));

/** Publishes the board's website while the server does not hold the session yet: the link and the outcomes wait. */
async function publishWhileSaving(sessionId: string) {
  h.session.sessionId = sessionId;
  noteSessionHeld(sessionId, false);
  const { result } = renderHook(() => useCanvasPublishing());
  act(() => result.current.publishWebsite('w1'));
  await waitFor(() => expect(siteStatus()).toBe('Published'));
  expect(requests()).toEqual([]);
  h.setNotice.mockClear();
}

beforeEach(() => {
  h.board.nodes = [{ id: 'w1', position: { x: 0, y: 0 }, data: { kind: 'website', title: 'Site', status: 'Draft' } }];
  h.apiRequest.mockReset().mockResolvedValue({});
  h.setNotice.mockClear();
});

it('regression: after a sign-out the publish is not left busy, and nobody is told of the link that was not sent', async () => {
  await publishWhileSaving('left');
  act(() => clearSession());
  await settled();
  expect(siteStatus()).toBe('Published');
  expect(h.setNotice).not.toHaveBeenCalled();
  // Neither the link, nor an outcome, nor a failure report.
  expect(requests()).toEqual([]);
});

it('regression: a session that stops being held while the project is created does not hold up the publish', async () => {
  h.session.sessionId = 'lost';
  noteSessionHeld('lost', true);
  h.createProject.mockImplementationOnce(async () => { noteSessionHeld('lost', false); return { id: 7, name: 'Site' }; });
  const { result } = renderHook(() => useCanvasPublishing());
  act(() => result.current.publishWebsite('w1'));
  await waitFor(() => expect(siteStatus()).toBe('Published'));
  const links = () => requests().filter((path) => path.endsWith('/lost/projects'));
  expect(links()).toHaveLength(0);
  act(() => noteSessionHeld('lost', true));
  await settled();
  expect(links()).toHaveLength(1);
});

it('a link that fails on its own is still reported', async () => {
  await publishWhileSaving('saved');
  h.apiRequest.mockImplementation(async (path: string) => { if (path.endsWith('/projects')) throw new Error('no link'); return {}; });
  act(() => noteSessionHeld('saved', true));
  await settled();
  expect(JSON.stringify(h.apiRequest.mock.calls.filter(([path]) => path === '/product-report'))).toContain('CanvasPublishProjectLinkFailed');
});
