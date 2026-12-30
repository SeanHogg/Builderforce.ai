/**
 * Pure formatting for an on-device model row — what the row SAYS, separated from how it
 * renders so the copy rules are testable and shared by every host's list.
 *
 * Numbers go through `Intl` with the host's locale (undefined = the runtime's). A download
 * size is a byte count, so it reads through the one shared byte formatter ("1.2 GB").
 */
import { formatBytes } from '@builderforce/format-bytes';
import { BUILT_IN_REQUIREMENT_KEY, type LocalModelRow } from '@seanhogg/builderforce-brain-embedded';
import { fill } from '../spend/format';
import { LOCAL_BACKEND_LABEL, LOCAL_UNSUPPORTED_LABEL, type LocalModelLabels } from './labels';

/** A parameter count in compact notation ("8.2B"). */
export function formatParams(params: number, locale?: string): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(params);
}

/** A context window in the "32K" form model cards use. */
export function formatContextTokens(tokens: number): string {
  return `${Math.round(tokens / 1024)}K`;
}

/** The browser's own model: the browser owns its bytes, size and removal (PRD 42 · A2). */
export const isBuiltInRow = (row: Pick<LocalModelRow, 'source'>): boolean => row.source.kind === 'browser';

/** The download action's text: a sized download, or the built-in model's plain "Download". */
export function downloadActionLabel(row: LocalModelRow, labels: LocalModelLabels): string {
  return isBuiltInRow(row)
    ? labels.localDownloadBuiltIn
    : fill(labels.localDownload, { size: formatBytes(row.bytes) });
}

/** The secondary line of a row: params · context window — or, for the built-in model
 *  (no parameter count), the browser's stated hardware requirement. */
export function localModelMeta(row: LocalModelRow, labels: LocalModelLabels, locale?: string): string {
  if (isBuiltInRow(row)) return labels[BUILT_IN_REQUIREMENT_KEY];
  return [formatParams(row.params, locale), fill(labels.localContext, { tokens: formatContextTokens(row.contextTokens) })].join(' · ');
}

/** Why an unsupported row cannot run, in the host's words. */
export function unsupportedReason(row: LocalModelRow, labels: LocalModelLabels): string {
  return labels[LOCAL_UNSUPPORTED_LABEL[row.reason ?? 'engine_unavailable']];
}

/** Download progress as a whole percentage, clamped. */
export function progressPercent(row: LocalModelRow): number {
  return Math.max(0, Math.min(100, Math.round((row.progress ?? 0) * 100)));
}

/**
 * Where a row runs on this device ("GPU" / "CPU"), for a model that has a choice — one
 * whose catalog row declares a CPU fallback (`requires.cpu`: the `bfi` Bonsai rows).
 * WebGPU-only rows carry no badge; saying "GPU" on every WebLLM row would be noise.
 */
export function backendBadge(row: LocalModelRow, labels: LocalModelLabels): string | null {
  if (!row.requires.cpu || !row.backend || row.state === 'unsupported') return null;
  return labels[LOCAL_BACKEND_LABEL[row.backend]];
}

/** What a row larger than this device's memory says of it: it runs from disk, or that is not known before the download. */
export function diskBadge(row: LocalModelRow, labels: LocalModelLabels): string | null {
  if (!row.readsFromDisk || row.state === 'unsupported') return null;
  return row.readsFromDisk === 'unknown' ? labels.localMayNotRun : labels.localReadsFromDisk;
}
