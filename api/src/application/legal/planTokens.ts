/**
 * Legal render tokens: `{{plan.<tier>.<limitKey>}}` in a legal document's Markdown is replaced,
 * at READ time, by that plan's value from the pricing contract. The figures in the Terms are
 * therefore never typed: a plan-limit change changes the page without publishing a new version.
 *
 * ONE pure function. A token that names no tier or no limit is left exactly as written (visible
 * to the editor, never silently blanked in legal text). A value is stated with its unit so a
 * sentence reads the same whatever the number: bytes as MB/GB, days as "N days", credits and
 * counts grouped, `-1` as "unlimited", a flag as "included" / "not included".
 */
import { formatStorageBytes } from '../../infrastructure/email/storageCapEmailTemplates';
import type { PricingContract, PricingContractLimit } from '../pricing/pricingContract';

const TOKEN = /\{\{\s*plan\.([a-z]+)\.([A-Za-z0-9]+)\s*\}\}/g;

/** One limit as legal prose. */
export function formatLimitValue(limit: Pick<PricingContractLimit, 'value' | 'unit'>): string {
  if (typeof limit.value === 'boolean') return limit.value ? 'included' : 'not included';
  if (limit.value < 0) return 'unlimited';
  if (limit.unit === 'bytes') return formatStorageBytes(limit.value);
  if (limit.unit === 'days') return `${limit.value} ${limit.value === 1 ? 'day' : 'days'}`;
  return limit.value.toLocaleString('en-US');
}

export function renderPlanTokens(markdown: string, contract: Pick<PricingContract, 'plans'>): string {
  if (!markdown.includes('{{')) return markdown;
  return markdown.replace(TOKEN, (token, tier: string, key: string) => {
    const limit = contract.plans.find((plan) => plan.tier === tier)?.limits.find((row) => row.key === key);
    return limit ? formatLimitValue(limit) : token;
  });
}
