/** The shell's world mode (the mockup's Look / Walk / Design switch): one value, read by the HUD and by the stage's rig. */
import { createContext } from 'react';
import type { IconName } from '@builderforce/design-system/react';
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
    icon: IconName;
}

/** The switch's buttons, in the mockup's order. Adding a mode is one entry here and its copy. */
export const MODE_BUTTONS: readonly ModeButton[] = [
    { id: 'look', labelKey: 'modeLook', hintKey: 'modeLookHint', icon: 'eye' },
    { id: 'walk', labelKey: 'modeWalk', hintKey: 'modeWalkHint', icon: 'walk' },
    { id: 'design', labelKey: 'modeDesign', hintKey: 'modeDesignHint', icon: 'design-desk' },
];
