/**
 * The merged log view's rules: a bounded buffer, the service / source / text filters, and the match split a
 * highlighter renders without injecting markup. Pure.
 */
import { filterLogLines } from '@seanhogg/builderforce-webcontainers-core/app/view';
import type { RunLogLine } from '@/lib/runTarget/runTarget';

/** Lines the merged view keeps; older ones fall off the front. */
export const LOG_CAP = 1000;

export type LogSourceFilter = 'all' | 'output' | 'runtime';

/** The source filter's choices, in the order the Logs tab offers them (`environments.logs.source_<id>`). */
export const LOG_SOURCES: readonly LogSourceFilter[] = ['all', 'output', 'runtime'];

export interface LogFilter {
  /** A service id, or `all` for the merged stream. */
  service: string;
  source: LogSourceFilter;
  query: string;
}

export const ALL_SERVICES = 'all';

export const DEFAULT_LOG_FILTER: LogFilter = { service: ALL_SERVICES, source: 'all', query: '' };

export const isRuntimeLine = (line: RunLogLine): boolean => line.source === 'runtime';

/** `lines` with `added` appended, the oldest dropped past `cap`. */
export function appendLogLines(lines: readonly RunLogLine[], added: readonly RunLogLine[], cap: number = LOG_CAP): RunLogLine[] {
  const next = [...lines, ...added];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

/** A bounded tail of a log stream and how many older lines fell off its front over the stream's life. */
export interface LogBuffer {
  lines: RunLogLine[];
  dropped: number;
}

export const EMPTY_LOG_BUFFER: LogBuffer = { lines: [], dropped: 0 };

/** `buffer` with `added` appended; whatever {@link appendLogLines} drops past `cap` is counted, not lost silently. */
export function appendToLogBuffer(buffer: LogBuffer, added: readonly RunLogLine[], cap: number = LOG_CAP): LogBuffer {
  const lines = appendLogLines(buffer.lines, added, cap);
  return { lines, dropped: buffer.dropped + (buffer.lines.length + added.length - lines.length) };
}

/**
 * A React key per line of the UNFILTERED buffer: `serviceId:at:n`, `n` counting earlier lines with the same service
 * and instant. It belongs to the line, so it does not change when a filter shows or hides its neighbours.
 */
export function logLineKeys(lines: readonly RunLogLine[]): Map<RunLogLine, string> {
  const seen = new Map<string, number>();
  const keys = new Map<RunLogLine, string>();
  for (const line of lines) {
    const base = `${line.serviceId}:${line.at}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    keys.set(line, `${base}:${n}`);
  }
  return keys;
}

/**
 * The lines that pass the filter. The service / source / text rules are the runtime's own (`filterLogLines`, shared
 * with the launcher page); only what is the panel's remains here: a run's `RunLogLine` has no `output` source (absent
 * means the service's own output), and the text search also matches the service id.
 */
export function filterLogs(lines: readonly RunLogLine[], filter: LogFilter): RunLogLine[] {
  const entries = lines.map((line) => ({ line, serviceId: line.serviceId, source: isRuntimeLine(line) ? 'runtime' : 'output', text: line.text }));
  const base = filterLogLines(entries, {
    service: filter.service === ALL_SERVICES ? null : filter.service,
    source: filter.source === 'all' ? null : filter.source,
  });
  const query = filter.query.trim().toLowerCase();
  if (!query) return base.map((entry) => entry.line);
  const byText = new Set(filterLogLines(base, { text: query }));
  return base.filter((entry) => byText.has(entry) || entry.serviceId.toLowerCase().includes(query)).map((entry) => entry.line);
}

/** `text` cut into runs, the runs that match `query` (case-insensitive) flagged. No query: one unmatched run. */
export function splitMatches(text: string, query: string): Array<{ text: string; match: boolean }> {
  const needle = query.trim().toLowerCase();
  if (!needle) return [{ text, match: false }];
  const haystack = text.toLowerCase();
  const runs: Array<{ text: string; match: boolean }> = [];
  let cursor = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, cursor)) {
    if (at > cursor) runs.push({ text: text.slice(cursor, at), match: false });
    runs.push({ text: text.slice(at, at + needle.length), match: true });
    cursor = at + needle.length;
  }
  if (cursor < text.length) runs.push({ text: text.slice(cursor), match: false });
  return runs.length > 0 ? runs : [{ text, match: false }];
}
