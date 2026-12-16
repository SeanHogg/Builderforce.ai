import type { LandmarkAnchor } from './landmarkSites';
import type { LandmarkTones } from './landmarkTones';

/** What every landmark builder receives. It draws in mockup units, centred on its anchor (the layer places and scales it). */
export interface LandmarkProps {
    tones: LandmarkTones;
    /** Idle loops may run (false under reduced motion: the landmark holds its rest pose). */
    motion: boolean;
    /** An agent is at this landmark (its focus is one of the anchor's rows). */
    busy: boolean;
    anchor: LandmarkAnchor;
}
