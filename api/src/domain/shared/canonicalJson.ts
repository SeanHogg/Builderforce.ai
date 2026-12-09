/**
 * JSON text with object keys sorted, for comparing two values that may differ only in key order (a
 * payload read back from `jsonb` against the one a device wrote). Primitives are written by
 * `JSON.stringify`, so `1` and `"1"` differ, and every string is quoted and escaped, so
 * `{"a":"b,c:d"}` and `{"a":"b","c":"d"}` can never read alike.
 *
 * Deliberately NOT `stableStringify`: stored `payloadHash` values are taken over that one's exact text,
 * so it must not change.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'object' && typeof (value as { toJSON?: unknown }).toJSON === 'function') {
    return canonicalJson((value as { toJSON: () => unknown }).toJSON());
  }
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, child]) => child !== undefined && typeof child !== 'function')
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
