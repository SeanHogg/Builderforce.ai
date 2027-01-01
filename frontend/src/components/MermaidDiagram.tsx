import dynamic from 'next/dynamic';
import { requiredSurface } from '@/components/recoverableSurface';
import { useDiagramLabels } from './useDiagramLabels';

/**
 * Mermaid, kept out of the SERVER bundle. The ONE place that decides this.
 *
 * ── WHY THIS FILE EXISTS ─────────────────────────────────────────────────────
 * `MermaidBlock` (brain-ui's `/diagrams` entry) loads mermaid with `await import('mermaid')` inside
 * an effect, so it never RUNS on the server. That is not the same as never being BUILT for it: a
 * client component that imports the block statically makes the server build follow it, and webpack
 * emits mermaid's chunk into the server graph — where OpenNext bundles it into the Worker.
 *
 * It is not a small passenger. Mermaid carries cytoscape (for architecture and mindmap diagrams) and
 * a full HTML-entity table, and it was measured as the largest single item in the Worker: a 6.71 MiB
 * shared chunk, in a bundle 1.29 MiB over Cloudflare's 10 MiB ceiling and therefore undeployable.
 * `scripts/check-worker-size.mjs` names it.
 *
 * `ssr: false` is what severs the server edge — the same treatment the 3D canvas, the voice panel and
 * every other heavy view already get in this codebase.
 *
 * ── WHY A WRAPPER RATHER THAN `dynamic()` AT EACH CALL SITE ───────────────────
 * Several components render diagrams (`ChatMessageContent`, the canvas `DiagramBody`) and more will.
 * A `dynamic(..., { ssr: false })` copied per consumer is a decision each can get wrong independently,
 * and one static import anywhere puts the whole 6.71 MiB back. Importing `MermaidDiagram` from here
 * cannot: the laziness lives with the dependency, not with the caller.
 *
 * `./DiagramFences` is the same rule for the chart and 3D-chart blocks (three.js is the other heavy
 * dependency); nothing outside these two files may import `@seanhogg/builderforce-brain-ui/diagrams`.
 *
 * ── WHAT THE VIEWER SEES ─────────────────────────────────────────────────────
 * The card the chat shows for every other surface (brain-ui `MermaidBlock`): its pre-render state is
 * the same centred "rendering diagram" line, and a failed render shows the reason and the raw source.
 */

function MermaidLoading() {
  const labels = useDiagramLabels();
  return (
    <div className="mermaid-diagram" style={{ margin: '12px 0', textAlign: 'center', overflowX: 'auto' }}>
      <span style={{ color: 'var(--text-muted)', fontSize: 'var(--font-size-small)' }}>{labels.rendering}</span>
    </div>
  );
}

const MermaidBlockLazy = requiredSurface(() => dynamic(
  () => import('@seanhogg/builderforce-brain-ui/diagrams').then((module) => module.MermaidBlock),
  { ssr: false, loading: MermaidLoading },
));

export function MermaidDiagram({ code }: { code: string }) {
  const labels = useDiagramLabels();
  return <MermaidBlockLazy code={code} labels={labels} />;
}
