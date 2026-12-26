import { LEGACY_MANIFEST_KEYS, MANIFEST_KEY } from "../compat/legacy-names.js";

/**
 * Reads the non-empty entry list a package.json declares under the builderforce key,
 * falling back to the legacy keys. Throws when the list is missing or empty.
 */
export function readManifestEntryList(manifest: object, field: "hooks" | "extensions"): string[] {
  const record = manifest as Record<string, Record<string, unknown> | undefined>;
  const meta =
    record[MANIFEST_KEY] ?? LEGACY_MANIFEST_KEYS.map((key) => record[key]).find(Boolean);
  const entries = meta?.[field];
  if (!Array.isArray(entries)) {
    throw new Error(`package.json missing builderforce.${field}`);
  }
  const list = entries
    .map((entry: unknown) => (typeof entry === "string" ? entry.trim() : ""))
    .filter(Boolean);
  if (list.length === 0) {
    throw new Error(`package.json builderforce.${field} is empty`);
  }
  return list;
}
