import dynamic from 'next/dynamic';
import { requiredSurface } from '@/components/recoverableSurface';
import type { FenceRenderers } from '@seanhogg/builderforce-brain-ui/diagrams';
import { MermaidDiagram } from './MermaidDiagram';
import { useDiagramLabels } from './useDiagramLabels';

/**
 * The web chat's rich fences. `ssr: false` for the same reason as `MermaidDiagram` (see its header):
 * the chart blocks load three.js lazily, and a static import of the diagrams entry anywhere would let
 * the server build follow it. The ONLY other file that may import `/diagrams`.
 */

function DiagramLoading() {
  const labels = useDiagramLabels();
  return <div style={{ margin: '12px 0', color: 'var(--text-muted)', fontSize: 'var(--font-size-small)' }}>{labels.rendering}</div>;
}

const ChartBlockLazy = requiredSurface(() => dynamic(
  () => import('@seanhogg/builderforce-brain-ui/diagrams').then((module) => module.ChartBlock),
  { ssr: false, loading: DiagramLoading },
));
const Chart3DBlockLazy = requiredSurface(() => dynamic(
  () => import('@seanhogg/builderforce-brain-ui/diagrams').then((module) => module.Chart3DBlock),
  { ssr: false, loading: DiagramLoading },
));

export function ChartDiagram({ code }: { code: string }) {
  const labels = useDiagramLabels();
  return <ChartBlockLazy code={code} labels={labels} />;
}

export function Chart3dDiagram({ code }: { code: string }) {
  const labels = useDiagramLabels();
  return <Chart3DBlockLazy code={code} labels={labels} />;
}

/** Fence language → web renderer. `ChatMessageContent` and the canvas bodies draw through it. */
export const WEB_DIAGRAM_FENCES: FenceRenderers = {
  mermaid: MermaidDiagram,
  chart: ChartDiagram,
  chart3d: Chart3dDiagram,
};
