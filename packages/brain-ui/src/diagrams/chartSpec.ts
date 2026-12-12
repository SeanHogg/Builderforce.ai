/**
 * The `chart` / `chart3d` specs. ONE definition lives in `@builderforce/agent-loop` (pure, shared with
 * the model's system prompt in brain-embedded); re-exported here so the renderers and hosts import it
 * from the diagrams entry.
 */
export {
  CHART_FENCE_GUIDE,
  CHART_TYPES,
  CHART3D_TYPES,
  MAX_CHART_POINTS,
  parseChartSpec,
  parseChart3dSpec,
} from '@builderforce/agent-loop';
export type { Chart3dSpec, Chart3dType, ChartSeries, ChartSpec, ChartType, SpecParse } from '@builderforce/agent-loop';
