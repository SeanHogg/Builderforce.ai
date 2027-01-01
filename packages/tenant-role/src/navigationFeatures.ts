/**
 * The menu modules a workspace may switch off, by nav group id. The API validates a
 * save against this list and the web client filters its menu and draws the switches
 * from it: a switch only one side knew made the API refuse the whole save.
 *
 * Core destinations (Canvas, Marketplace, Settings…) are deliberately absent, so a
 * workspace can never hide the controls that turn a module back on.
 */
export const NAVIGATION_FEATURE_IDS = [
  'projects',
  'workforce',
  'insights',
  'growth',
  'quality',
  'reliability',
  'knowledge',
  // Each business seat's domain is independently optional, so a workspace that does
  // not raise money can switch Investors off without losing Finance.
  'finance',
  'revenue',
  'people',
  'hiring',
  'investor',
  'governance',
  'support',
] as const;

export type NavigationFeatureId = (typeof NAVIGATION_FEATURE_IDS)[number];

export function isNavigationFeatureId(value: unknown): value is NavigationFeatureId {
  return typeof value === 'string' && (NAVIGATION_FEATURE_IDS as readonly string[]).includes(value);
}
