/**
 * The ONE table of landmark builders (the design's `SITE_BUILDERS`, M:2703): a kind → the component that stands it up.
 * A new landmark is an entry here and in `LANDMARK_SITES`; the layer never branches on a kind.
 */

import type { ComponentType } from 'react';
import type { LandmarkKind } from './landmarkSites';
import type { LandmarkProps } from './types';
import { CityGate } from './CityGate';
import { DataTank } from './DataTank';
import { GamePortal } from './GamePortal';
import { Gateway } from './Gateway';
import { Knowledge } from './Knowledge';
import { LaunchPad } from './LaunchPad';
import { OpsYard } from './OpsYard';
import { GlobePlinth, ModelPlinth, ScenePlinth } from './Plinths';
import { ServerDepot } from './ServerDepot';
import { SiteOffice } from './SiteOffice';
import { SourcesMast } from './SourcesMast';
import { TestLab } from './TestLab';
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
};
