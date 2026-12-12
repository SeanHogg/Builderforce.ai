/**
 * `@seanhogg/builderforce-brain-ui/diagrams` — the rich fenced blocks (mermaid, chart, chart3d).
 * A SEPARATE entry so the main entry never imports mermaid or three: a host that does not ask for
 * diagrams never bundles them.
 */
export { DIAGRAM_FENCES, withDiagramLabels } from './fences';
export type { FenceProps, FenceRenderers } from './fences';
export { MermaidBlock } from './MermaidBlock';
export { ChartBlock } from './ChartBlock';
export { Chart3DBlock } from './Chart3DBlock';
export { DEFAULT_DIAGRAM_LABELS, diagramLabelsFrom } from './labels';
export type { DiagramLabels } from './labels';
export {
  CHART_FENCE_GUIDE,
  CHART_TYPES,
  CHART3D_TYPES,
  MAX_CHART_POINTS,
  parseChartSpec,
  parseChart3dSpec,
} from './chartSpec';
export type { Chart3dSpec, Chart3dType, ChartSeries, ChartSpec, ChartType, SpecParse } from './chartSpec';
