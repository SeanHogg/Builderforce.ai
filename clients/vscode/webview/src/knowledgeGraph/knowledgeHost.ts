/**
 * The Knowledge view's wiring to THIS webview's bridge: the transport the source messages
 * the host through, and the focus the host hands it (`builderforce.openKnowledgeGraph` —
 * Open in graph chips, `/graph`), taken once on mount and then followed live.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { ComposeFn, EditorView, KnowledgeGraphSource, SourceLocation, ViewSpec, ViewSpecReport } from '@builderforce/knowledge-graph-view';
import { onHostMessage, post, request } from '../bridge/vscodeBridge';
import { KNOWLEDGE_VIEW, KNOWLEDGE_VIEW_APPLIED, type KnowledgeViewAppliedFrame, type KnowledgeViewFrame } from '../../../src/knowledge/knowledgeDossierProtocol';
import {
  KNOWLEDGE_CALL, KNOWLEDGE_EDITOR, KNOWLEDGE_EVENT, KNOWLEDGE_FOCUS, KNOWLEDGE_GRAPH_PART, KNOWLEDGE_SOURCES, type KnowledgeEditorFrame, type KnowledgeEventFrame, type KnowledgeFocusFrame, type KnowledgeGraphPartFrame, type KnowledgeSourcesFrame,
} from '../../../src/knowledge/knowledgeProtocol';
import { composeThrough, createHostKnowledgeGraphSource, reviewCount, type KnowledgeTransport } from './hostKnowledgeGraphSource';

/** `knowledge.call` round-trips and `knowledge.event` frames over the bridge. */
export const bridgeKnowledgeTransport: KnowledgeTransport = {
  call: (call) => request(KNOWLEDGE_CALL, call as unknown as Record<string, unknown>),
  onEvent: (cb) => onHostMessage<KnowledgeEventFrame>(KNOWLEDGE_EVENT, (frame) => { if (frame.event) cb(frame.event); }),
  onSources: (cb) => onHostMessage<KnowledgeSourcesFrame>(KNOWLEDGE_SOURCES, (frame) => { if (frame.rootId) cb(frame.rootId); }),
  onGraphPart: (cb) => onHostMessage<KnowledgeGraphPartFrame>(KNOWLEDGE_GRAPH_PART, (frame) => { if (frame.loadId && frame.part) cb(frame); }),
};

export interface KnowledgeHost {
  source: KnowledgeGraphSource;
  /** The focus asked for, and a counter that moves whenever it is asked again. */
  focus: KnowledgeFocusFrame | null;
  focusRequests: number;
  /** Fix with agent → the ONE composer (a chat seeded with the request). */
  compose: ComposeFn;
  /** A review is in flight (planning, confirm or running): the panel holds its view still. */
  reviewing: boolean;
  /** "Open at line": the extension opens the file of the loaded root with the lines selected. */
  openSource(location: SourceLocation): void;
  /** What the editor shows of a file of the loaded root (the code band follows it); null until the editor says. */
  editor: EditorView | null;
}

/** The editor's latest `knowledge.editor` frame, as the view's `EditorView` (the host posts frames of the loaded root only). */
export function useEditorView(): EditorView | null {
  const [view, setView] = useState<EditorView | null>(null);
  useEffect(() => onHostMessage<KnowledgeEditorFrame>(KNOWLEDGE_EDITOR, (frame) => {
    setView({ path: frame.path, firstLine: frame.firstLine, lastLine: frame.lastLine, cursorLine: frame.cursorLine });
  }), []);
  return view;
}

export interface ViewRequest {
  /** The spec the host asked the view to show; undefined until one is asked for. */
  spec: ViewSpec | undefined;
  /** The root the ask is about, when it named one: the view applies the spec only to that root's graph. */
  rootId: string | undefined;
  /** The view applied `spec`: confirms the ask that sent THAT spec (not merely the latest ask), with what was drawn and what the spec named that is not on the map. */
  onApplied(report: ViewSpecReport, spec?: ViewSpec): void;
}

/** The `knowledge.viewApplied` frame for a report: `missing` carries both what the graph lacks and the fields the view cannot show. */
export function appliedFrame(requestId: string, title: string, report: ViewSpecReport): KnowledgeViewAppliedFrame {
  return {
    requestId, title, drawn: report.drawn, missing: [...report.notFound, ...report.unsupported.map((field) => `${field} (not shown)`)],
    ...(report.pending?.length ? { pending: report.pending } : {}), ...(report.error ? { error: report.error } : {}),
  };
}

/**
 * The view the host asks for (`visualizer_show`, `/graph`): taken once on mount (`takeView` — a panel still booting when the ask was
 * posted) and then followed live (`knowledge.view`). The host holds the ask until it is confirmed, so a frame that lands before this
 * view mounted is not lost, and `onApplied` answers the ask that is current when the view reports.
 */
export function useViewRequest(): ViewRequest {
  const [frame, setFrame] = useState<KnowledgeViewFrame | null>(null);
  const current = useRef<KnowledgeViewFrame | null>(null);
  // Each spec object maps to the frame that carried it, so a report answers the ask whose spec it applied even after a newer one arrived.
  const frames = useRef(new WeakMap<ViewSpec, KnowledgeViewFrame>());
  useEffect(() => {
    const take = (next: KnowledgeViewFrame | null): void => {
      if (!next || !next.spec || !next.requestId) return;
      // takeView and the live post can both deliver one ask: the second is the same ask, not a new one.
      if (current.current?.requestId === next.requestId) return;
      current.current = next;
      frames.current.set(next.spec, next);
      setFrame(next);
    };
    void bridgeKnowledgeTransport.call<KnowledgeViewFrame | null>({ op: 'takeView' }).then(take, (error: unknown) => console.error('[builderforce] takeView failed', error));
    return onHostMessage<KnowledgeViewFrame>(KNOWLEDGE_VIEW, take);
  }, []);
  const onApplied = useCallback((report: ViewSpecReport, spec?: ViewSpec) => {
    const asked = (spec && frames.current.get(spec)) ?? current.current;
    if (asked) post(KNOWLEDGE_VIEW_APPLIED, { ...appliedFrame(asked.requestId, asked.spec.title, report) });
  }, []);
  return { spec: frame?.spec, rootId: frame?.rootId, onApplied };
}

export function useKnowledgeHost(overlay: (graph: KnowledgeGraph, changed: readonly string[]) => KnowledgeGraph): KnowledgeHost {
  // A COUNT of live reviews: a superseded review's end must not clear the flag of the one that replaced it.
  const [liveReviews, setLiveReviews] = useState(0);
  const reviewing = liveReviews > 0;
  const onReviewActive = useCallback((active: boolean) => setLiveReviews((n) => reviewCount(n, active)), []);
  // The root the view last loaded: a SourceLocation names a path, the extension also needs its root.
  const loadedRoot = useRef<string | null>(null);
  const onLoad = useCallback((rootId: string) => { loadedRoot.current = rootId; }, []);
  const source = useMemo(() => createHostKnowledgeGraphSource(bridgeKnowledgeTransport, { overlay, onReviewActive, onLoad }), [overlay, onReviewActive, onLoad]);
  const editor = useEditorView();
  const openSource = useCallback((location: SourceLocation) => {
    const rootId = loadedRoot.current;
    if (!rootId) return;
    bridgeKnowledgeTransport.call({
      op: 'openSource', rootId, path: location.path, startLine: location.startLine, endLine: location.endLine,
    // error-logging: a click handler has no caller to rethrow to; the editor simply does not open, the view stays as it was.
    }).catch((error: unknown) => console.error('[builderforce] open at line failed', error));
  }, []);
  const [focus, setFocus] = useState<KnowledgeFocusFrame | null>(null);
  const [focusRequests, setFocusRequests] = useState(0);

  useEffect(() => {
    const take = (frame: KnowledgeFocusFrame | null): void => {
      if (!frame) return;
      setFocus({ focus: Array.isArray(frame.focus) ? frame.focus : [], ...(frame.rootId ? { rootId: frame.rootId } : {}) });
      setFocusRequests((n) => n + 1);
    };
    // The host holds the focus until it is TAKEN, so a frame that lands before this view
    // mounted is not lost and one that lands after is not applied twice.
    const takeFocus = (): void => {
      void bridgeKnowledgeTransport.call<KnowledgeFocusFrame | null>({ op: 'takeFocus' }).then(take, () => undefined);
    };
    takeFocus();
    return onHostMessage<KnowledgeFocusFrame>(KNOWLEDGE_FOCUS, takeFocus);
  }, []);

  // The Agent runs drawer's Fix action composes a prompt into the host's ONE composer (a fresh Brain chat).
  return {
    source,
    focus,
    focusRequests,
    reviewing,
    compose: composeThrough(bridgeKnowledgeTransport),
    openSource,
    editor,
  };
}
