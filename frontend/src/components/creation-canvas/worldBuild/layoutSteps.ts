/**
 * ONE CHANGE OF THE GROUND AS HISTORY KEEPS IT: done, taken back and done again. It goes back to what it was really put on, and only
 * while what it left still stands: a newer change, of this person or of somebody else, is never overwritten.
 */
import { inversePatch, type WorldLayoutPatch } from '@builderforce/creation-canvas-contract';
import { changeWorldLayout, worldLayoutState, type LayoutOutcome } from '@/lib/canvas/worldLayoutStore';

export interface LayoutMove {
  readonly patch: WorldLayoutPatch;
  /** What takes it back. */
  back: WorldLayoutPatch;
  /** False ⇒ it was refused, so it was never done. */
  written: Promise<boolean>;
}

/** What came of a step that was taken back or done again. `kept`: not now, and it can be asked again. `over`: it never can be. */
export type Taken = 'done' | 'kept' | 'over';

/** Hears why a change was not done. */
export type Refused = (outcome: Extract<LayoutOutcome, { ok: false }>) => void;

export function startMove(patch: WorldLayoutPatch, refused: Refused): LayoutMove {
  const move: LayoutMove = { patch, back: inversePatch(worldLayoutState().layout, patch), written: Promise.resolve(true) };
  // A step before it may still be refused: then this one is put on what stood before that.
  move.written = changeWorldLayout(patch, { puttingOn: (layout) => { move.back = inversePatch(layout, patch); } }).then((outcome) => {
    if (!outcome.ok) refused(outcome);
    return outcome.ok;
  });
  return move;
}

export async function putMove(move: LayoutMove, way: 'back' | 'again', refused: Refused): Promise<Taken> {
  if (!await move.written) return 'over';
  const outcome = await (way === 'back' ? changeWorldLayout(move.back, { expected: move.patch }) : changeWorldLayout(move.patch, { expected: move.back }));
  if (outcome.ok) return 'done';
  refused(outcome);
  return outcome.refusal || !worldLayoutState().canEdit ? 'over' : 'kept';
}
