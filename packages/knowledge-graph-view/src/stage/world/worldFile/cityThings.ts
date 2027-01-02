/**
 * The moved parts of the code city in a layout. Their ids are the only ones that hold a path of the repository, so the person who writes
 * a World file decides whether they go into it. Pure, and light: the export page reads it before any file is written.
 */

import { worldThingKind, type WorldLayout } from '@builderforce/creation-canvas-contract';

export const isCityThing = (id: string): boolean => { const kind = worldThingKind(id); return kind === 'district' || kind === 'building'; };

/** How many buildings and districts people moved. */
export const movedCityThings = ({ things }: Pick<WorldLayout, 'things'>): number => Object.keys(things).filter(isCityThing).length;

export const layoutWithoutCity = (layout: WorldLayout): WorldLayout =>
    ({ ...layout, things: Object.fromEntries(Object.entries(layout.things).filter(([id]) => !isCityThing(id))) });
