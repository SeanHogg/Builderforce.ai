/**
 * BRINGING THE ARRANGEMENT OF A WORLD FILE BACK, as the import page shows it and a host does it: what moves, in which order, and what is
 * left out with the reason. The plan is made here (`arrangePlan.ts`); the host writes it, as one edit that one Undo takes back.
 */

import type { SessionArea, WorldLayoutPatch } from '@builderforce/creation-canvas-contract';
import type { TwinWorld } from '@builderforce/stage3d/models';
import type { WorldEditing } from '../../../viewSpec/worldEditing';

/** One write to the ground everybody shares. They are done in this order: one makes the room the next one needs. */
export type ArrangeStep = (
    | { kind: 'layout'; patch: WorldLayoutPatch }
    | { kind: 'session'; id: string; area: SessionArea }
) & { /** What is left out when the workspace does not take the step after all. */ holds: readonly LeftOut[] };

/** The objects of the open session, measured where its area stands before anything else moves. */
export interface ArrangeObjects {
    resizes: readonly ({ id: string } & Required<Parameters<WorldEditing['resize']>[1]>)[];
    moves: Parameters<WorldEditing['move']>[0];
}

export const ARRANGE_PARTS = ['thing', 'landscape', 'session', 'object'] as const;
export type ArrangePart = (typeof ARRANGE_PARTS)[number];

/** Why something of the file stays as it is here; `said`: in words that are there already. */
export type LeftWhy = 'gone' | 'goneSession' | 'notOnBoard' | 'locked' | 'notYours' | 'boardReadOnly' | 'noGround' | 'city' | 'refused';
export interface LeftOut {
    part: ArrangePart;
    id: string;
    /** Null where nobody here may be told it, or it has none. */
    name: string | null;
    why: LeftWhy | { said: string };
}

export interface ArrangePlan {
    steps: readonly ArrangeStep[];
    objects: ArrangeObjects;
    /** How much of each changes its place, its size or its state. */
    changes: Readonly<Record<ArrangePart, number>>;
    /** What people put down here and the file does not have: it is taken away. In `changes.landscape` too. */
    takenAway: number;
    left: readonly LeftOut[];
}

/** What the file calls something the World does not have. */
export const nameIn = ({ names }: Pick<TwinWorld, 'names'>, id: string): string | null => (Object.hasOwn(names, id) ? names[id]! : null);

export const isEmptyPlan = ({ changes }: Pick<ArrangePlan, 'changes'>): boolean => ARRANGE_PARTS.every((part) => changes[part] === 0);

export interface ArrangeAnswer {
    /** False when nothing was changed. */
    done: boolean;
    /** What the workspace did not take after all: somebody else was there first. */
    left: readonly LeftOut[];
    /** Tells the listener once the World does not stand so any more: an Undo took it back. At once when that was before. Returns the stop. */
    undone?(listener: () => void): () => void;
}

/** What a host offers for it (`RoomSurroundings.arrange`). */
export interface WorldArranger {
    /** This person may change the ground everybody shares. False ⇒ the page says so, and nothing is asked of the workspace. */
    allowed: boolean;
    /** Writes it all as one edit. `fileName` names the step. Never rejects. */
    apply(plan: ArrangePlan, fileName: string): Promise<ArrangeAnswer>;
}
