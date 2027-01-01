import { useState } from 'react';
import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { RoomLayersSection } from './RoomLayersSection';
import { RoomLevelsSection } from './RoomLevelsSection';
import type { RoomDesignerLabels } from './roomDesignerTypes';
import type { RoomView } from './roomView';
import type { FurnitureDesigner } from './useFurnitureDesigner';

/** Whether the last one asked for found no room, and how the section says how its own asking went. */
export interface RoomFullness { full: boolean; onAdded(made: boolean): void }

/**
 * The building's levels and the room's layers. There is ONE refusal between them, the last: "there is no room for more" is true of as
 * many as there were then, so it goes once one of them is deleted, however that happens.
 */
export function RoomStructureSections({ design, designer, view, labels }: {
    design: CanvasRoomDesign;
    designer: FurnitureDesigner;
    view: RoomView | undefined;
    labels: RoomDesignerLabels;
}) {
    const [refused, setRefused] = useState<{ what: 'levels' | 'layers'; count: number } | null>(null);
    const fullness = (what: 'levels' | 'layers'): RoomFullness => {
        const count = design[what]?.length ?? 0;
        return { full: refused?.what === what && refused.count === count, onAdded: (made) => setRefused(made ? null : { what, count }) };
    };
    return <>
        <RoomLevelsSection design={design} designer={designer} view={view} labels={labels} {...fullness('levels')} />
        <RoomLayersSection design={design} designer={designer} labels={labels} {...fullness('layers')} />
    </>;
}
