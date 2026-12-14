/**
 * VisualizationPanel — the RIGHT-HAND column of the editor (Epic #5330).
 *
 * `builderforce.openVisualization` opens this beside the chat in `ViewColumn.Beside`
 * (`src/extension.ts:306`), so the conversation and the code-change tree it produces
 * are read at once instead of traded against each other in one tab.
 *
 * ── AC3: THE CANVAS IS NOT REIMPLEMENTED HERE ───────────────────────────────────
 * The default view is the SAME `CreationCanvas` the chat panel draws, with the SAME
 * props it draws it with. It is passed in as `children` rather than imported so this
 * file cannot drift from `WorkspaceApp.tsx`: there is one mount site, and it is the
 * one that owns the session, the token gate and `HostScopeProviders`. `AC3` is the
 * canvas being UNCHANGED, and the only way to guarantee that across two mount sites
 * is to have one.
 *
 * ── AC4: WHAT "A RUN BEGAN MUTATING" MEANS ──────────────────────────────────────
 * Not a guess: the host's Agent World hub maps every run frame onto Protocol v1 and this panel
 * reads the folded world (`useAgentWorld`) —
 *   • an agent of the chat that is not idle     → a run is live;
 *   • a `file.changed` by that chat's agent      → it is writing.
 * The FIRST file written is the swap. See `visualizationViewState.ts` for why the
 * decision lives in a pure reducer and not in this component.
 *
 * ── AC5: A RUN OPENS CHANGES, IT DOES NOT STEAL THE STAGE ───────────────────────
 * The Knowledge/Canvas/Changes switch is gone. A run that starts writing focuses the
 * Changes tab. The stage stays mounted, so later writes keep counting into the tree
 * without unmounting the canvas session.
 *
 * ── THE KNOWLEDGE VIEW (PRD 38) ─────────────────────────────────────────────────
 * A third view, beside the canvas and the changes: the workspace's knowledge graph,
 * handed in mounted (`knowledge`) exactly as the canvas is, and kept mounted (hidden) off-view so a running review survives a view change. It is the resting view while
 * no run has written anything; the first write still swaps to the changes (AC4), and
 * Open in graph (`knowledgeRequests`) brings it back, pinned like the canvas.
 *
 * ── WHY THIS IS NOT ITS OWN BUNDLE ENTRY ───────────────────────────────────────
 * The panel is opened through the SAME `renderWebviewHtml` shell as the board,
 * Project 360 and the Evermind sidebar view, so it loads the ONE bundle at
 * `media/webview/index.js`. A second vite entry here would trip
 * `entryKeepsShellNames` in `webview/vite.config.ts` (rollup renames a colliding
 * `index.js` to `index2.js` silently and the shell then boots the wrong file), so
 * this is a COMPONENT in that bundle, routed by the host — the shape
 * `EvermindScreen` and `Project360Screen` take.
 */
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';

import './visualization.css';

import { getPendingChanges, onPendingChanges } from '../bridge/bridgeState';
import { makeT } from '../chat/chatLabels';
import { scopeChangesToChat } from '../changes/chatChangeScope';
import type { LabelBundle } from '../bridge/vscodeBridge';
import type { PendingChange, PendingChangeSet } from '../../../src/git/gitChangeModel';
import { parseUnifiedDiff, type FileDiff } from './diffModel';
import { buildChangeGraph, type ChangeGraph } from './changeGraph';
import { inPanelScope, liveFiles, runningKeys, useAgentWorld, writtenCalls } from './useAgentWorld';
import { request } from '../bridge/bridgeTransport';
import type { AskDecision } from '@builderforce/agent-world';
import { AgentWorldSurface, type AgentWorldTab, type AgentWorldCopy } from '@builderforce/knowledge-graph-view';
import { ChangeTree } from './ChangeTree';
import {
  hasChanges,
  isRunActive,
  visualizationViewReducer,
  INITIAL_VIEW_STATE,
} from './visualizationViewState';

export interface VisualizationPanelProps {
  /** Localized strings supplied by the extension host with its `init` frame. */
  labels?: LabelBundle;
  copy?: AgentWorldCopy;
  /**
   * The working tree, as the host detected it (`pendingChanges`). Optional so the
   * panel still mounts — on the canvas — if no tree has arrived yet.
   */
  pendingChanges?: PendingChangeSet | null;
  /**
   * The working tree's unified diff — the before/after rows. A PROP so this panel stays
   * host-free: the editor supplies it from `usePendingDiff` (the host's `changes.diff`,
   * `detectPendingDiff` in `src/gitChanges.ts`); another host supplies its own.
   */
  diffText?: string;
  /** Which chat's changes to show. Omitted ⇒ the union of every chat's. */
  chatId?: number | null;
  /**
   * The paths that chat wrote, as the host recorded them. Scoped with the SHARED
   * matcher (`scopeChangesToChat`) so this panel and the chat's own change list
   * agree on what "this chat's files" means — `chatChangeScope.ts` exists precisely
   * because that answer is subtle (relative vs absolute, single-segment names).
   * Omitted ⇒ every change in the working tree.
   */
  chatFiles?: readonly string[] | null;
  /** The canvas, mounted and mounted UNCHANGED. See AC3 above. */
  children?: ReactNode;
  /**
   * The Knowledge view (PRD 38), handed in as a render function that receives the view
   * switch to draw in its own header — this file never imports the graph view. Absent ⇒
   * the switch offers Canvas and Changes only.
   */
  knowledge?: (viewSwitch: ReactNode) => ReactNode;
  /** Moves whenever the host asks for the Knowledge view (Open in graph): it is shown and pinned. */
  knowledgeRequests?: number;
  /** A knowledge review is in flight: auto-swap holds the view so the review is not unseen. */
  reviewing?: boolean;
}

/**
 * Read the panel's working tree off the shared bridge, when the host pushed one.
 * `onPendingChanges` signals `undefined` to mean "nothing pending"; the panel holds
 * the last known set in that case rather than blanking mid-run.
 */
function useHostPendingChanges(hostValue: PendingChangeSet | null | undefined): PendingChangeSet | null {
  const [host, setHost] = useState<PendingChangeSet | null>(hostValue ?? null);
  useEffect(() => { if (hostValue !== undefined) setHost(hostValue); }, [hostValue]);
  useEffect(() => {
    const current = getPendingChanges();
    if (current) setHost(current);
    return onPendingChanges((next) => { if (next) setHost(next); });
  }, []);
  return host;
}

export function VisualizationColumn({
  copy, labels,
  pendingChanges,
  diffText = '',
  chatId = null,
  chatFiles = null,
  children,
  knowledge,
  knowledgeRequests = 0,
  reviewing = false,
}: VisualizationPanelProps) {
  const t = makeT(labels ?? {});
  const [state, dispatch] = useReducer(
    visualizationViewReducer,
    INITIAL_VIEW_STATE,
    // No Knowledge view to rest on ⇒ the canvas is the resting view, as before PRD 38.
    (initial) => (knowledge === undefined ? { ...initial, view: 'canvas' as const } : initial),
  );
  useEffect(() => { if (knowledgeRequests > 0) dispatch({ type: 'showKnowledge' }); }, [knowledgeRequests]);
  useEffect(() => { dispatch({ type: 'review.active', active: reviewing }); }, [reviewing]);
  // A run that starts writing opens Changes in the shell. The world stays on stage — there is no view switch.
  const [focusTab, setFocusTab] = useState<{ tab: AgentWorldTab; nonce: number } | undefined>();
  const viewWas = useRef(state.view);
  const focusNonce = useRef(0);
  useEffect(() => {
    if (state.view === 'changes' && viewWas.current !== 'changes') {
      focusNonce.current += 1;
      setFocusTab({ tab: 'changes', nonce: focusNonce.current });
    }
    viewWas.current = state.view;
  }, [state.view]);

  // ── The run frames (AC4) ─────────────────────────────────────────────────────
  // When the caller names a chat, only that chat's run drives the swap — every frame
  // carries its `chatId`, so a background chat finishing elsewhere must not yank this
  // panel off the canvas. Unnamed ⇒ any run counts.
  // The runs come from the Agent World (the host hub's events folded by agent-world's one reducer), not from `run.*` frames.
  const view = useAgentWorld();
  const world = view.world;
  const activity = useMemo(() => chatId === null ? world : {
    asks: world.asks.filter((ask) => inPanelScope(ask.agentId, chatId)),
    agents: world.agents.filter((agent) => inPanelScope(agent.id, chatId)),
  }, [world, chatId]);
  const onAnswer = async (decision: AskDecision) => {
    const pending = activity.asks.find(ask => ask.id === decision.askId);
    if (!pending) return;
    await request('run.confirm', { worldAsk: decision.askId, openedSeq: pending.openedSeq, ok: decision.approved, answer: decision.answer });
  };
  const toolCalls = useMemo(() => writtenCalls(world, chatId), [world, chatId]);
  const running = useMemo(() => runningKeys(world, chatId), [world, chatId]);
  const liveKeys = useRef<number[]>([]);
  useEffect(() => {
    for (const key of running) if (!liveKeys.current.includes(key)) dispatch({ type: 'run.sync', chatId: key, running: true });
    // A settled and a failed run are the same event to this panel: the chat is no longer writing. The CHANGES stay on screen.
    for (const key of liveKeys.current) if (!running.includes(key)) dispatch({ type: 'run.settled', chatId: key });
    liveKeys.current = running;
  }, [running]);
  // Each file a scoped run wrote is one mutation (the swap to the change tree); `seq` only grows, so each counts once.
  const seenFileSeq = useRef(0);
  useEffect(() => {
    const fresh = liveFiles(view, seenFileSeq.current, chatId);
    fresh.forEach(() => dispatch({ type: 'run.tool', mutating: true }));
    if (world.files.length > 0) seenFileSeq.current = Math.max(seenFileSeq.current, ...world.files.map((file) => file.seq));
  }, [view, chatId]);

  const changes = useHostPendingChanges(pendingChanges);

  // ── The tree (AC4) ───────────────────────────────────────────────────────────
  const flat: PendingChange[] = useMemo(() => changes?.repos.flatMap((repo) => repo.changes) ?? [], [changes]);

  /**
   * Scope to THIS chat before building the graph, not after: `buildChangeGraph` takes
   * the whole `PendingChangeSet`, and a post-filter on `ChangeGraph.nodes` would drop
   * edges whose endpoint went out of scope and leave a node pointing at a file that
   * is no longer listed. Narrowing the input keeps the graph internally consistent.
   *
   * No file list ⇒ everything in the working tree. Hiding unattributable work behind
   * an empty state would read as "nothing changed", which is the worse lie.
   */
  const scoped: PendingChangeSet = useMemo(() => {
    if (!changes) return { total: 0, repos: [] };
    const keep = chatFiles ? scopeChangesToChat(flat, chatFiles) : flat;
    if (keep.length === flat.length) return changes;
    const kept = new Set(keep);
    return { ...changes, total: keep.length, repos: changes.repos.map((repo) => ({
      ...repo,
      changes: repo.changes.filter((c) => kept.has(c)),
    })) };
  }, [changes, flat, chatFiles]);

  // Untracked files have no diff in `git diff` output, so they are passed in by path
  // and rendered from their own content — see `parseUnifiedDiff`'s second parameter.
  const untracked = useMemo(() => flat.filter((c) => c.status === 'untracked').map((c) => c.relativePath), [flat]);
  const diffs: FileDiff[] = useMemo(() => (diffText ? parseUnifiedDiff(diffText, untracked) : []), [diffText, untracked]);

  const visible: ChangeGraph = useMemo(
    () => buildChangeGraph(scoped, diffs, toolCalls),
    [scoped, diffs, toolCalls],
  );

  const runActive = isRunActive(state);
  // The graph stays mounted: unmounting it would abort a running review. The canvas stays mounted once,
  // on the stage, so its session survives a tab change. It is not also a Places body: one node cannot
  // have two parents, and the drawer unmounts its body when it closes.
  const knowledgeView = useMemo(() => knowledge?.(null), [knowledge]);
  const site = reviewing
    ? { status: 'loading' as const, phase: 'Review', step: 'Judge' }
    : runActive
      ? { status: 'loading' as const, step: 'Read and save' }
      : { status: 'ready' as const };
  const chats = useMemo(() => {
    const ids = new Set<number>();
    if (chatId != null) ids.add(chatId);
    for (const key of running) ids.add(key);
    return [...ids].map((id) => ({ id: String(id), title: String(id), watching: id === chatId }));
  }, [chatId, running]);
  return (
    <section className="bf-viz bf-viz--world" aria-label={t('viz.ariaLabel', 'BuilderForce Visualization')} data-view="world">
      <AgentWorldSurface
        site={site}
        focusTab={focusTab}
        {...(copy ? { copy } : {})}
        worldState={activity}
        onAnswer={onAnswer}
        chats={chats}
        stage={(
          <>
            {knowledge !== undefined ? knowledgeView : children}
            {knowledge !== undefined && children ? <div hidden>{children}</div> : null}
          </>
        )}
        tabPanels={{
          changes: <ChangeTree graph={visible} labels={labels ?? {}} hasEverWritten={hasChanges(state)} />,
        }}
      />
    </section>
  );
}

export default VisualizationColumn;
