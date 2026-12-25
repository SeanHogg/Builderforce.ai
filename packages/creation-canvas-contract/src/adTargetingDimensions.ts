/**
 * Which ad-targeting DIMENSIONS a spec constrains — ONE rule for the API (which refuses a
 * dimension a network cannot place, `application/advertising/adTargeting.ts`) and the web ad-set
 * form (which tells "this audience is everyone" from "this audience is narrow" without a round
 * trip, `frontend/src/lib/adSetsApi.ts`). Both sides keep their own targeting vocabulary; this is
 * the derivation they must agree on.
 */

/** Every dimension a network may or may not support placing. */
export const AD_TARGETING_DIMENSIONS = ['geo', 'age', 'gender', 'interests', 'placements', 'devices'] as const;
export type AdTargetingDimension = typeof AD_TARGETING_DIMENSIONS[number];

/** The fields of a targeting spec that decide which dimensions it constrains (both sides' `AdTargeting` fit it). */
export interface AdTargetingConstraints {
  countries?: readonly unknown[];
  ageMin?: number | null;
  ageMax?: number | null;
  genders?: readonly unknown[];
  interests?: readonly unknown[];
  placements?: readonly unknown[];
  devices?: readonly unknown[];
}

/**
 * Which dimensions this spec actually CONSTRAINS.
 *
 * An absent key or an empty list is not a constraint, so it is not a dimension the network has
 * to support — asking Snapchat for "no device filter" must not be refused for lacking device
 * targeting it was never asked to apply.
 */
export function targetingDimensionsUsed(targeting: AdTargetingConstraints): AdTargetingDimension[] {
  const used: AdTargetingDimension[] = [];
  if (targeting.countries?.length) used.push('geo');
  if (targeting.ageMin != null || targeting.ageMax != null) used.push('age');
  if (targeting.genders?.length) used.push('gender');
  if (targeting.interests?.length) used.push('interests');
  if (targeting.placements?.length) used.push('placements');
  if (targeting.devices?.length) used.push('devices');
  return used;
}

/** True when nothing at all is constrained — the caller asked for everyone. */
export const isUntargeted = (targeting: AdTargetingConstraints): boolean =>
  targetingDimensionsUsed(targeting).length === 0;
