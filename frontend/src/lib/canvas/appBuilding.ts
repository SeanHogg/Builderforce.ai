/** The installed apps as buildings of Reach Town: what they are named by on the ground, and how many of them stand. Pure. */

/** What an installed app's building is named by, before the app's id. */
export const APP_BUILDING = 'app:';

/** A town has room for so many lots: the menu lists every app. */
export const MOST_APP_BUILDINGS = 8;

export const appBuildingId = (appId: string): string => `${APP_BUILDING}${appId}`;
