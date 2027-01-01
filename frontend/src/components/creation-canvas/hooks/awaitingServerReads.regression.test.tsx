/**
 * What a person can open or press in a brand-new session asked the server about it before the server had it, and showed "Session not
 * found". Each says why instead and asks nothing, and a panel left open loads by itself once the session is held.
 */
import type { ReactNode } from 'react';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
const downloadJson = vi.hoisted(() => vi.fn());
vi.mock('@/lib/download', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/download')>()), downloadJson }));
vi.mock('../canvasRuntimeState', () => ({ useCanvasRuntimeState: () => ({ setPendingInvitations: () => undefined }) }));
vi.mock('../CanvasAttributedOutcomes', () => ({ CanvasAttributedOutcomes: () => null }));
const appPanel = vi.hoisted(() => vi.fn());
vi.mock('@/components/apps/CanvasAppPanel', () => ({ CanvasAppPanel: ({ sessionId }: { sessionId: string | null }) => { appPanel(sessionId); return null; } }));
vi.mock('../chrome/StudioPopover', () => ({ StudioPopover: ({ children }: { children: (close: () => void) => ReactNode }) => <>{children(() => undefined)}</> }));
vi.mock('@/components/navigation/useRecentBoards', () => ({ useRecentBoards: () => ({ entries: [], loading: false, failed: false }) }));
vi.mock('@/components/navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: () => undefined }) }));

import { creationSessionsApi } from '@/lib/builderforceApi';
import type { AwaitingServer } from '@/lib/canvas/awaitingServer';
import { CanvasBoardBridgeProvider, type CanvasBoardBridge } from '../canvasBoardBridge';
import { CanvasInviteLinkPanel } from '../CanvasInviteLinkPanel';
import { ProjectSwitcher } from '../chrome/ProjectSwitcher';
import { ActivityInspector } from '../inspector/ActivityInspector';
import { CanvasHistoryPanel } from '../stage/CanvasHistoryPanel';
import { CanvasOutcomeMetricsPanel } from '../stage/CanvasOutcomeMetricsPanel';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasBranching } from './useCanvasBranching';
import { useCanvasDiagnostics } from './useCanvasDiagnostics';
import { useCanvasHistory } from './useCanvasHistory';
import { useCanvasProjectActions } from './useCanvasProjectActions';
import { useCanvasResumeShares } from './useCanvasResumeShares';
import { useCanvasSessionModes } from './useCanvasSessionModes';
import { useCanvasTemplates } from './useCanvasTemplates';

const WHY = 'not saved yet';
const SAVING = /^This session is being saved to your workspace\./;
const t = (key: string) => key;
const setNotice = vi.fn();
const project = { id: 'p', position: { x: 0, y: 0 }, data: { kind: 'project', title: 'P', resourceId: 'project:7' } };

function Page({ awaitingServer = null, sessionState, actions, runtime, children }: {
  awaitingServer?: AwaitingServer | null; sessionState?: object; actions?: object; runtime?: object; children?: ReactNode;
}) {
  return (
    <CanvasTestValues
      board={{ setNotice, nodes: [project], selectedNode: project } as never}
      boardState={{ title: 'Board', t, shareOpen: true, branchParentId: null, mergeReview: null, autoApplyRef: { current: false }, viewportRef: { current: undefined }, revisionRef: { current: 1 } , setFramePresets: () => undefined, setServerTemplates: () => undefined } as never}
      session={{ sessionId: 's1', persistence: 'server' }}
      sessionState={{ timeline: [], checkpointName: 'Before', proposedChanges: [], setHistoryOpen: () => undefined, setHistory: () => undefined, setDatasetRowLimit: () => undefined, setOutcomeMetricsOpen: () => undefined, setOutcomeMetricsError: () => undefined, setOutcomeMetricsLoading: () => undefined, setOutcomeMetrics: () => undefined, ...sessionState } as never}
      runtime={{ awaitingServer, allMembers: [], pendingInvitations: [], scopedNodes: [], effectiveSelectedIds: [], ...runtime } as never}
      actions={{ files: {}, diagnostics: {}, ...actions } as never}
    >
      <CanvasBoardBridgeProvider value={{ sessionId: 's1', persistence: 'server', awaitingServer } as CanvasBoardBridge}>{children}</CanvasBoardBridgeProvider>
    </CanvasTestValues>
  );
}

const never = () => new Promise<never>(() => undefined);
let asked: Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  setNotice.mockClear();
  downloadJson.mockClear();
  appPanel.mockClear();
  const api = creationSessionsApi;
  asked = {
    history: vi.spyOn(api.history, 'list').mockImplementation(never) as never,
    revision: vi.spyOn(api.history, 'get').mockImplementation(never) as never,
    checkpoint: vi.spyOn(api.history, 'checkpoint').mockImplementation(never) as never,
    export: vi.spyOn(api, 'export').mockImplementation(never) as never,
    branch: vi.spyOn(api, 'branch').mockImplementation(never) as never,
    template: vi.spyOn(api.templates, 'apply').mockImplementation(never) as never,
    project: vi.spyOn(api, 'expandProject').mockImplementation(never) as never,
    metrics: vi.spyOn(api, 'outcomeMetrics').mockImplementation(never) as never,
    share: vi.spyOn(api.resumeShares, 'create').mockImplementation(never) as never,
    shares: vi.spyOn(api.resumeShares, 'list').mockImplementation(never) as never,
  };
  vi.spyOn(api, 'quotas').mockImplementation(never);
});
afterEach(() => vi.restoreAllMocks());

const useEverything = (awaitingText: string | null) => ({
  history: useCanvasHistory(awaitingText),
  branching: useCanvasBranching(awaitingText),
  templates: useCanvasTemplates(awaitingText),
  projects: useCanvasProjectActions(awaitingText),
  shares: useCanvasResumeShares({ startCanvasTurnRef: { current: () => undefined }, awaitingText }),
  diagnostics: useCanvasDiagnostics({ canvasActions: [] }),
});

/** Every press that asks the server about the session, by the request it makes. */
const PRESSES: Record<string, (does: ReturnType<typeof useEverything>) => unknown> = {
  history: (does) => does.history.openHistory(),
  revision: (does) => does.history.restoreRevision(3),
  checkpoint: (does) => does.history.createCheckpoint(),
  export: (does) => does.history.exportSession(),
  branch: (does) => does.branching.createBranch(),
  template: (does) => does.templates.applyServerTemplate({ id: 't1', name: 'T' } as never),
  project: (does) => does.projects.expandProject(),
  metrics: (does) => does.diagnostics.openOutcomeMetrics(),
  share: (does) => does.shares.createResumeShare('r1', 'view').catch((error: Error) => setNotice(error.message)),
  shares: (does) => does.shares.listResumeShares('r1'),
};

describe('a press that asks the server about the session', () => {
  const page = (awaitingServer: AwaitingServer | null) => renderHook(() => useEverything(awaitingServer && WHY), {
    wrapper: ({ children }: { children: ReactNode }) => <Page awaitingServer={awaitingServer}>{children}</Page>,
  }).result.current;

  it.each(Object.keys(PRESSES))('regression: %s asks nothing while the server does not hold the session, and asks once it does', async (name) => {
    const early = page('saving');
    await act(async () => { await PRESSES[name]!(early); });
    for (const request of Object.values(asked)) expect(request).not.toHaveBeenCalled();
    const held = page(null);
    act(() => { void PRESSES[name]!(held); });
    expect(asked[name]).toHaveBeenCalledTimes(1);
    expect(asked[name]!.mock.calls[0]![0]).toBe('s1');
  });

  it.each(['revision', 'checkpoint', 'branch', 'template', 'project', 'share'])('regression: %s says why', async (name) => {
    const early = page('saving');
    await act(async () => { await PRESSES[name]!(early); });
    expect(setNotice.mock.calls).toEqual([[WHY]]);
  });

  it('regression: a session the server does not hold is exported as it is on this device', () => {
    const refused = page('refused');
    act(() => refused.history.exportSession());
    expect(downloadJson).toHaveBeenCalledTimes(1);
    expect(downloadJson.mock.calls[0]![0]).toMatchObject({ session: { id: 's1' }, nodes: [project] });
  });
});

describe('a panel open before the server holds the session', () => {
  it('regression: version history says why, and loads once it is held', () => {
    const openHistory = vi.fn();
    const panel = (awaitingServer: AwaitingServer | null) => (
      <Page awaitingServer={awaitingServer} sessionState={{ historyOpen: true, history: [], localCheckpoints: [] }} actions={{ files: { openHistory } }}><CanvasHistoryPanel /></Page>
    );
    const view = render(panel('saving'));
    expect(screen.getByRole('status')).toHaveTextContent(SAVING);
    expect(openHistory).not.toHaveBeenCalled();
    view.rerender(panel(null));
    expect(openHistory).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(SAVING)).toBeNull();
  });

  it('regression: outcome metrics say why with nothing to copy, and load once it is held', () => {
    const openOutcomeMetrics = vi.fn();
    const panel = (awaitingServer: AwaitingServer | null) => (
      <Page awaitingServer={awaitingServer} sessionState={{ outcomeMetricsOpen: true, outcomeMetrics: null, outcomeMetricsLoading: false, outcomeMetricsError: null }} actions={{ diagnostics: { openOutcomeMetrics } }}><CanvasOutcomeMetricsPanel /></Page>
    );
    const view = render(panel('saving'));
    expect(screen.getByRole('status')).toHaveTextContent(SAVING);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    view.rerender(panel(null));
    expect(openOutcomeMetrics).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button')).toHaveLength(2);
  });

  it('regression: an object\'s comments say why and take none, and load once it is held', async () => {
    const list = vi.spyOn(creationSessionsApi.comments, 'list').mockResolvedValue({ comments: [] } as never);
    vi.spyOn(creationSessionsApi, 'activity').mockResolvedValue({ activity: [] } as never);
    const panel = (awaitingServer: AwaitingServer | null) => (
      <Page awaitingServer={awaitingServer}><ActivityInspector sessionId="s1" objectId="o1" data={{ kind: 'note', title: 'N' } as never} persistence="server" role="owner" members={[]} /></Page>
    );
    const view = render(panel('saving'));
    expect(screen.getByText(SAVING)).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toBeDisabled();
    expect(list).not.toHaveBeenCalled();
    view.rerender(panel(null));
    await waitFor(() => expect(list).toHaveBeenCalledWith('s1', 'o1'));
    expect(screen.getByRole('textbox')).toBeEnabled();
    await waitFor(() => expect(screen.queryByText(SAVING)).toBeNull());
  });

  it('regression: the invitations and invite links of a session are asked for once it is held', async () => {
    const invitations = vi.spyOn(creationSessionsApi.invitations, 'list').mockResolvedValue({ invitations: [] } as never);
    const links = vi.spyOn(creationSessionsApi.inviteLinks, 'list').mockResolvedValue({ links: [] } as never);
    const Sheet = ({ held }: { held: boolean }) => { useCanvasSessionModes(held); return <CanvasInviteLinkPanel sessionId="s1" role="owner" serverHolds={held} />; };
    const view = render(<Page><Sheet held={false} /></Page>);
    expect(invitations).not.toHaveBeenCalled();
    expect(links).not.toHaveBeenCalled();
    view.rerender(<Page><Sheet held /></Page>);
    await waitFor(() => expect(links).toHaveBeenCalledWith('s1'));
    expect(invitations).toHaveBeenCalledWith('s1');
  });

  it('regression: the app actions in the project menu get no session to ask about until it is held', () => {
    const menu = (awaitingServer: AwaitingServer | null) => <Page awaitingServer={awaitingServer}><ProjectSwitcher title="Board" currentId="s1" showProjectActions /></Page>;
    const view = render(menu('saving'));
    expect(appPanel.mock.calls.every(([id]) => id === null)).toBe(true);
    view.rerender(menu(null));
    expect(appPanel).toHaveBeenLastCalledWith('s1');
  });
});
