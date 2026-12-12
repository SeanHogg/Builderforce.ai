import { DIAGRAM_FENCES, diagramLabelsFrom, withDiagramLabels, type FenceRenderers } from '@seanhogg/builderforce-brain-ui/diagrams';
import type { LabelBundle } from '../bridge/vscodeBridge';

/**
 * The editor chat's rich fences (mermaid / chart / chart3d) with the host's copy bound in: every
 * field is the bundle's `diag.<field>` (`src/brain/brainChatLabels.ts`), English where it is absent.
 * Pure over the bundle; the thread memoizes it by `init.labels` so the transcript rows keep their identity.
 */
export function diagramFences(labels: LabelBundle): FenceRenderers {
  return withDiagramLabels(DIAGRAM_FENCES, diagramLabelsFrom((field) => labels[`diag.${field}`] || undefined));
}
