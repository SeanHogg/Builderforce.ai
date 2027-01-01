import { NAVIGATION_FEATURE_IDS, isNavigationFeatureId, type NavigationFeatureId } from '@builderforce/tenant-role';
import { findActiveGroup, type NavGroup } from './navGroups';

export { NAVIGATION_FEATURE_IDS, isNavigationFeatureId, type NavigationFeatureId };

/** One filter used by the menu, palette and Brain destination catalog. */
export function filterNavigationGroups(
  groups: readonly NavGroup[],
  enabled: ReadonlySet<NavigationFeatureId>,
): NavGroup[] {
  return groups.filter((group) => !isNavigationFeatureId(group.id) || enabled.has(group.id));
}

/** The switch that controls an address, if one does. */
export function navigationFeatureForPath(pathname: string): NavigationFeatureId | undefined {
  const id = findActiveGroup(pathname.split('?')[0] ?? pathname)?.id;
  return isNavigationFeatureId(id) ? id : undefined;
}
