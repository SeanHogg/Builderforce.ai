/**
 * Daily AI Brief ranking - pure functions, no I/O.
 *
 *   score = relevance*2 + novelty + maturityWeight + evidenceWeight
 *
 * `selectIssueItems` takes the top `ISSUE_ITEM_LIMIT` with at most `PER_CATEGORY_LIMIT` per category,
 * only from items discovered within the last `ISSUE_WINDOW_HOURS` (the brief reports what is NEW). Every
 * recommendable item ranks before every neutral fallback ('general') item, so a general item can never lead the
 * issue; general items only fill the slots the radar areas leave.
 */
import { isTopicalCategory, type EvidenceLevel, type MaturityLevel } from '@builderforce/ai-brief-contract';
import type { StoredItem } from './briefPorts';

export const ISSUE_ITEM_LIMIT = 12;
export const PER_CATEGORY_LIMIT = 3;
export const ISSUE_WINDOW_HOURS = 36;
/** Fewer recommendable items than this (neutral 'general' items do not count) and there is no issue that day. */
export const MIN_ISSUE_ITEMS = 3;

/** How many items count toward `MIN_ISSUE_ITEMS`: the recommendable ones only. */
export const countsTowardIssue = (items: readonly StoredItem[]): number =>
  items.filter((item) => isTopicalCategory(item.category)).length;

const MATURITY_WEIGHT: Record<MaturityLevel, number> = { research: 0, prototype: 1, beta: 2, production: 3 };
const EVIDENCE_WEIGHT: Record<EvidenceLevel, number> = { unknown: 0, claim: 1, verified: 3 };

export function scoreItem(item: { relevance: number; novelty: number; maturity: MaturityLevel; evidence: EvidenceLevel }): number {
  return item.relevance * 2 + item.novelty + MATURITY_WEIGHT[item.maturity] + EVIDENCE_WEIGHT[item.evidence];
}

/**
 * Recommendable items before general ones; then highest score first; ties go to the newer discovery, then to the
 * id so the order is total and stable.
 */
function byRank(a: StoredItem, b: StoredItem): number {
  return (
    Number(isTopicalCategory(b.category)) - Number(isTopicalCategory(a.category)) ||
    b.score - a.score ||
    Date.parse(b.discoveredAt) - Date.parse(a.discoveredAt) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

export function selectIssueItems(items: readonly StoredItem[], now: Date): StoredItem[] {
  const cutoff = now.getTime() - ISSUE_WINDOW_HOURS * 3_600_000;
  const perCategory = new Map<string, number>();
  const picked: StoredItem[] = [];
  for (const item of items.filter((candidate) => Date.parse(candidate.discoveredAt) >= cutoff).sort(byRank)) {
    if (picked.length >= ISSUE_ITEM_LIMIT) break;
    const used = perCategory.get(item.category) ?? 0;
    if (used >= PER_CATEGORY_LIMIT) continue;
    perCategory.set(item.category, used + 1);
    picked.push(item);
  }
  return picked;
}
