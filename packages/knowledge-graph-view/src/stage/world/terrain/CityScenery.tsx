/**
 * The ground round the HQ while the person has no project (`cityBlocks.ts`), drawn with the landmarks' own figures at rest. Nothing of
 * it carries a handle or a sign, so a press goes through to the ground. With a project, or while one is read, the code city stands here
 * and this draws nothing.
 */

import { useContext, useMemo } from 'react';
import type { ThemeColors, WorldColors } from '../../../scene/themeColors';
import { hqAt } from '../build/hqAt';
import { useSiteState } from '../construction/constructionSite';
import { WorkspaceSiteContext } from '../hq/siteContext';
import { FigureParts } from '../landmarks/FigureParts';
import { landmarkTones } from '../landmarks/landmarkTones';
import { InstancedSolids } from '../solids/InstancedSolids';
import { MergedSolids } from '../solids/MergedSolids';
import { LANDMARK_FIGURES } from '../worldFile/landmarkFigures';
import { cityBlocks, cityTones } from './cityBlocks';
import { clearGround } from './sceneryLayout';
import { useSceneryGround, useYardLandmarks } from './useSceneryGround';

interface CitySceneryProps { colors: ThemeColors; world: WorldColors }

function Surroundings({ colors, world }: CitySceneryProps) {
    const { taken, ground: { places, towns } } = useSceneryGround();
    const yards = useYardLandmarks(), rows = useContext(WorkspaceSiteContext)?.places;
    const { x, z } = hqAt(rows ?? []);
    const clear = useMemo(() => clearGround(taken, { places, towns }), [taken, places, towns]);
    const blocks = useMemo(() => cityBlocks({ x, z }, taken, clear), [x, z, taken, clear]);
    const city = useMemo(() => cityTones(colors), [colors]), tones = useMemo(() => landmarkTones(colors, world), [colors, world]);
    return <group name="city-scenery">
        <InstancedSolids name="city-scenery-blocks" solids={blocks} tones={city} shadow="both" />
        {yards.map(({ kind, at }) => {
            const { solids, parts } = LANDMARK_FIGURES[kind];
            return <group key={kind} name={`city-scenery-${kind}`} position={[...at]}>
                <MergedSolids name={`city-scenery-${kind}`} solids={solids} tones={tones} shadow="both" />
                {parts ? <FigureParts parts={parts} tones={tones} /> : null}
            </group>;
        })}
    </group>;
}

/** `idle` is the site without a project. */
export const CityScenery = (props: CitySceneryProps) => (useSiteState()?.status === 'idle' ? <Surroundings {...props} /> : null);
