/**
 * The raw JSON appendix and the ONE implementation of "make a payload fit".
 *
 * A report carries its payload as JSON so it can be re-parsed without anyone re-deriving
 * it from prose. The payload may not fit, and a half-cut JSON object is useless to the
 * only reader it exists for — so a payload that is too big LOSES WHOLE FIELDS (and says
 * which) rather than being trimmed. Two reducers share this module:
 *
 *  - {@link jsonAppendix}: pretty JSON with a caller-supplied `compact()` copy, swapped in
 *    when the WHOLE report would pass {@link REPORT_BUDGET_CHARS};
 *  - {@link fitJson}: one-line JSON that drops dotted paths in a stated order, naming them
 *    in `_elided`, then falls back to ordered skeletons.
 */

/**
 * Total size a report aims to stay under, in characters.
 *
 * When a report would exceed it, the appended raw JSON drops its unbounded array(s) —
 * already rendered (collapsed and windowed) above. Every computed block survives, so the
 * JSON stays re-parseable and the whole diagnosis still fits in a paste. 50 000 is the
 * smallest limit these reports actually meet in practice, so the budget sits below it
 * with room for the JSON that replaces the elided rows.
 */
export const REPORT_BUDGET_CHARS = 45_000;

/**
 * The raw JSON appendix.
 *
 * Dropped to `compact()` whenever keeping the full payload would push the WHOLE report
 * past {@link REPORT_BUDGET_CHARS}: the size that matters is the total, not the prose,
 * since it is the total that gets truncated. `compact` is a thunk so the (potentially
 * large) reduced copy is only built when it is actually needed.
 */
export function jsonAppendix(
  bodyChars: number,
  payload: unknown,
  opts: { compact: () => unknown; note: string },
): string[] {
  const full = JSON.stringify(payload, null, 2);
  if (bodyChars + full.length <= REPORT_BUDGET_CHARS) return ['-- Raw payload (JSON) --', full];
  return ['-- Raw payload (JSON) --', opts.note, JSON.stringify(opts.compact(), null, 2)];
}

/** A copy of `value` with the dotted path removed, or null when the path is absent. */
export function withoutPath<T extends object>(value: T, path: string): T | null {
  const [head, ...rest] = path.split('.');
  if (head === undefined || !(head in value)) return null;
  const record = value as Record<string, unknown>;
  if (rest.length === 0) {
    const { [head]: _dropped, ...kept } = record;
    return kept as T;
  }
  const child = record[head];
  if (!child || typeof child !== 'object') return null;
  const next = withoutPath(child as object, rest.join('.'));
  return next ? ({ ...record, [head]: next } as T) : null;
}

export interface FitJsonOptions {
  /** Ceiling for the one-line JSON. */
  maxChars: number;
  /** Dotted paths dropped, lowest value first, until the JSON fits. */
  elisionOrder: readonly string[];
  /**
   * Reduced stand-ins tried, in order, once every listed path is gone and the payload is
   * STILL too big. Each is a thunk (built only when reached); the last is returned even if
   * it too exceeds the ceiling, so the output always parses.
   */
  fallbacks?: ReadonlyArray<() => unknown>;
}

/**
 * One-line JSON of `payload`; when it exceeds `maxChars`, drops the fields in
 * `elisionOrder` and names them in a top-level `_elided` array. If it is STILL over after
 * every listed field is gone, the `fallbacks` are tried in order.
 *
 * The output may therefore carry an extra top-level `_elided` key the payload type does
 * not declare; a consumer must tolerate it, and must not assume an elided field is present.
 */
export function fitJson<T extends object>(payload: T, opts: FitJsonOptions): string {
  let json = JSON.stringify(payload);
  if (json.length <= opts.maxChars) return json;
  let current = payload;
  const elided: string[] = [];
  for (const path of opts.elisionOrder) {
    const next = withoutPath(current, path);
    if (!next) continue;
    current = next;
    elided.push(path);
    json = JSON.stringify({ ...current, _elided: elided });
    if (json.length <= opts.maxChars) return json;
  }
  const fallbacks = opts.fallbacks ?? [];
  let last = json;
  for (const build of fallbacks) {
    last = JSON.stringify(build());
    if (last.length <= opts.maxChars) return last;
  }
  return fallbacks.length ? last : json;
}
