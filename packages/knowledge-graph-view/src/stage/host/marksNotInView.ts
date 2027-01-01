/**
 * The HUD's "+N not in this view" (mockup: the marks a view parks): the one count, from the placement the stage draws, so
 * every host shows the same number. The city holds every mark, so it has none; a placement whose caption counts something
 * else than marks (the Sequence's messages, the Data view's parked files) says its own `notInView`.
 */
import type { Placement } from '../types';

export function marksNotInView(placement: Pick<Placement, 'caption' | 'notInView'> | null, isCity: boolean): number {
    if (!placement || isCity) return 0;
    return Math.max(0, placement.notInView ?? placement.caption.total - placement.caption.shown);
}
