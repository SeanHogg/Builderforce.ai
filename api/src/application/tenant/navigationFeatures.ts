/** Workspace-controlled menu modules: reading and writing the one list the web client also uses. */
import { NAVIGATION_FEATURE_IDS, isNavigationFeatureId, type NavigationFeatureId } from '@builderforce/tenant-role';

export { NAVIGATION_FEATURE_IDS, type NavigationFeatureId };

function parseSettings(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/** Missing/invalid preferences mean every shipped module is enabled. */
export function readNavigationFeatures(raw: string | null | undefined): NavigationFeatureId[] {
  const value = parseSettings(raw).navigationFeatures;
  if (!Array.isArray(value)) return [...NAVIGATION_FEATURE_IDS];
  return NAVIGATION_FEATURE_IDS.filter((id) => value.includes(id));
}

/** Validate a client write without silently accepting misspelled module IDs. */
export function validateNavigationFeatures(value: unknown): NavigationFeatureId[] | null {
  if (!Array.isArray(value) || !value.every(isNavigationFeatureId)) return null;
  const selected = new Set(value);
  return NAVIGATION_FEATURE_IDS.filter((id) => selected.has(id));
}

/** Update only this settings slice and preserve every unrelated tenant setting. */
export function writeNavigationFeatures(
  raw: string | null | undefined,
  enabled: readonly NavigationFeatureId[],
): string {
  const settings = parseSettings(raw);
  settings.navigationFeatures = [...enabled];
  return JSON.stringify(settings);
}
