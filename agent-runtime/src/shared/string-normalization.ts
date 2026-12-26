export function normalizeStringEntries(list?: Array<string | number>) {
  return (list ?? []).map((entry) => String(entry).trim()).filter(Boolean);
}

export function normalizeStringEntriesLower(list?: Array<string | number>) {
  return normalizeStringEntries(list).map((entry) => entry.toLowerCase());
}

/** Trimmed non-empty text of every entry of an untrusted array; undefined for a non-array or when none is left. */
export function readStringEntries(value: unknown): string[] | undefined {
  const entries = Array.isArray(value) ? normalizeStringEntries(value) : [];
  return entries.length > 0 ? entries : undefined;
}

/** Trimmed non-empty strings of an untrusted array; other entries are dropped and a non-array is empty. */
export function trimmedStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((entry) => (typeof entry === "string" ? entry.trim() : "")).filter(Boolean);
}

/** Trimmed text of an id that may arrive as a string, number or bigint; "" for anything else. */
export function normalizeIdText(value: unknown): string {
  if (typeof value === "string") {
    return value.trim();
  }
  if (typeof value === "number" || typeof value === "bigint") {
    return String(value).trim();
  }
  return "";
}

/** Text of a string, number or boolean (untrimmed); `fallback` for anything else. */
export function primitiveText(value: unknown, fallback = ""): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return fallback;
}

/** Lowercased dash slug; every run of `disallowed` characters becomes one dash, then `edges` are cut. */
function dashSlug(
  raw: string | null | undefined,
  rules: { prefix?: RegExp; disallowed: RegExp; edges: RegExp },
): string {
  const trimmed = raw?.trim().toLowerCase() ?? "";
  const body = rules.prefix ? trimmed.replace(rules.prefix, "") : trimmed;
  return body.replace(rules.disallowed, "-").replace(/-{2,}/g, "-").replace(rules.edges, "");
}

/** Slug that keeps `#`, `@`, `.`, `_` and `+`. */
export function normalizeHyphenSlug(raw?: string | null) {
  return dashSlug(raw, { disallowed: /[^a-z0-9#@._+-]+/g, edges: /^[-.]+|[-.]+$/g });
}

/** Slug of a name written with a leading `@` or `#`; only letters, digits and dashes remain. */
export function normalizeAtHashSlug(raw?: string | null) {
  return dashSlug(raw, { prefix: /^[@#]+/, disallowed: /[^a-z0-9-]+/g, edges: /^-+|-+$/g });
}
