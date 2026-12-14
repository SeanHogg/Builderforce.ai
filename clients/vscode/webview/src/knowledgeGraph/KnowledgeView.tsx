/**
 * The Visualization panel's KNOWLEDGE view (PRD 38 §4.7, VS Code row): the ONE
 * `KnowledgeGraphView`, mounted with the host's source and the web's catalog labels. It
 * holds no logic of its own — the view is the package's, the source is the host's
 * (`hostKnowledgeGraphSource.ts`). A new focus (Open in graph) remounts the view on it.
 */

import type { ReactNode } from 'react';
import {
  KnowledgeGraphView, setWorkerFactory, type ComposeFn, type LensId, type EditorView, type KnowledgeGraphLabels, type KnowledgeGraphSource, type SourceLocation, type ViewSpec, type ViewSpecReport,
} from '@builderforce/knowledge-graph-view';
// The compute worker as a BLOB worker (`?worker&inline`): a webview may refuse a worker loaded from its resource origin, and the
// view would then compute on the main thread, the freeze the worker exists to prevent. Registered before the first view renders.
import KnowledgeComputeWorker from '../../../../../packages/knowledge-graph-view/src/compute/graphCompute.worker.ts?worker&inline';

setWorkerFactory(() => new KnowledgeComputeWorker() as never);

export interface KnowledgeViewProps {
  source: KnowledgeGraphSource;
  lenses?: readonly LensId[];
  labels: Partial<KnowledgeGraphLabels>;
  /** Refs to open focused on (`src:<root>::<path>`). */
  focus?: readonly string[] | null;
  /** Moves whenever a focus is asked for again, so the same refs re-focus. */
  focusKey?: number;
  /** Fix with agent → the ONE composer. */
  onCompose?: ComposeFn;
  /** "Open at line" → the extension opens the file in the editor. */
  onOpenSource?(location: SourceLocation): void;
  /** What the editor shows of a file of the loaded root: the code band follows it. */
  editorView?: EditorView | null;
  /** Extra header tools. The Knowledge/Canvas/Changes switch is gone; the host passes none. */
  headerTools?: ReactNode;
  /** What the host asked the view to show (`visualizer_show`): the view applies it once its graph is ready. */
  viewSpec?: ViewSpec | undefined;
  /** The root the ask named: the spec is applied only to that root's graph (never the previous root's). */
  viewSpecRootId?: string | undefined;
  /** Told what the spec did, and which spec; the host's ask is confirmed from it (`useViewRequest`). */
  onViewApplied?: ((report: ViewSpecReport, spec: ViewSpec) => void) | undefined;
}

export function KnowledgeView({ source, labels, lenses, focus, focusKey = 0, onCompose, onOpenSource, editorView, headerTools, viewSpec, viewSpecRootId, onViewApplied }: KnowledgeViewProps) {
  return (
    <div className="bf-viz__knowledge" data-testid="viz-knowledge">
      <KnowledgeGraphView
        key={focusKey}
        source={source}
        {...(lenses ? { lenses } : {})}
        labels={labels}
        {...(focus && focus.length > 0 ? { initialFocus: [...focus] } : {})}
        {...(onCompose ? { onCompose } : {})}
        {...(onOpenSource ? { onOpenSource } : {})}
        {...(editorView !== undefined ? { editorView } : {})}
        {...(headerTools ? { headerTools } : {})}
        {...(viewSpec ? { viewSpec } : {})}
        {...(viewSpecRootId ? { viewSpecRootId } : {})}
        {...(onViewApplied ? { onViewApplied } : {})}
      />
    </div>
  );
}
