/** What the Room designer calls things: a piece, a level, and why the 3D engine would not take a file. Pure. */

import type { CanvasRoomDesign, RoomFurniture } from '@builderforce/creation-canvas-contract';
import type { ModelRefusal, ModelRefusalDetail } from '@builderforce/stage3d/models';
import { fillTemplate } from '../template';
import type { RoomDesignerLabels } from './roomDesignerTypes';

type NameLabels = Pick<RoomDesignerLabels, 'kind' | 'pieceName'>;

/** Each piece's name by id: its kind and its number among its kind ("Desk 3"). A room's only sofa is just the sofa. */
export function roomPieceNames(design: Pick<CanvasRoomDesign, 'furniture'>, labels: NameLabels): ReadonlyMap<string, string> {
    const total = new Map<RoomFurniture['kind'], number>();
    for (const { kind } of design.furniture) total.set(kind, (total.get(kind) ?? 0) + 1);
    const seen = new Map<RoomFurniture['kind'], number>();
    return new Map(design.furniture.map(({ id, kind }) => {
        const n = (seen.get(kind) ?? 0) + 1;
        seen.set(kind, n);
        return [id, total.get(kind) === 1 ? labels.kind[kind] : fillTemplate(labels.pieceName, { kind: labels.kind[kind], n })];
    }));
}

const MEGABYTE = 1024 * 1024;
export const megabytes = (bytes: number): string => (bytes / MEGABYTE).toLocaleString(undefined, { maximumFractionDigits: 1 });
export const metres = (value: number): string => value.toLocaleString(undefined, { maximumFractionDigits: 2 });

/** The refusal in the reader's words, or null for an error that is no refusal. Told by its code: the engine is not loaded for this. */
export function refusalText(error: unknown, labels: Pick<RoomDesignerLabels, 'refusal'>): string | null {
    const { code, detail = {} } = (error ?? {}) as { code?: unknown; detail?: ModelRefusalDetail };
    if (typeof code !== 'string' || !Object.hasOwn(labels.refusal, code)) return null;
    const count = (value: number | undefined) => (value === undefined ? undefined : code === 'too-large' ? megabytes(value) : value.toLocaleString());
    return fillTemplate(labels.refusal[code as ModelRefusal], { actual: count(detail.actual), limit: count(detail.limit), subject: detail.subject });
}
