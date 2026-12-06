/**
 * The consumption-meter registry — every metered resource, declared ONCE.
 *
 * Data only. The api builds `GET /api/consumption` from it (a meter's wire `unit`,
 * its position in the list) and the sidebar usage meter renders from it (how an
 * amount is formatted, which catalog key names the card). Adding a meter is ONE
 * entry here plus its accountant in `api/src/application/consumption/meters.ts`;
 * there is no second union to extend and no switch to teach.
 *
 * Array order IS display order.
 */

/** How an amount is formatted: a bare count (K/M), bytes (KB/MB/GB), minutes, or credits. */
export type MeterUnitKind = 'count' | 'bytes' | 'minutes' | 'credits';

/** The window an allowance resets over. */
export type MeterPeriod = 'daily' | 'monthly';

export interface MeterDefinition {
  /** Stable wire key (`MeterSnapshot.key`). */
  readonly key: string;
  /** The wire noun for what is counted (`MeterSnapshot.unit`). */
  readonly unit: string;
  /** How an amount of this meter is rendered. */
  readonly unitKind: MeterUnitKind;
  /** When the allowance resets. */
  readonly period: MeterPeriod;
  /** Full next-intl path of the meter's display name. */
  readonly labelKey: string;
}

export const METER_REGISTRY = [
  { key: 'ai_credits', unit: 'credits', unitKind: 'credits', period: 'monthly', labelKey: 'usageMeter.meter.ai_credits' },
  { key: 'container_minutes', unit: 'minutes', unitKind: 'minutes', period: 'monthly', labelKey: 'usageMeter.meter.container_minutes' },
  { key: 'cloud_runs', unit: 'runs', unitKind: 'count', period: 'monthly', labelKey: 'usageMeter.meter.cloud_runs' },
  { key: 'ingestion', unit: 'bytes', unitKind: 'bytes', period: 'monthly', labelKey: 'usageMeter.meter.ingestion' },
  // A SNAPSHOT, not a flow: the newest `tenant_storage_usage` measurement against the plan allowance. 'monthly' only because every meter declares a period; it never resets.
  { key: 'data_storage', unit: 'bytes', unitKind: 'bytes', period: 'monthly', labelKey: 'usageMeter.meter.data_storage' },
  { key: 'error_events', unit: 'events', unitKind: 'count', period: 'monthly', labelKey: 'usageMeter.meter.error_events' },
  { key: 'outbound_fetches', unit: 'fetches', unitKind: 'count', period: 'monthly', labelKey: 'usageMeter.meter.outbound_fetches' },
  { key: 'feedback_submissions', unit: 'submissions', unitKind: 'count', period: 'monthly', labelKey: 'usageMeter.meter.feedback_submissions' },
  { key: 'replay_recordings', unit: 'recordings', unitKind: 'count', period: 'monthly', labelKey: 'usageMeter.meter.replay_recordings' },
] as const satisfies readonly MeterDefinition[];

export type MeterKey = (typeof METER_REGISTRY)[number]['key'];
export type MeterUnit = (typeof METER_REGISTRY)[number]['unit'];

/** The wire shape of one meter in `GET /api/consumption`. */
export interface MeterSnapshot {
  key: MeterKey;
  unit: MeterUnit;
  used: number;
  /** Allowance for the meter's period; -1 = unlimited. */
  limit: number;
  unlimited: boolean;
  /** Remaining this period; -1 when unlimited. */
  remaining: number;
  /** 0–100, clamped; 0 when unlimited. */
  percentUsed: number;
  /** Month-to-date daily series (one entry per elapsed UTC day) for a sparkline;
   *  omitted for meters without a daily trend. */
  trend?: number[];
  /** Optional scoped totals beneath this meter (for example ingestion bytes by provider). */
  breakdown?: Array<{ key: string; used: number }>;
}

const BY_KEY: ReadonlyMap<string, MeterDefinition> = new Map(METER_REGISTRY.map((meter) => [meter.key, meter]));

/**
 * The registry entry for a key, or undefined for one this build has never heard of
 * (the api and the app deploy separately, so the server can emit a newer meter).
 */
export function meterDefinition(key: string): MeterDefinition | undefined {
  return BY_KEY.get(key);
}

/** The definition of a key known at compile time — never undefined. */
export function knownMeterDefinition(key: MeterKey): MeterDefinition {
  return BY_KEY.get(key) as MeterDefinition;
}

/** Registry display order; a key outside the registry sorts last, in arrival order. */
export function orderMeters<T extends { key: string }>(meters: readonly T[]): T[] {
  const rank = (key: string): number => {
    const index = METER_REGISTRY.findIndex((meter) => meter.key === key);
    return index < 0 ? METER_REGISTRY.length : index;
  };
  return meters
    .map((meter, arrival) => ({ meter, arrival }))
    .sort((a, b) => rank(a.meter.key) - rank(b.meter.key) || a.arrival - b.arrival)
    .map(({ meter }) => meter);
}
