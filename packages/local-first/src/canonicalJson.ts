/**
 * THE canonical JSON of the repo: object keys sorted at every depth, for comparing two values that
 * may differ only in key order (a payload read back from `jsonb` against the one a device wrote), or
 * for hashing a row so equal rows digest equally. Primitives are written by `JSON.stringify`, so `1`
 * and `"1"` differ, and every string is quoted and escaped, so `{"a":"b,c:d"}` and
 * `{"a":"b","c":"d"}` can never read alike.
 *
 * The default output is the exact text the api's former `domain/shared/canonicalJson` wrote: stored
 * `payloadHash` values are taken over it, so it must not change. Deliberately NOT `stableStringify`.
 *
 * `legacyAudit: true` reproduces the former governance `mutationAudit.canonicalJson` byte for byte:
 * a `JSON.stringify` replacer that rebuilds each object with `Object.fromEntries` over sorted
 * entries. The JS engine orders integer-like keys (`"2"`, `"10"`) ascending numerically ahead of
 * every other key whatever order they were inserted in, so there `{"2":..,"10":..}` precedes
 * `{"10":..,"2":..}` where the default string sort puts `"10"` first. The `before` / `after` digests
 * already stored in `activity_log` were taken over that text, so the audit writer keeps it.
 */
export interface CanonicalJsonOptions {
  /** Reproduce the governance audit digest's historical key order (see above). Default `false`. */
  legacyAudit?: boolean;
}

const byKey = ([a]: [string, unknown], [b]: [string, unknown]): number => (a < b ? -1 : a > b ? 1 : 0);

function legacyAuditJson(value: unknown): string {
  return (
    JSON.stringify(value, (_key, child: unknown) => {
      if (child instanceof Date) return child.toISOString();
      if (child && typeof child === 'object' && !Array.isArray(child)) {
        return Object.fromEntries(Object.entries(child as Record<string, unknown>).sort(byKey));
      }
      return child;
    }) ?? 'null'
  );
}

function defaultCanonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'object' && typeof (value as { toJSON?: unknown }).toJSON === 'function') {
    return defaultCanonicalJson((value as { toJSON: () => unknown }).toJSON());
  }
  if (Array.isArray(value)) return `[${value.map((item) => defaultCanonicalJson(item)).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, child]) => child !== undefined && typeof child !== 'function')
      .sort(byKey);
    return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${defaultCanonicalJson(child)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function canonicalJson(value: unknown, options: CanonicalJsonOptions = {}): string {
  return options.legacyAudit ? legacyAuditJson(value) : defaultCanonicalJson(value);
}
