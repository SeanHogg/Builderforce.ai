/**
 * The building-height picker (the design's `heightPick`): "Height" then Lines | Parts | Changes, in the toolbar beside the
 * 3D | Flat pair. It is for the Map in 3D only (a flat picture has no heights), so it renders nothing otherwise. Each
 * button's tooltip says what the height means. The choice is `useBuildingHeight`'s, shared with the stage.
 */

import type { KnowledgeGraphLabels } from '../labels';
import { BUILDING_HEIGHTS, type BuildingHeight } from '../compute/tasks/placement/buildingHeight';
import type { ViewMode } from '../types';
import { setBuildingHeight, useBuildingHeight } from './useBuildingHeight';
import { Seg } from './ui/Seg';

/** The cameras drawn as the level scene (Map and its 3D orbit). */
const HEIGHT_MODES: readonly ViewMode[] = ['map', '3d'];

export const showsHeightPicker = (mode: ViewMode, flat: boolean): boolean => HEIGHT_MODES.includes(mode) && !flat;

export function HeightPicker({ labels, mode, flat }: { labels: KnowledgeGraphLabels; mode: ViewMode; flat: boolean }) {
    const height = useBuildingHeight();
    if (!showsHeightPicker(mode, flat)) return null;
    const sc = labels.surface.scene;
    const words: Record<BuildingHeight, [string, string]> = {
        loc: [sc.heightLoc, sc.heightLocSay], parts: [sc.heightParts, sc.heightPartsSay], changes: [sc.heightChanges, sc.heightChangesSay],
    };
    return (
        <Seg
            label={sc.heightGroup} value={height} onPick={(id) => setBuildingHeight(id as BuildingHeight)}
            items={[
                { id: 'caption', label: sc.heightLabel, labelled: true, disabled: true },
                ...BUILDING_HEIGHTS.map((id) => ({ id, label: words[id][0], title: words[id][1], labelled: true, testId: `kg-height-${id}` })),
            ]}
        />
    );
}
