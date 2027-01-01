// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { installMatchMedia, type PhoneViewportHandle } from '@/test/phoneViewport';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

// The leaves are real elsewhere; what these tests guard is what each REGION reads from its providers and hands them.
vi.mock('../CanvasAppSurface', () => ({ CanvasAppSurface: () => <div data-testid="app-surface" /> }));
const topChrome = vi.hoisted(() => vi.fn());
vi.mock('../chrome/CanvasTopChrome', () => ({ CanvasTopChrome: (props: Record<string, unknown>) => { topChrome(props); return <header data-testid="top-chrome" />; } }));
vi.mock('../chrome/CanvasDesktopCommandBar', () => ({ CanvasDesktopCommandBar: () => null, boardUsesTwilio: () => false }));
vi.mock('../chrome/StudioHeaderActions', () => ({ StudioHeaderActions: () => null, StudioPrimaryActions: () => null }));
vi.mock('../chrome/AppHealthPill', () => ({ AppHealthPill: () => null }));
vi.mock('../chrome/PromptPlacementControl', () => ({ PromptPlacementControl: () => null }));
vi.mock('../chrome/CanvasInviteSheet', () => ({ CanvasInviteSheet: () => null }));
vi.mock('../chrome/CanvasBoardMenu', () => ({ CanvasBoardMenu: () => null }));
vi.mock('../chrome/CanvasTemplateMenu', () => ({ CanvasTemplateMenu: () => null }));
vi.mock('@/components/apps/CanvasAppPanel', () => ({ CanvasAppPanel: () => null }));
vi.mock('../chrome/CanvasPhoneActions', () => ({ CanvasPhoneActions: () => <div data-testid="phone-actions" /> }));
vi.mock('../stage/CanvasObjectPickerHost', () => ({ CanvasObjectPickerHost: () => <div data-testid="object-picker" /> }));
vi.mock('../stage/CanvasAccountGateDialog', () => ({ CanvasAccountGateDialog: ({ gate }: { gate: unknown }) => <div data-testid="account-gate" data-open={String(gate !== null)} /> }));
vi.mock('../CanvasNodePanel', () => ({
  CanvasNodePanel: ({ editable, expanded, children }: { editable: boolean; expanded: boolean; children: ReactNode }) => <aside data-testid="node-panel" data-editable={String(editable)} data-expanded={String(expanded)}>{children}</aside>,
}));
vi.mock('../inspector/CanvasInspector', () => ({ Inspector: () => <div data-testid="inspector" /> }));

const { CanvasSurfaceActionsProvider } = await import('../canvasSurfaceActions');
const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { CanvasObjectPanelRegion } = await import('./CanvasObjectPanelRegion');
const { CanvasHeaderRegion } = await import('./CanvasHeaderRegion');
const { CanvasInspectorRegion } = await import('./CanvasInspectorRegion');
const { CanvasComposerRegion } = await import('./CanvasComposerRegion');
const { CanvasDialogsRegion } = await import('./CanvasDialogsRegion');

let viewport: PhoneViewportHandle;
beforeEach(() => { window.localStorage.clear(); viewport = installMatchMedia(1400); topChrome.mockClear(); });
afterEach(() => { viewport.restore(); cleanup(); });

const handlers = { share: { run: vi.fn() }, prove: { run: vi.fn(), available: true } };

describe('regions render from their providers, with no props', () => {
  it('regression: the object panel region opens the app over the world, kept alive and laid over the shared panel\'s page frame', async () => {
    // The World's shared ObjectPanel draws the panel (its full-screen and open-in-new-tab controls are covered by
    // stage/canvasObjectPanel.test.tsx); the region keeps the app alive and lays it over the frame the panel hands back.
    const frame = document.createElement('div');
    document.body.append(frame);
    try {
      render(
        <CanvasSurfaceActionsProvider>
          <CanvasTestValues
            boardState={{ surface: 'app', setSurface: vi.fn(), title: 'Marketing site' } as never}
            runtime={{ sessionApp: { app: null }, entryApp: { pending: false }, cardsEditable: true } as never}
            actions={{ intake: { appendAtCenter: vi.fn() } } as never}
          ><CanvasObjectPanelRegion slot={frame} /></CanvasTestValues>
        </CanvasSurfaceActionsProvider>,
      );
      const app = await screen.findByTestId('app-surface');
      const host = screen.getByTestId('object-panel-park').firstElementChild as HTMLElement;
      expect(host).toContainElement(app);
      expect(host.style.position).toBe('fixed');
      expect(host.style.display).toBe('flex');
      expect(frame).not.toContainElement(app);
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.getByTestId('app-surface')).toBe(app);
    } finally { frame.remove(); }
  });

  it('regression: the object panel region stays closed on every other surface', () => {
    render(
      <CanvasSurfaceActionsProvider>
        <CanvasTestValues
          boardState={{ surface: 'room', setSurface: vi.fn(), title: 'Marketing site' } as never}
          runtime={{ sessionApp: { app: null }, entryApp: { pending: false }, cardsEditable: true } as never}
          actions={{ intake: { appendAtCenter: vi.fn() } } as never}
        ><CanvasObjectPanelRegion /></CanvasTestValues>
      </CanvasSurfaceActionsProvider>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByTestId('app-surface')).toBeNull();
  });

  const headerValues = (lensChrome: { topChrome: boolean; commandBar: boolean }, host = {}) => ({
    host,
    boardState: { title: 'Plan', surface: 'room', surfaceDef: { worldReading: 'room' }, setSurface: vi.fn(), barCollapsed: false, phoneViewport: false, presentMode: false } as never,
    runtime: { lensDef: { chrome: lensChrome }, showApp: vi.fn(), lockBlocked: false, sessionApp: { app: null }, sharedRoom: {}, inRoom: false, currentUserId: null, allMembers: [], pendingInvitations: [], sectionTour: { openOffer: vi.fn() } } as never,
    actions: { handlers, interaction: {}, intake: {}, files: {}, view: {}, brain: { rosterMembers: [], seatedAgents: [] } } as never,
    chat: { promptControlProps: null } as never,
  });

  it('regression: the header draws the top chrome from the providers and carries no Publish/Stop or status chip', () => {
    render(<CanvasTestValues {...headerValues({ topChrome: true, commandBar: true })}><CanvasHeaderRegion /></CanvasTestValues>);
    expect(screen.getByTestId('top-chrome')).toBeInTheDocument();
    const props = topChrome.mock.calls[0]![0] as Record<string, unknown>;
    expect(props.title).toBe('Plan');
    expect(props.share).toBe(handlers.share);
    // Prove it is the Ideas panel's (it rides the World panel's bar), not the header's: there is no surface switcher here.
    expect(props).not.toHaveProperty('prove');
    expect(props).not.toHaveProperty('surface');
    // The run/publish controls are the phase bar's and the composer's, the status chips the object panel's — never the header's.
    for (const key of ['onPublish', 'publish', 'onStop', 'stop', 'status', 'runControl']) expect(props).not.toHaveProperty(key);
    expect(screen.queryByText(/publish|stop|live ·/i)).toBeNull();
  });

  it('regression: a lens that draws no top chrome draws no header at all, and a hosted board carries no session id', () => {
    const { container } = render(<CanvasTestValues {...headerValues({ topChrome: false, commandBar: false })}><CanvasHeaderRegion /></CanvasTestValues>);
    expect(container).toBeEmptyDOMElement();
    cleanup();
    render(<CanvasTestValues {...headerValues({ topChrome: true, commandBar: false }, { hostSurfaces: {} })}><CanvasHeaderRegion /></CanvasTestValues>);
    expect((topChrome.mock.calls.at(-1)![0] as Record<string, unknown>).sessionId).toBeNull();
  });

  const inspectorValues = (panel: unknown, presentMode = false) => ({
    board: { nodes: [{ id: 'n1', data: { kind: 'note', title: 'A' } }] } as never,
    boardState: { nodePanel: panel, setNodePanel: vi.fn(), anchorFrom: () => ({ x: 1, y: 2 }), presentMode, setInspectorFocus: vi.fn(), setSurface: vi.fn() } as never,
    runtime: { lockBlocked: false, updateNodeData: vi.fn() } as never,
    sites: { inspectorValue: {} as never },
  });

  it('regression: the inspector region draws nothing without an open panel, nothing while presenting, and the wide inspector only when expanded', () => {
    const closed = render(<CanvasTestValues {...inspectorValues(null)}><CanvasInspectorRegion /></CanvasTestValues>);
    expect(closed.container).toBeEmptyDOMElement();
    cleanup();
    const presenting = render(<CanvasTestValues {...inspectorValues({ nodeId: 'n1', expanded: true, box: null }, true)}><CanvasInspectorRegion /></CanvasTestValues>);
    expect(presenting.container).toBeEmptyDOMElement();
    cleanup();
    render(<CanvasTestValues {...inspectorValues({ nodeId: 'n1', expanded: false, box: null })}><CanvasInspectorRegion /></CanvasTestValues>);
    expect(screen.getByTestId('node-panel')).toHaveAttribute('data-editable', 'true');
    expect(screen.queryByTestId('inspector')).toBeNull();
    cleanup();
    render(<CanvasTestValues {...inspectorValues({ nodeId: 'n1', expanded: true, box: null })}><CanvasInspectorRegion /></CanvasTestValues>);
    expect(screen.getByTestId('inspector')).toBeInTheDocument();
  });

  it('regression: the composer region floats the ONE composer, and draws none when the prompt is docked in the Brain panel', () => {
    const values = (promptInBrainPanel: boolean) => ({
      boardState: { surface: 'room', actionsOpen: false, closeActionsSheet: vi.fn(), setObjectPicker: vi.fn(), setNodePanel: vi.fn() } as never,
      actions: { handlers } as never,
      chat: { promptInBrainPanel, composer: <div data-testid="composer" /> } as never,
    });
    render(<CanvasTestValues {...values(false)}><CanvasComposerRegion /></CanvasTestValues>);
    expect(screen.getAllByTestId('composer')).toHaveLength(1);
    expect(screen.getByTestId('phone-actions')).toBeInTheDocument();
    cleanup();
    render(<CanvasTestValues {...values(true)}><CanvasComposerRegion /></CanvasTestValues>);
    expect(screen.queryByTestId('composer')).toBeNull();
  });

  it('regression: the dialogs region reads the account gate from the session controls and draws the agent panel from the chat', () => {
    render(
      <CanvasTestValues
        controls={{ accountGate: { feature: 'call' } as never, setAccountGate: vi.fn() }}
        boardState={{ objectPicker: null, setObjectPicker: vi.fn() } as never}
        actions={{ intake: { pickObject: vi.fn() } } as never}
        chat={{ agentDeclaration: { panel: <div data-testid="agent-panel" /> } } as never}
      ><CanvasDialogsRegion /></CanvasTestValues>,
    );
    expect(screen.getByTestId('object-picker')).toBeInTheDocument();
    expect(screen.getByTestId('agent-panel')).toBeInTheDocument();
    expect(screen.getByTestId('account-gate')).toHaveAttribute('data-open', 'true');
  });
});
