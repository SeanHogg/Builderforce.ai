/**
 * What a host registers so its objects can be gone into (docs/specs/agent-world-systems.md §7). The World owns where a person is
 * and how it is drawn; the host owns what an object is made of, its words, its server half and its editors. Places are named by
 * the ids the host gave them (`AgentWorldRow.id`).
 */
import type { ReactNode } from 'react';
import type { AnatomyTranslate, ObjectAnatomyReading } from '@builderforce/creation-canvas-contract';

export interface InteriorReading {
    /** The object's own name, in the breadcrumb and the panel. */
    name: string;
    anatomy: ObjectAnatomyReading;
}

export interface InteriorSource {
    /** Whether this place has an inside. */
    can(placeId: string): boolean;
    /** What it is made of now, or null once it is gone. `live` is what `load` last answered, handed back unchanged. */
    read(placeId: string, live?: unknown): InteriorReading | null;
    /** Reads its server half; null when it has none. A failed request rejects. */
    load?(placeId: string): Promise<unknown> | null;
    /** The place a board object stands as, or null when it is not in the World. */
    placeOf(objectId: string): string | null;
    translate: AnatomyTranslate;
    locale: string;
    /** The object's own editor for one field, labelled `label`. Null (or absent) ⇒ the part opens the whole object instead. */
    editor?(placeId: string, field: string, label: string): ReactNode | null;
    /** See `ObjectViewModel.themeClass`. */
    themeClass?: string;
}

/** How the World's layers ask to go in or out (`WorkspaceSiteValue.interior`). */
export interface InteriorDoor {
    can(placeId: string): boolean;
    enter(placeId: string): void;
    /** Out one step; absent outside an object. */
    leave?(): void;
}
