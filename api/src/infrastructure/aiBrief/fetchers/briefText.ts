/** Text normalisation shared by the Daily AI Brief fetchers: titles on one line, summaries capped like `parseFeed`'s. */
import { stripControlChars } from '../../../application/aiBrief/controlChars';
import { SUMMARY_MAX_CHARS } from '../../../application/workflow/rssFeed';

/** One trimmed line, with NUL and the other C0 control characters removed (`stripControlChars`). */
export function oneLine(text: string | null | undefined): string {
  return stripControlChars(text ?? '').replace(/\s+/g, ' ').trim();
}

/** Collapse whitespace and cap at the feed-summary limit, ending in an ellipsis when cut. */
export function clipSummary(text: string | null | undefined): string {
  const flat = oneLine(text);
  return flat.length > SUMMARY_MAX_CHARS ? `${flat.slice(0, SUMMARY_MAX_CHARS - 1).trimEnd()}…` : flat;
}

/** An ISO string from a date-ish value, or null when it does not parse. */
export function isoOrNull(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const time = typeof value === 'number' ? value : Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}
