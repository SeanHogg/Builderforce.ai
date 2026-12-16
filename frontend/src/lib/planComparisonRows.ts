import { byteSize, type ByteSizeUnit } from '@builderforce/format-bytes';
import type { PlanTier } from '@builderforce/spend-contract';
import { limitOf, type PricingContractPlan, type PricingCreditExamples } from './pricingContract';

/**
 * Which `PlanLimits` fields the pricing comparison shows, and how each renders.
 * This is the one table the page reads: adding a row is a line here plus a
 * `pricing.limit.<key>` label in the catalogs. No number appears in it; every
 * value comes from the `GET /api/pricing` contract.
 */
export type LimitRowKind = 'credits' | 'minutes' | 'bytes' | 'days' | 'count' | 'perFiveHours' | 'flag';

export interface LimitRowDef {
  /** A `PlanLimits` field name; the catalog label is `pricing.limit.<key>`. */
  key: string;
  kind: LimitRowKind;
  /** The limit is per seat, so the cell says so. */
  perSeat?: boolean;
  /** What a zero reads as: Auto-only access (credits) or "not included". */
  zero?: 'autoOnly' | 'notIncluded';
}

export const LIMIT_ROWS: readonly LimitRowDef[] = [
  { key: 'aiCreditsMonthlyPerSeat', kind: 'credits', perSeat: true, zero: 'autoOnly' },
  { key: 'containerMinutesMonthlyPerSeat', kind: 'minutes', perSeat: true, zero: 'notIncluded' },
  { key: 'dataStorageBytesPerSeat', kind: 'bytes', perSeat: true },
  { key: 'historyRetentionDays', kind: 'days' },
  { key: 'cloudRunsMonthly', kind: 'count' },
  { key: 'autoRequestsPer5Hours', kind: 'perFiveHours' },
  { key: 'maxAgentHosts', kind: 'count', zero: 'notIncluded' },
  { key: 'maxProjects', kind: 'count' },
  { key: 'approvalWorkflows', kind: 'flag' },
  { key: 'fleetMesh', kind: 'flag' },
  { key: 'fullTelemetry', kind: 'flag' },
  { key: 'customAgentRoles', kind: 'flag' },
  { key: 'teamApprovalInbox', kind: 'flag' },
  { key: 'seatCostControls', kind: 'flag' },
];

/**
 * Chat, image and video are not separate allowances any more: they all draw the
 * one AI-credit wallet. These rows restate them as credits. The credit cost of
 * one image or clip is shown by the product before a run starts, not typed here.
 */
export const CREDIT_DRAW_ROWS = ['aiTokens', 'aiImages', 'aiVideo'] as const;
export type CreditDrawRowId = (typeof CREDIT_DRAW_ROWS)[number];

const CREDITS_KEY = 'aiCreditsMonthlyPerSeat';

export type EquivalentKind = 'chatTurns' | 'images' | 'videoSeconds';

/** Which credit-draw row shows which example, and which contract cost divides the grant. */
const EQUIVALENT: Record<CreditDrawRowId, { kind: EquivalentKind; cost: keyof PricingCreditExamples }> = {
  aiTokens: { kind: 'chatTurns', cost: 'typicalChatTurnCredits' },
  aiImages: { kind: 'images', cost: 'imageCredits' },
  aiVideo: { kind: 'videoSeconds', cost: 'videoSecondCredits' },
};

export type BytesUnit = 'byte' | 'kilobyte' | 'megabyte' | 'gigabyte' | 'terabyte';

export type ComparisonCell =
  | { type: 'unlimited' }
  | { type: 'autoOnly' }
  | { type: 'notIncluded' }
  | { type: 'yes' }
  | { type: 'no' }
  | { type: 'missing' }
  | { type: 'drawsCredits' }
  | { type: 'packOnly' }
  | { type: 'equivalent'; kind: EquivalentKind; count: number; perSeat: boolean }
  | { type: 'credits' | 'minutes' | 'days' | 'count' | 'perFiveHours'; count: number; perSeat: boolean }
  | { type: 'bytes'; count: number; unit: BytesUnit; perSeat: boolean };

export interface ComparisonRow {
  /** Row id: a `PlanLimits` key or a credit-draw row id. */
  id: string;
  /** Catalog key under `pricing`, e.g. `limit.dataStorageBytesPerSeat`. */
  labelKey: string;
  cells: Partial<Record<PlanTier, ComparisonCell>>;
}

/** The Intl unit name of each shared byte unit, so the cell is worded in the reader's locale. */
const INTL_UNIT: Record<ByteSizeUnit, BytesUnit> = { B: 'byte', KB: 'kilobyte', MB: 'megabyte', GB: 'gigabyte', TB: 'terabyte' };

/** The shared byte rule (1024 steps, one decimal from KB up), as a number and an Intl unit. */
export function bytesDisplay(bytes: number): { count: number; unit: BytesUnit } {
  // `byteSize`, not `byteSizeIn`: Intl words the unit from a number, so this needs the pair, not a string.
  const { value, unit } = byteSize(bytes);
  return { count: Number(value), unit: INTL_UNIT[unit] };
}

function resolveLimitCell(def: LimitRowDef, plan: PricingContractPlan): ComparisonCell {
  const limit = limitOf(plan, def.key);
  if (!limit) return { type: 'missing' };
  if (def.kind === 'flag') return { type: limit.value === true ? 'yes' : 'no' };
  if (typeof limit.value !== 'number') return { type: 'missing' };
  if (limit.value < 0) return { type: 'unlimited' };
  if (limit.value === 0 && def.zero) return { type: def.zero };
  const perSeat = def.perSeat === true;
  if (def.kind === 'bytes') return { type: 'bytes', ...bytesDisplay(limit.value), perSeat };
  return { type: def.kind, count: limit.value, perSeat };
}

function resolveDrawCell(id: CreditDrawRowId, plan: PricingContractPlan, examples?: PricingCreditExamples): ComparisonCell {
  const credits = limitOf(plan, CREDITS_KEY);
  if (!credits || typeof credits.value !== 'number') return { type: 'missing' };
  if (credits.value < 0) return { type: 'unlimited' };
  if (credits.value !== 0) {
    const { kind, cost } = EQUIVALENT[id];
    const unitCost = examples?.[cost];
    // Plan credits divided by the contract's cost of one example; no cost, no claim.
    return unitCost && unitCost > 0
      ? { type: 'equivalent', kind, count: Math.floor(credits.value / unitCost), perSeat: true }
      : { type: 'drawsCredits' };
  }
  // No credits included: chat still runs on Auto; media needs a pack.
  return { type: id === 'aiTokens' ? 'autoOnly' : 'packOnly' };
}

/**
 * The comparison rows for the plans in a contract. A row no plan carries is
 * dropped, so a limit the API retires disappears without a front-end edit.
 */
export function buildComparisonRows(plans: readonly PricingContractPlan[], examples?: PricingCreditExamples): ComparisonRow[] {
  const fromLimits = LIMIT_ROWS
    .filter((def) => plans.some((plan) => limitOf(plan, def.key) !== undefined))
    .map<ComparisonRow>((def) => ({
      id: def.key,
      labelKey: `limit.${def.key}`,
      cells: Object.fromEntries(plans.map((plan) => [plan.tier, resolveLimitCell(def, plan)])),
    }));

  const hasCredits = plans.some((plan) => limitOf(plan, CREDITS_KEY) !== undefined);
  const draws = hasCredits
    ? CREDIT_DRAW_ROWS.map<ComparisonRow>((id) => ({
      id,
      labelKey: `limit.${id}`,
      cells: Object.fromEntries(plans.map((plan) => [plan.tier, resolveDrawCell(id, plan, examples)])),
    }))
    : [];

  // Credits first, then the credit-draw restatements, then the remaining limits.
  const [credits, ...rest] = fromLimits;
  return credits && credits.id === CREDITS_KEY ? [credits, ...draws, ...rest] : [...draws, ...fromLimits];
}
