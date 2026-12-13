import type { CreationFlowNode } from './CreationNode';
import type { CreationObjectKind } from './types';

// The board's own identity hues, declared beside the rest of its palette in
// CreationCanvas.module.css — see PRD 21 §2.6 rule 9. Four pitch kinds share
// one hue because they are four faces of one object.
const MINIMAP_COLORS: Partial<Record<CreationObjectKind, string>> = { workflow: 'var(--canvas-obj-workflow)', website: 'var(--canvas-obj-website)', dashboard: 'var(--canvas-obj-dashboard)', agent: 'var(--canvas-obj-agent)', staff: 'var(--canvas-obj-staff)', evaluation: 'var(--canvas-obj-evaluation)', evermind: 'var(--canvas-obj-evermind)', projectComparison: 'var(--canvas-obj-comparison)', pitch: 'var(--canvas-obj-pitch)', pitchScorecard: 'var(--canvas-obj-pitch)', pitchQa: 'var(--canvas-obj-pitch)', pitchApplication: 'var(--canvas-obj-pitch)' };

/** A card's colour on the mini map. Pure, so it is a module function rather than a
 *  callback the host has to keep stable. Lives in a leaf module so the board hooks and
 *  the board component can both read it without importing each other. */
export function canvasMinimapColor(node: CreationFlowNode): string {
  return MINIMAP_COLORS[node.data.kind] ?? 'var(--canvas-obj-unknown)';
}
