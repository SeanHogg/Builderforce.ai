// @vitest-environment jsdom
/**
 * The open app puts its controls in the object panel's header through `CanvasSurfaceActionsProvider`, and reads that same provider, so
 * it is drawn again by what it publishes. The provider, the workspace and everything its controls are made of are the real ones here;
 * only the runtime, the panels and the board around it stand in.
 */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installMatchMedia, type PhoneViewportHandle } from '@/test/phoneViewport';

/** Far more draws than an app needs to settle; one that goes on is stopped here instead of hanging the run. */
const TOO_MANY = 40;
const held = vi.hoisted(() => ({
  draws: 0,
  started: vi.fn(async () => undefined),
  // As `useWorkspaceRun` gives them: kept for as long as nothing of the run changes.
  application: { start: async () => ({ ok: true }), stop: async () => undefined, status: () => null, restart: async () => undefined, writeManifest: async () => undefined },
  play: vi.fn((_project: string, start: () => Promise<void>, _options?: unknown) => { void start(); }),
  brain: { openWorldAgent: () => undefined },
}));
const nothing = vi.hoisted(() => () => null);

vi.mock('@/components/builder/WorkspaceOverlays', () => ({
  WorkspaceOverlays: () => {
    held.draws += 1;
    if (held.draws > TOO_MANY) throw new Error('The workspace never settles');
    return null;
  },
}));
vi.mock('@/components/builder/WorkspaceCenter', () => ({ WorkspaceCenter: nothing }));
vi.mock('@/components/builder/WorkspaceSidePanels', () => ({ WorkspaceSidePanels: nothing }));
vi.mock('@/components/builder/PreviewToolbar', () => ({ PreviewToolbar: nothing }));
vi.mock('@/components/builder/ProblemsFootItem', () => ({ ProblemsFootItem: nothing }));
vi.mock('@/components/builder/DownloadProjectButton', () => ({ DownloadProjectButton: nothing }));
vi.mock('@/components/builder/VoiceGenerateButton', () => ({ VoiceGenerateButton: nothing }));
vi.mock('@/components/builder/useWorkspaceRun', () => ({
  useWorkspaceRun: () => ({ application: held.application, run: held.started, phase: 'idle', previewPhase: 'idle', previewUrl: undefined, hasAgents: false }),
}));
vi.mock('@/components/builder/useWorkspaceFiles', () => ({ useWorkspaceFiles: () => ({ openFile: async () => undefined }) }));
vi.mock('@/hooks/useCollaboration', () => ({ useCollaboration: () => ({ doc: null, connected: false }) }));
vi.mock('@/hooks/useLazyShell', () => ({ useLazyShell: () => () => undefined }));
vi.mock('@/lib/voiceStudio', () => ({ useVoiceStudio: () => ({}) }));
vi.mock('@/lib/browserRuntime/previewRuntime', () => ({ sharedRuntimeInUse: () => false, yieldSharedPreviewRuntime: async () => undefined }));
vi.mock('@/lib/workspace/runtimeElsewhere', () => ({ useRuntimeElsewhere: () => false }));
vi.mock('@/lib/workspace/workspacePlay', () => ({ playSession: held.play }));
vi.mock('@/lib/workspace/scheduledPlay', () => ({
  claimScheduledRun: () => false, runScheduledPlay: async () => undefined, scheduledRunFrom: () => null, SCHEDULED_RUN_GLOBAL: 'run',
}));
vi.mock('@/lib/workspace/scheduledRunPorts', () => ({ scheduledRunPorts: () => ({}) }));
vi.mock('@/lib/runTarget/cloudScheduleHost', () => ({ enterCloudScheduledRun: () => undefined, runCloudScheduleDue: async () => undefined }));
vi.mock('./canvasActionsContext', () => ({ useCanvasActionGroup: () => held.brain }));
vi.mock('./canvasRuntimeContext', () => ({ useCanvasSync: () => ({ boardLoaded: true, serverRoleResolved: true }) }));
vi.mock('./chrome/canvasSessionContext', () => ({
  useCanvasSessionFacts: () => ({ sessionId: 'board', persistence: 'local', boardPath: '/create/board' }),
  useCanvasSessionControls: () => ({ canRun: true }),
}));

import type { SessionApp } from '@/lib/canvasSessionApp';
import { resetSiteRuns } from '@/lib/workspace/siteRunRegistry';
import { CanvasAppWorkspace } from './CanvasAppWorkspace';
import { CanvasSurfaceActionsProvider, useContributedSurfaceActions, type CanvasSurfaceContribution } from './canvasSurfaceActions';

const APP: SessionApp = {
  nodeId: 'app', title: 'Shop', modality: 'designer', binding: null, localKey: 'shop', primary: true, starter: false,
  store: { id: 'local-shop' } as unknown as SessionApp['store'],
};
const NO_FILES: [] = [];
const selectApp = () => undefined;

const panel: { header: CanvasSurfaceContribution } = { header: {} };
/** The object panel's header: it reads what the open app published. */
function Header() {
  panel.header = useContributedSurfaceActions();
  return null;
}
// The list of apps is new whenever the board is drawn, as on the board.
const board = () => (
  <CanvasSurfaceActionsProvider>
    <Header />
    <CanvasAppWorkspace app={APP} apps={[APP]} initialFiles={NO_FILES} onSelectApp={selectApp} active />
  </CanvasSurfaceActionsProvider>
);
const settle = () => act(async () => { await Promise.resolve(); });

let viewport: PhoneViewportHandle;
beforeEach(() => {
  held.draws = 0;
  held.started.mockClear();
  held.play.mockClear();
  viewport = installMatchMedia(1400);
});
afterEach(() => { cleanup(); resetSiteRuns(); viewport.restore(); });

it('regression: an open app publishes its controls and settles', async () => {
  render(board());
  await settle();
  expect(panel.header.run).toMatchObject({ phase: 'idle', active: false });
  expect(held.draws).toBeLessThan(10);
  const settled = held.draws;
  await settle();
  expect(held.draws).toBe(settled);
});

it('regression: an app that is drawn again with nothing changed does not publish again', async () => {
  const view = render(board());
  await settle();
  const published = panel.header, drawn = held.draws;
  view.rerender(board());
  await settle();
  expect(held.draws).toBeGreaterThan(drawn);
  expect(panel.header).toBe(published);
});

it('regression: Play in the header starts the app', async () => {
  render(board());
  await settle();
  await act(async () => { panel.header.run?.toggle?.(); await Promise.resolve(); });
  expect(held.play).toHaveBeenCalledExactlyOnceWith('local-shop', expect.any(Function), { siteId: 'app' });
  await vi.waitFor(() => expect(held.started).toHaveBeenCalledOnce());
});
