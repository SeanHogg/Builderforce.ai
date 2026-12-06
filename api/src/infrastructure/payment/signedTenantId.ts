/**
 * The ONE parse-and-verify of a `tenantId` read out of processor-signed metadata.
 *
 * Metadata round-trips through the processor as strings, and a webhook handler
 * turns one into a tenant it is about to credit. A value that is not a positive
 * integer (`'abc'`, `'-5'`, `'1.5'`, `'0'`, `''`) must never become a tenant id, so
 * the parse and the check live together here rather than as ten hand-written
 * `Number(...)` + `Number.isInteger(...) && > 0` pairs that can each drift.
 */

type SignedMetadata = Readonly<Record<string, string | undefined>> | null | undefined;

/**
 * The tenant named by the first of `keys` present in `metadata`, or `null` when none
 * is present or the value is not a positive integer. Keys are tried in order with
 * `??` semantics: a key that is present but forged does NOT fall through to the next
 * one, it yields `null`.
 */
export function signedTenantId(metadata: SignedMetadata, ...keys: string[]): number | null {
  if (!metadata) return null;
  let raw: string | undefined;
  for (const key of keys) {
    raw = metadata[key];
    if (raw !== undefined && raw !== null) break;
  }
  if (raw === undefined || raw === null) return null;
  const tenantId = Number(raw);
  return Number.isInteger(tenantId) && tenantId > 0 ? tenantId : null;
}

/** {@link signedTenantId} shaped for object spread: `{ tenantId }` or `{}`. */
export function signedTenantField(metadata: SignedMetadata, ...keys: string[]): { tenantId?: number } {
  const tenantId = signedTenantId(metadata, ...keys);
  return tenantId === null ? {} : { tenantId };
}
