/**
 * The ONE table of landmark builders (the design's `SITE_BUILDERS`, M:2703): a kind → the component that stands it up.
 * A new landmark is an entry in the place registry (`../placeRegistry`, group `landmark`), here and in `LANDMARK_SITES`;
 * a missing one fails to compile, and the layer never branches on a kind.
 */

import type { ComponentType } from 'react';
import type { LandmarkKind } from './landmarkSites';
import type { LandmarkProps } from './types';
import { Billboard } from './Billboard';
import { BroadcastTower } from './BroadcastTower';
import { CityGate } from './CityGate';
import { DataTank } from './DataTank';
import { EnvironmentStages } from './EnvironmentStages';
import { FileCabinet } from './FileCabinet';
import { GamePortal } from './GamePortal';
import { Gateway } from './Gateway';
import { Knowledge } from './Knowledge';
import { LaunchPad } from './LaunchPad';
import { OpsYard } from './OpsYard';
import { OutlineMap } from './OutlineMap';
import { GlobePlinth } from './GlobePlinth';
import { ModelPlinth } from './ModelPlinth';
import { ScenePlinth } from './ScenePlinth';
import { ServerDepot } from './ServerDepot';
import { SiteOffice } from './SiteOffice';
import { SourcesMast } from './SourcesMast';
import { TestLab } from './TestLab';
import { WhiteboardEasel } from './WhiteboardEasel';
import { Workshop } from './Workshop';

export const PLACE_BUILDERS: Readonly<Record<LandmarkKind, ComponentType<LandmarkProps>>> = {
    gate: CityGate,
    office: SiteOffice,
    sources: SourcesMast,
    depot: ServerDepot,
    testlab: TestLab,
    gateway: Gateway,
    workshop: Workshop,
    data: DataTank,
    knowledge: Knowledge,
    ops: OpsYard,
    launch: LaunchPad,
    model: ModelPlinth,
    game: GamePortal,
    scene: ScenePlinth,
    world3d: GlobePlinth,
    files: FileCabinet,
    outline: OutlineMap,
    environments: EnvironmentStages,
    miro: WhiteboardEasel,
    social: BroadcastTower,
    ads: Billboard,
};
