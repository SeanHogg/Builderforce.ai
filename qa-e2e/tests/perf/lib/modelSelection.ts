/**
 * Which catalog models a variant measures. Pure: the rows come from the page's model store.
 */
import { isOneBClass } from './targets';

export interface ModelRow {
  ref: string;
  model: string;
  label: string;
  runtime: string;
  params: number;
  bytes: number;
  recommended: boolean;
  state: 'absent' | 'downloading' | 'ready' | 'unsupported';
  backend?: string;
  reason?: string;
}

/**
 * Pinned refs win (in the order given, only those present); otherwise the usable rows
 * (anything not `unsupported`), ~1B first, then recommended, then smallest download.
 */
export function selectModels(rows: readonly ModelRow[], options: { max: number; pinned?: readonly string[] }): ModelRow[] {
  const usable = rows.filter((row) => row.state !== 'unsupported');
  const pinned = (options.pinned ?? []).filter((ref) => rows.some((row) => row.ref === ref));
  if (pinned.length > 0) return pinned.map((ref) => rows.find((row) => row.ref === ref)!).slice(0, options.max);
  const rank = (row: ModelRow): number => (isOneBClass(row.params) ? 0 : 2) + (row.recommended ? 0 : 1);
  return [...usable].sort((a, b) => rank(a) - rank(b) || a.bytes - b.bytes).slice(0, options.max);
}

/** Why a variant has nothing to measure, from its rows. Never an invented number. */
export function noModelReason(rows: readonly ModelRow[]): string {
  if (rows.length === 0) return 'the engine lists no models on this browser';
  const reasons = [...new Set(rows.map((row) => row.reason).filter(Boolean))];
  return `no usable model (${reasons.length > 0 ? reasons.join(', ') : 'all rows unsupported'})`;
}
