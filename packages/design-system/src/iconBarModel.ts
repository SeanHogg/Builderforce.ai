/**
 * The ONE arrow-key model for a row that holds focus: icon rows (`react/IconBar.tsx`), text tab strips and radio groups
 * all ask it where a key leads, so no row answers a key another one ignores. No framework and no icon table, so a caller
 * that only moves focus pulls in nothing else.
 */

/** Which arrow keys a row answers: along it, or both pairs (a radio group answers all four). */
export type RovingAxis = 'horizontal' | 'vertical' | 'both';

const NEXT: Readonly<Record<RovingAxis, readonly string[]>> = {
  horizontal: ['ArrowRight'], vertical: ['ArrowDown'], both: ['ArrowRight', 'ArrowDown'],
};
const PREVIOUS: Readonly<Record<RovingAxis, readonly string[]>> = {
  horizontal: ['ArrowLeft'], vertical: ['ArrowUp'], both: ['ArrowLeft', 'ArrowUp'],
};

/** Where an arrow / Home / End key leads from `index`, or `null` for a key the row does not use. */
export function nextIconBarIndex(key: string, index: number, count: number, axis: RovingAxis = 'horizontal'): number | null {
  if (count <= 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (NEXT[axis].includes(key)) return (index + 1) % count;
  if (PREVIOUS[axis].includes(key)) return (index - 1 + count) % count;
  return null;
}
