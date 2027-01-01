import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CreationCanvas } from '@/components/creation-canvas/CreationCanvas';
import { sanitizeCanvasSurface } from '@/lib/canvasSurfaces';
import { getToken, onInit, onTokenChange, post, refreshToken, type InitData } from './bridge/vscodeBridge';
import { useBoardAuth } from './canvas/useBoardAuth';
import { BoardAuthNotice } from './canvas/BoardAuthNotice';
import { invalidateGatewayModelOptions } from '@seanhogg/builderforce-brain-embedded';
import { CanvasBoundary } from './screens/CanvasBoundary';
import { HostScopeProviders } from './canvas/HostScopeProviders';
import { CanvasScreenProviders } from './canvas/CanvasScreenProviders';
import { panelInit } from './canvas/panelInit';
import { makeT } from './chat/chatLabels';
import { gatewayOnlyView, rootGate, type RootGate } from './auth/signedOutGate';
import { ConnectionStrip } from './auth/ConnectionStrip';
import { ParkedWorkspaceNotice } from './auth/ParkedWorkspaceNotice';
import { VsCodeChatSurface } from './chat/VsCodeChatSurface';
import { ModelStudioScreen } from './screens/ModelStudioScreen';
import { codeAnalysisSource } from '@/lib/knowledge/codeAnalysisSource';
import type { CodeAnalysisComparison, ViewSpec } from '@builderforce/agent-tools';
import { worldPlacePorts } from './canvas/worldPlacePorts';
import { AgentWorldHost } from './visualization/AgentWorldHost';
import { usePendingDiff } from './visualization/usePendingDiff';
import { applyLiveOverlay } from '@builderforce/knowledge-browser';
import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import { useKnowledgeGraphLabels } from '@/lib/knowledge/labels';
import { StageVeil } from '@builderforce/knowledge-graph-view';
import { KnowledgeView } from './knowledgeGraph/KnowledgeView';
import { useKnowledgeHost, useViewRequest } from './knowledgeGraph/knowledgeHost';

/** Root: wait for the host's init frame, then mount the screen it asked for. */
export function WorkspaceApp() {
  const [init, setInit] = useState<InitData | null>(null);
  const [, force] = useState(0);

  useEffect(() => {
    const offInit = onInit((next) => setInit(panelInit(next)));
    // A re-mint can be a different tenant (sign-out/in, workspace switch), and model
    // entitlements are per tenant — drop the cached surface so the `/` menu never
    // offers the previous tenant's models.
    const offToken = onTokenChange(() => { invalidateGatewayModelOptions(); force((n) => n + 1); });
    return () => { offInit(); offToken(); };
  }, []);

  // Host said we are signed in but the tenant JWT has not landed yet (post-login
  // init race, or a refresh mid-flight). Ask for a mint instead of showing the
  // sign-in wall — that wall contradicted the host's "BuilderForce: signed in."
  // toast and left the screen looking logged out until a manual reload. A mint that
  // comes back empty is a gateway we cannot reach (a REFUSED key signs the host out,
  // which arrives as a new init) — say so and offer Retry, never spin forever.
  const [tokenFailed, setTokenFailed] = useState(false);
  const mintToken = useCallback(async () => {
    setTokenFailed(false);
    await refreshToken();
    if (!getToken()) setTokenFailed(true);
  }, []);
  // A pinned on-device model skips this gate's mint; a board that needs the gateway
  // mints for itself (`useBoardAuth`).
  useEffect(() => {
    if (!init?.signedIn || init.localRoute) return;
    if (init.token || getToken()) {
      setTokenFailed(false);
      return;
    }
    void mintToken();
  }, [init, mintToken]);

  // No label bundle before the first init frame: the host stamps this one line on the
  // root element (`renderBundleShell`'s `bootLabel`) so even the boot screen is localized.
  if (!init) return <div className="bf-center">{document.getElementById('root')?.dataset.bootLabel || 'Connecting…'}</div>;

  const t = makeT(init.labels);
  const hasToken = !!(init.token || getToken());
  // The sidebar's host-backed conversation can mount while account features connect.
  const gate = rootGate({ signedIn: init.signedIn, hasToken, localRoute: !!(init.localRoute || init.localPick), tokenFailed, workspaceParked: !!init.workspacePark });
  const connectionFailure = gate === 'workspace-parked' && init.workspacePark ? (
    <ParkedWorkspaceNotice park={init.workspacePark} labels={init.labels} onRetry={() => void mintToken()} buttonClassName="bf-btn bf-btn--primary" />
  ) : gate === 'connect-failed' ? (
    <>
      <p>{t('app.connectFailed', "Couldn't reach BuilderForce. Check your connection and try again.")}</p>
      <button className="bf-btn bf-btn--primary" onClick={() => void mintToken()}>
        {t('app.retry', 'Retry')}
      </button>
    </>
  ) : null;
  // Only the destinations that fetch from the gateway are walled while it is unreachable.
  // The visualization, audit result and workspace run locally (offline-first), so they
  // render at once with a non-blocking strip on failure.
  if (!init.boardBeside && gate !== 'ready' && gatewayOnlyView(init.view)) {
    if (gate === 'connecting') return <div className="bf-center">{t('app.connecting', 'Connecting…')}</div>;
    return <div className="bf-center">{connectionFailure}</div>;
  }

  // The destinations that are not a board. Same bundle, same transport, no Brain
  // providers — they fetch their own data, exactly as they did before the merge.
  if (init.view === 'visualization') return <VisualizationScreen init={init} connectionFailure={connectionFailure} />;
  if (init.view === 'modelStudio') return <StudioView init={init} gate={gate} connectionFailure={connectionFailure} />;

  return <WorkspaceScreen init={init} connectionFailure={connectionFailure} />;
}

/**
 * Model Studio: a connected project's, else the one that works on this computer. Once the local one is shown for an `init` it
 * stays, so a retry or a late token never throws away a training run; opening the Studio again sends a new `init`.
 */
function StudioView({ init, gate, connectionFailure }: { init: InitData; gate: RootGate; connectionFailure: ReactNode }) {
  const localFor = useRef<InitData | null>(null);
  const hasProject = init.signedIn && init.project?.id != null;
  if (!hasProject || (gate !== 'ready' && gate !== 'connecting')) localFor.current = init;
  const local = localFor.current === init;
  if (!local && gate === 'connecting') return <div className="bf-center">{makeT(init.labels)('app.connecting', 'Connecting…')}</div>;
  return <ConnectionStrip failure={connectionFailure}><ModelStudioScreen init={init} local={local} /></ConnectionStrip>;
}

/** The canvas, with the editor's chat as one of its surfaces. */
function WorkspaceScreen({ init, connectionFailure }: { init: InitData; connectionFailure: ReactNode }) {
  return (
    <CanvasScreenProviders init={init}>
      {/* The sidebar chat view holds the conversation only — its board opens in the
          visualization panel beside it, so nothing is drawn above the chat. */}
      <ConnectionStrip failure={connectionFailure}>
        {init.boardBeside ? <VsCodeChatSurface init={init} /> : <BoardWithChat init={init} />}
      </ConnectionStrip>
    </CanvasScreenProviders>
  );
}

/** The editor tab: the board, with the conversation as one of its surfaces. */
function BoardWithChat({ init }: { init: InitData }) {
  const session = init.session;
  const board = useBoardAuth(session, init.signedIn, init.tenantId);

  /**
   * THE CHAT IS THE FLOOR — everything below decides whether a BOARD can also be
   * drawn, and none of it may take the conversation down.
   *
   * The board needs a resolved creation session and a tenant token; the conversation
   * needs neither (it runs against the extension host, and on a local route against a
   * model on this machine). These used to be early returns that replaced the whole
   * screen with a one-line message, which meant a gateway blip or an unresolved
   * session left someone staring at "No Creation Session is open." with a working
   * agent sitting behind it, unreachable.
   */
  const chat = <VsCodeChatSurface init={init} />;

  return board.state === 'ready' ? (
    <CanvasBoundary
      fallback={chat}
      notice={init.labels['canvas.degraded'] ?? 'The session could not be drawn. The conversation is still here.'}
      retryLabel={init.labels['canvas.retry'] ?? 'Try again'}
      resetKey={session!.id}
    >
      {/* Inside the boundary and the token gate: the scope providers read the
          workspace token on mount, and a failure in one still leaves the chat. */}
      <HostScopeProviders projectId={init.project?.id ?? null}>
        <CreationCanvas
          sessionId={session!.id}
          // A board with no account behind it cannot be written to the
          // gateway — every read would 401 — so it persists in this panel,
          // exactly as the signed-out chat transcript already did.
          persistence={session!.durable === false ? 'local' : 'server'}
          initialSurface={sanitizeCanvasSurface(init.surface)}
          initialFocusId={session!.focusId}
          focusRequest={session!.focusRequest}
          // WRAPPED, because where the conversation sits is the canvas's
          // business and not the chat's: the same component also renders
          // standalone when no board could be drawn, and it must not carry a
          // box positioned against a board that is not there.
          hostSurfaces={{ chat: <div className="bf-canvas-chat-surface">{chat}</div> }}
        />
      </HostScopeProviders>
    </CanvasBoundary>
  ) : board.state === 'none' ? chat : (
    <div className="bf-degraded-shell">
      <BoardAuthNotice auth={board} labels={init.labels} park={init.workspacePark} />
      {chat}
    </div>
  );
}

function VisualizationScreen({ init, connectionFailure }: { init: InitData; connectionFailure: ReactNode }) {
  const diff = usePendingDiff();
  return (
    <CanvasScreenProviders init={init}>
      <ConnectionStrip failure={connectionFailure}>
        <WorldBody init={init} diff={diff} />
      </ConnectionStrip>
    </CanvasScreenProviders>
  );
}

/**
 * Inside the providers: the Knowledge view (PRD 38) reads the web's `knowledgeGraph.*`
 * catalog through the ONE labels adapter, so it is built under `CanvasScreenProviders`.
 */
function WorldBody({ init, diff }: { init: InitData; diff: string }) {
  const knowledge = useKnowledgeHost(applyLiveOverlay);
  const view = useViewRequest();
  const copy = useAgentWorldCopy();
  const stageLabels = useKnowledgeGraphLabels();
  return <AgentWorldHost stageLabels={stageLabels} ports={worldPlacePorts} init={init} copy={copy} diffText={diff} spec={view.spec}
    knowledgeRequests={knowledge.focusRequests} reviewing={knowledge.reviewing}
    stage={audit => <WorldStage init={init} knowledge={knowledge} view={view} audit={audit} />} />;
}

function WorldStage({ init, knowledge, view, audit }: { init: InitData; knowledge: ReturnType<typeof useKnowledgeHost>;
  view: ReturnType<typeof useViewRequest>; audit: CodeAnalysisComparison | null }) {
  const labels = useKnowledgeGraphLabels();
  const copy = useAgentWorldCopy();
  const source = useMemo(() => audit && codeAnalysisSource(audit), [audit]);
  const spec = useMemo<ViewSpec | undefined>(() => audit ? {
    title: audit.current.source.scope ?? '.', view: 'transit', pieces: [],
    lens: audit.current.issues.some(issue => issue.kind === 'duplicate') ? 'duplication' : 'security',
  } : undefined, [audit]);
  return <CanvasBoundary fallback={<StageVeil site={{ status: 'view-crashed' }} copy={copy} />} notice={init.labels['viz.knowledgeFailed']} retryLabel={init.labels['canvas.retry']} report={false}>
    <KnowledgeView key={source ? 'audit' : 'workspace'} source={source ?? knowledge.source} lenses={audit ? ['structure', 'security', 'duplication', 'unused', 'compare'] : undefined} labels={labels} focus={audit ? null : knowledge.focus?.focus}
      focusKey={knowledge.focusRequests} onCompose={knowledge.compose} editorView={audit ? null : knowledge.editor}
      onOpenSource={audit ? ({ path, startLine, endLine, revision }) => post('audit.source', { location: { path, startLine, endLine }, commit: revision }) : knowledge.openSource}
      viewSpec={spec ?? view.spec} viewSpecRootId={audit ? undefined : view.rootId} onViewApplied={audit ? undefined : view.onApplied} />
  </CanvasBoundary>;
}
