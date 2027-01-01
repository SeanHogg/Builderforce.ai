import { useMemo } from 'react';
import { phaseFocusOf, type PhaseFocus } from '@/lib/canvasPhaseLens';
import { useCanvasPhase } from './CanvasPhaseContext';

/** One set for "nothing": its identity never changes, so what is memoised on it does not either. */
const NOBODY: ReadonlySet<string> = new Set();

/**
 * The phase lens on the ground: the objects the phase is about (`in`, ringed there) and the ones it is not (`out`; a connection
 * between two of those recedes with them). Both are empty while the lens is off and outside a canvas.
 */
export function usePhaseFocusIds(nodes: ReadonlyArray<{ id: string; data: { kind: string } }>): Readonly<Record<PhaseFocus, ReadonlySet<string>>> {
  const phaseValue = useCanvasPhase();
  const phase = phaseValue?.focusEnabled ? phaseValue.phase : null;
  // Keyed on WHICH ids are in and out, not on `nodes`: an edit hands over a new node array, and the ground is redrawn from these.
  const key = useMemo(() => {
    if (!phase) return '';
    const groups: Record<PhaseFocus, string[]> = { in: [], out: [] };
    for (const node of nodes) {
      const focus = phaseFocusOf(node.data.kind, phase);
      if (focus) groups[focus].push(node.id);
    }
    return JSON.stringify([groups.in, groups.out]);
  }, [nodes, phase]);
  return useMemo(() => {
    const [inside, outside] = key ? JSON.parse(key) as [string[], string[]] : [[], []];
    return { in: inside.length ? new Set(inside) : NOBODY, out: outside.length ? new Set(outside) : NOBODY };
  }, [key]);
}
