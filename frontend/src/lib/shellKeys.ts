import { ARC_STAGES, type ArcStage } from './navGroups';

/** The shell's shortcuts, named once: what answers them, what is announced on a row and what Help lists read them here. */

/** With Ctrl or Cmd: the search palette, and the full menu. */
export const SEARCH_KEY = 'K';
/** On its own, over the World: its search (`useWorldKeys`). */
export const WORLD_SEARCH_KEY = '/';
export const MENU_CHORD_KEY = 'B';
/** On their own: the full menu. `[` is the older one; over the World it folds the World's own panel instead. */
export const MENU_KEY = 'M';
export const MENU_BARE_KEYS: readonly string[] = [MENU_KEY.toLowerCase(), '['];

/** On their own, as the menu lists them from the top: World, its five towns, the account. */
export const WORLD_KEY = '0';
export const townKey = (stage: ArcStage): string => String(ARC_STAGES.indexOf(stage) + 1);
export const TOWN_KEYS: readonly string[] = ARC_STAGES.map(townKey);
export const ACCOUNT_KEY = String(ARC_STAGES.length + 1);
