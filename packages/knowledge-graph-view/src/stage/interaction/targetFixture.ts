/** Test fixture: one interactive target of a kind (a 2×3×2 box at the origin), with any field overridden. */

import type { InteractKind, Target } from './affordances';

export function target(kind: InteractKind, over: Partial<Target> = {}): Target {
    return { key: `${kind}-1`, kind, name: `The ${kind}`, source: 'tag', ref: `${kind}-1`, slot: -1, min: [0, 0, 0], max: [2, 3, 2], radius: 1.2, ...over };
}
