/** The shell's world mode (the mockup's Look / Walk / Design switch): one value, read by the HUD and by the stage's rig. */
import { createContext } from 'react';
import type { AgentWorldCopy } from './agentWorldTypes';

export const WORLD_MODES = ['look', 'walk', 'design'] as const;
export type WorldMode = (typeof WORLD_MODES)[number];

export interface WorldModeValue {
    mode: WorldMode;
    setMode(next: WorldMode): void;
}

/** The default keeps every host that does not mount the world shell in Look. */
export const WorldModeContext = createContext<WorldModeValue>({ mode: 'look', setMode: () => {} });

export interface ModeButton {
    id: WorldMode;
    labelKey: keyof AgentWorldCopy;
    hintKey: keyof AgentWorldCopy;
    path: string;
    circle?: readonly [number, number, number];
}

/** The switch's buttons, in the mockup's order. Adding a mode is one entry here and its copy. */
export const MODE_BUTTONS: readonly ModeButton[] = [
    { id: 'look', labelKey: 'modeLook', hintKey: 'modeLookHint', path: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z', circle: [12, 12, 3] },
    { id: 'walk', labelKey: 'modeWalk', hintKey: 'modeWalkHint', path: 'M9 20l3-7 3 3v4M8 11l4-3 3 2 3 1', circle: [13, 4, 2] },
    { id: 'design', labelKey: 'modeDesign', hintKey: 'modeDesignHint', path: 'M4 20h16M6 16V9h12v7M9 9V6h6v3' },
];
