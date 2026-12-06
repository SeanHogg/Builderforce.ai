/**
 * THE `/pricing?upgrade=` link — every Upgrade button builds its href here, so the query shape
 * lives in one place. `plan` is the plan to open the pricing page on; omit it for the plain page.
 */
export type UpgradeHrefPlan = 'pro' | 'teams';

export function upgradeHref(plan?: UpgradeHrefPlan | null): string {
  return plan === 'pro' || plan === 'teams' ? `/pricing?upgrade=${plan}` : '/pricing';
}
