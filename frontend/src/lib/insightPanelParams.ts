/**
 * The address parameters the Insights panel owns (`components/insights/panelUrl` reads and writes them).
 * Named here, a leaf, so `lib` can tell the panel's part of an address from the page's.
 */
export const PANEL_PARAM = 'panel';
export const TIME_PARAM = 't';
export const FOLLOW_PARAM = 'follow';

export const INSIGHT_PANEL_PARAMS: readonly string[] = [PANEL_PARAM, TIME_PARAM, FOLLOW_PARAM];
