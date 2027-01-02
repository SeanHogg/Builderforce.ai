import type { ReactNode } from 'react';
import type { SiteStatus } from '../../../viewSpec/agentWorldTypes';
import type { LandmarkRoad } from './landmarkSites';
import type { LandmarkTones } from './landmarkTones';

/**
 * What every landmark builder receives: narrow props only (a builder reads no context, store or global; the layer adapter
 * `WorldLandmarks` reads them and passes them). It draws in mockup units, centred on its anchor (the layer places and scales it).
 */
export interface LandmarkProps {
    tones: LandmarkTones;
    /** Idle loops may run (false under reduced motion: the landmark holds its rest pose). */
    motion: boolean;
    /** An agent is at this landmark (its focus is one of the anchor's rows). */
    busy: boolean;
    /** A plaza-facing landmark's road back to the plaza's centre (`gateRoad`); absent for every other landmark. */
    road?: LandmarkRoad;
    /** The site's state as the shell folds it (`effectiveSite.status`); absent on a bare stage (no site state provided). */
    siteStatus?: SiteStatus;
    /** What stands on a creation's plinth when it has a file of its own; absent ⇒ the builder's figure for its kind. */
    standing?: ReactNode;
}
