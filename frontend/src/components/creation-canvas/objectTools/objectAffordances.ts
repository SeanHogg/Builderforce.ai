/** What an object's own controls say, for whichever of them draws it: its card, its tools in the World's panel, its settings. */
import type { IconName } from '@/components/ui/Icon';
import { canvasNodeMessages, type CanvasNodeMessage } from '@/lib/canvasNodeAffordances';
import type { CanvasNodeDensity } from '@/lib/canvasNodeDensity';
import { emptyShellProblem } from '../creationObjectAuthorship';
import type { CreationNodeData } from '../types';

/** Every message on this object, worst first: the ones written on it, and that it is still empty. */
export function canvasObjectMessages(data: CreationNodeData): readonly CanvasNodeMessage[] {
  return canvasNodeMessages(data, { emptyShell: emptyShellProblem(data.kind, data as Record<string, unknown>) !== null });
}

/**
 * The density toggle's glyph, which reports the CURRENT reading rather than the next one.
 *
 * A single chevron would have been cheaper and wrong: this is a three-position control, so
 * the mark has to say which of the three you are in — full rows, one row plus a rule, or a
 * dot — or the only way to know is to press it and watch.
 */
export const DENSITY_ICON: Readonly<Record<CanvasNodeDensity, IconName>> = {
  minimized: 'density-minimized',
  preview: 'density-preview',
  expanded: 'density-expanded',
};
