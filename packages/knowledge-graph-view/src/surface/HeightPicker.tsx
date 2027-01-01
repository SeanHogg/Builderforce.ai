/**
 * The building-height picker (the design's `heightPick`): Layers | Lines | Parts | Changes. It is for the Map in 3D only (a
 * flat picture has no heights), so it renders nothing otherwise. Each choice says what the height means. The choice is
 * `useBuildingHeight`'s, shared with the stage.
 *
 * In the Agent World HUD it is the mockup's ▾ menu (M:599, 3521, 3537): the trigger reads "Height: {current}" and the menu
 * lists every choice under "A building's height is its". On the classic toolbar it stays the captioned segment.
 */

import { useContext } from 'react';
import { fillTemplate, type KnowledgeGraphLabels } from '../labels';
import { BUILDING_HEIGHTS, type BuildingHeight } from '../compute/tasks/placement/buildingHeight';
import type { ViewMode } from '../types';
import { WorldGraphContext } from '../viewSpec/worldGraph';
import { ChoiceMenu } from './ChoiceMenu';
import { setBuildingHeight, useBuildingHeight } from './useBuildingHeight';
import { IconBar, type IconName } from '@builderforce/design-system/react';
import { segItem } from './ui/segItem';

/** An unselected height shows only its icon, so all four are drawn (nine nodes of the gate's `view:map:dom` and `view:3d:dom`). */
const HEIGHT_ICONS: Readonly<Record<BuildingHeight, IconName>> = { layers: 'depth', loc: 'menu', parts: 'apps', changes: 'diff' };

/** The cameras drawn as the level scene (Map and its 3D orbit). */
const HEIGHT_MODES: readonly ViewMode[] = ['map', '3d'];

/**
 * The cameras whose buildings stand at the chosen height in the Agent World: the city (`transit`, drawn by the world placement
 * that reads the height) besides the level scene's. Its HUD offers Height over the city (mockup M:599).
 */
const WORLD_HEIGHT_MODES: readonly ViewMode[] = ['transit', ...HEIGHT_MODES];

export const showsHeightPicker = (mode: ViewMode, flat: boolean, world = false): boolean => (world ? WORLD_HEIGHT_MODES : HEIGHT_MODES).includes(mode) && !flat;

type SceneWords = KnowledgeGraphLabels['surface']['scene'];

/** Each choice's [label, what it says] keys: the registry the segment and the menu both read. */
const HEIGHT_WORDS: Readonly<Record<BuildingHeight, readonly [keyof SceneWords, keyof SceneWords]>> = {
    layers: ['heightLayers', 'heightLayersSay'],
    loc: ['heightLoc', 'heightLocSay'],
    parts: ['heightParts', 'heightPartsSay'],
    changes: ['heightChanges', 'heightChangesSay'],
};

/** A choice's words: its label and what it says on hover. */
export function heightWords(labels: KnowledgeGraphLabels, id: BuildingHeight): { label: string; say: string } {
    const [label, say] = HEIGHT_WORDS[id];
    return { label: labels.surface.scene[label], say: labels.surface.scene[say] };
}

/** The menu trigger's words: "Height: Lines". */
export const heightTrigger = (labels: KnowledgeGraphLabels, id: BuildingHeight): string =>
    fillTemplate(labels.surface.scene.picked, { label: labels.surface.scene.heightLabel, value: heightWords(labels, id).label });

export function HeightPicker({ labels, mode, flat }: { labels: KnowledgeGraphLabels; mode: ViewMode; flat: boolean }) {
    const height = useBuildingHeight();
    const world = useContext(WorldGraphContext);
    if (!showsHeightPicker(mode, flat, !!world)) return null;
    const sc = labels.surface.scene;
    if (world) {
        return (
            <ChoiceMenu name="height" label={sc.heightGroup} heading={sc.heightMenu} trigger={heightTrigger(labels, height)}
                options={BUILDING_HEIGHTS.map((id) => ({ id, label: heightWords(labels, id).label, note: heightWords(labels, id).say }))}
                current={height} onPick={setBuildingHeight} />
        );
    }
    return (
        <IconBar
            mode="toggle" label={sc.heightGroup} value={height} onPick={(id) => setBuildingHeight(id as BuildingHeight)}
            items={BUILDING_HEIGHTS.map((id) => segItem(id, heightWords(labels, id).label, HEIGHT_ICONS[id], { group: sc.heightLabel, title: heightWords(labels, id).say, testId: `kg-height-${id}` }))}
        />
    );
}
