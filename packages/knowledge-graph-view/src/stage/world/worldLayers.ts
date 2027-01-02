/**
 * The world's layer registry: the ONE ordered list `WorldScene` mounts, bottom first. A package adds its layer by adding
 * ONE entry here (an id, a scope and its component, exported from the package's own file); `WorldScene` itself never
 * changes and never branches per layer.
 *
 * - `scope: 'world'`: mounted only at the world level (the HQ room, board, kiosks, website lots, landmarks, signs, construction).
 * - `scope: 'stage'`: mounted on every placement of the stage (the crowd keeps its anchors in the other views).
 *
 * Every layer receives the same {@link WorldLayerProps} and returns `null` when it has nothing to draw. Lit meshes take
 * `worldMaterial` / `useWorldMaterial` (`./worldMaterial`) and cast and receive the sun's shadow (`SHADOWED`).
 */

import type { ComponentType } from 'react';
import type { ThemeColors, WorldColors } from '../../scene/themeColors';
import type { ActivityLayout } from '../agents/AgentLayer';
import { HqRoomLayer } from './hq/HqRoomLayer';
import { BoardLayer } from './board/BoardLayer';
import { KioskLayer } from './kiosk/KioskLayer';
import { WebsiteLotLayer } from './lots/WebsiteLotLayer';
import { TerrainLayer } from './terrain/TerrainLayer';
import { TownLayer } from './towns/TownLayer';
import { WorldLandmarks } from './landmarks';
import { AgentFigures } from '../agents/AgentFigures';
import { AgentEffects } from '../agents/AgentEffects';
import { InteractionLayer } from '../interaction/InteractionLayer';
import { WorldSigns } from './signs/WorldSigns';
import { ConstructionLayer } from './construction/ConstructionLayer';
import { BlueprintSheet } from './blueprint/BlueprintSheet';
import { ObjectField } from './field/ObjectField';
import { SessionAreas } from './sessions/SessionAreas';
import { BuildLayer } from './build/BuildLayer';

export interface WorldLayerProps {
    /** The resolved theme tones (`ThemeColors`): every colour a layer paints comes from here. */
    colors: ThemeColors;
    /** The world tones (`WORLD_TOKENS`: ground, fog, lights, building, roof, `siteColour` / `agentColour` sets); null until read. */
    world: WorldColors | null;
    /** The agents' layout on this placement; null when no agent is shown. */
    crowd: ActivityLayout | null;
    reducedMotion: boolean;
    /** The sun casts shadows this frame (the world level on a capable device). */
    shadows: boolean;
    /** The world's picked object (`stage/interaction`: a mark key, a place id, `agentKey(id)`); null or absent: none. */
    selected?: string | null;
}

export type WorldLayerScope = 'world' | 'stage';

export interface WorldLayer {
    /** Unique; also the React key. */
    readonly id: string;
    readonly scope: WorldLayerScope;
    readonly Component: ComponentType<WorldLayerProps>;
}

/** Bottom first. Add a package's layer with one entry, in drawing order. */
export const WORLD_LAYERS: readonly WorldLayer[] = [
    { id: 'hq-room', scope: 'world', Component: HqRoomLayer },
    { id: 'board', scope: 'world', Component: BoardLayer },
    { id: 'kiosks', scope: 'world', Component: KioskLayer },
    { id: 'website-lots', scope: 'world', Component: WebsiteLotLayer },
    { id: 'terrain', scope: 'world', Component: TerrainLayer },
    { id: 'towns', scope: 'world', Component: TownLayer },
    { id: 'landmarks', scope: 'world', Component: WorldLandmarks },
    { id: 'construction', scope: 'world', Component: ConstructionLayer },
    { id: 'blueprint', scope: 'world', Component: BlueprintSheet },
    { id: 'session-areas', scope: 'world', Component: SessionAreas },
    { id: 'object-field', scope: 'world', Component: ObjectField },
    { id: 'build', scope: 'world', Component: BuildLayer },
    { id: 'agent-figures', scope: 'stage', Component: AgentFigures },
    { id: 'agent-effects', scope: 'stage', Component: AgentEffects },
    { id: 'signs', scope: 'world', Component: WorldSigns },
    { id: 'interaction', scope: 'stage', Component: InteractionLayer },
];

/** The layers to mount: every `stage` layer, and the `world` ones at the world level. Order kept. */
export function layersFor(world: boolean, layers: readonly WorldLayer[] = WORLD_LAYERS): readonly WorldLayer[] {
    return layers.filter((layer) => world || layer.scope === 'stage');
}
