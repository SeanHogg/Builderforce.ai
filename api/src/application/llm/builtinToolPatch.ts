/**
 * The built-in tool ARGUMENT → WRITE-PAYLOAD primitives.
 *
 * An update tool names the optional fields a model may change and copies each present one
 * into a patch / request body, coerced to its column type. That loop was hand-written in
 * every update tool (`if (a.x != null) patch.x = str(a.x);` × N); this is the one place it
 * lives, and a tool now DECLARES its fields as data.
 *
 * Presence rule (unchanged from the hand-written loops): a field counts as supplied when it
 * is not null/undefined — except a boolean field, which counts only when it IS a boolean, so
 * a stray `"true"` string never flips a flag.
 */

import { idArg } from './builtinToolIds';

type Args = Record<string, unknown>;

/** Coerces one supplied argument to the value written. `key` names the field for error text. */
export type PatchField = (value: unknown, key: string) => unknown;

/** Text field. */
export const patchStr: PatchField = (v) => String(v ?? '');
/** Numeric field. */
export const patchNum: PatchField = (v) => Number(v);
/** Positive-integer id field (throws the same error `idArg` does). */
export const patchId: PatchField = (v, key) => idArg(v, key);
/** Boolean field — applied only when the argument is a real boolean. */
export const PATCH_BOOL = 'bool' as const;

export type PatchSpec = Record<string, PatchField | typeof PATCH_BOOL>;

/** The `base` fields plus every `spec` field that `args` supplies, coerced. */
export function argPatch(args: Args, spec: PatchSpec, base: Args = {}): Args {
  const out: Args = { ...base };
  for (const [key, field] of Object.entries(spec)) {
    const value = args[key];
    if (field === PATCH_BOOL) {
      if (typeof value === 'boolean') out[key] = value;
    } else if (value != null) {
      out[key] = field(value, key);
    }
  }
  return out;
}

/** The standard update stamp every segment-scoped row patch starts from. */
export const touchedPatch = (args: Args, spec: PatchSpec): Args => argPatch(args, spec, { updatedAt: new Date() });

/**
 * A URL path with its query string built from the supplied `args` — `path` alone when none are
 * supplied. Each `spec` field is coerced like {@link argPatch}; the query keeps the spec's order.
 */
export function queryPath(path: string, args: Args, spec: Record<string, PatchField>, fixed: Record<string, string> = {}): string {
  const query = new URLSearchParams(fixed);
  for (const [key, field] of Object.entries(spec)) {
    const value = args[key];
    if (value != null) query.set(key, String(field(value, key)));
  }
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}
