/**
 * BUILD, AS THE WORLD SEES IT: where the workspace has things on its ground (`layout`), and the tool while a person is at it. The
 * World points, checks the ground and draws; the HOST keeps the layout, the history and the mode row, as `WorldEditing` does for the
 * objects and `WorldSessions` for the areas. Keep the value between renders: the ground is laid out from it.
 */

import type { Decoration, DecorationKind, WorldLayout, WorldLayoutPatch } from '@builderforce/creation-canvas-contract';

export const BUILD_MODES = ['object', 'system', 'session', 'landscape'] as const;
export type BuildMode = (typeof BUILD_MODES)[number];

/** One piece of the landscape: of the island's own scenery, or put down by a person. */
export interface BuildPiece { readonly part: 'scenery' | 'decor'; readonly id: string }

/** What "Move here" has in hand: the next click on the ground is where it goes. */
export type BuildCarry =
    | { readonly kind: 'row'; readonly id: string }
    | { readonly kind: 'system'; readonly ids: readonly string[] }
    | { readonly kind: 'piece'; readonly piece: BuildPiece };

/** One thing "Move here" can take in hand. */
export interface BuildMovable {
    /** Its own among all that are offered. */
    readonly key: string;
    /** A piece of the landscape has none: this is its kind (`pine`, `path`), which the host says in the person's language. */
    readonly name: string;
    readonly group: 'landmark' | 'system' | 'object' | 'landscape';
    readonly carry: BuildCarry;
}

/** One step of the layout, kept for everybody and taken back by Undo. `along`: it belongs to the session's step just done, and goes back with it. */
export type ChangeLayout = (patch: WorldLayoutPatch, along?: boolean) => void;

/** The decorations on the ground, for a session that takes its own along (`SessionDesk.decorations`), whether Build is on or not. */
export interface DecorGround {
    /** The layout as it is when it is asked. */
    now(): WorldLayout;
    readonly change: ChangeLayout;
}

/** Build while it is on. */
export interface BuildTool {
    readonly mode: BuildMode;
    /** The decoration the next click puts down. Null ⇒ none is chosen. */
    readonly paint: DecorationKind | null;
    /** The piece of landscape a click chose: outlined on the ground, and named in the host's bar with what can be done to it. */
    readonly picked: BuildPiece | null;
    readonly carry: BuildCarry | null;
    readonly change: ChangeLayout;
    /** Puts a decoration down where a person clicked. */
    add(piece: Decoration): void;
    pick(piece: BuildPiece | null): void;
    /** All that this person may move, whenever that changes: what the host's "Move here" lists. */
    offers(list: readonly BuildMovable[]): void;
    /** What was carried stands at its new spot. */
    carried(): void;
    /** Objects were put down through `WorldEditing.move`: the host's own undo takes that step back. */
    movedObjects(): void;
    /** Lets go of what is in hand (a paint, a carry, a chosen piece); false when nothing was. */
    drop(): boolean;
    leave(): void;
    /** Why something was not done, in the host's line under the modes. Null ⇒ the mode's own hint again. */
    say(text: string | null): void;
}

export interface WorldBuild {
    readonly layout: WorldLayout;
    /** The person may change the ground everybody shares. False ⇒ only objects and their own sessions move. */
    readonly canLayout: boolean;
    /** Null ⇒ Build is off. */
    readonly tool: BuildTool | null;
}
