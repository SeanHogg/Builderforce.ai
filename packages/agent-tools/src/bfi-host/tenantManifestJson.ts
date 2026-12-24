/**
 * A tenant sidecar's JSON TEXT held to what bfi's reader takes (builderforce-inference
 * `manifest.rs`, `serde_json::from_slice`), so the two readers of one `manifest.json` refuse the
 * same bytes, not only the same parsed fields. `JSON.parse` over a lenient decode accepts what
 * serde_json refuses:
 *  - invalid UTF-8 (`readFileSync(…, 'utf8')` turns it into U+FFFD) and a leading byte-order mark
 *    (a lenient decoder drops it) — {@link parseManifestBytes};
 *  - a lone UTF-16 surrogate escape (`\ud800`) in any string or key, nesting deeper than
 *    serde_json's recursion limit, and a number that overflows to infinity (`1e400`), even in a
 *    field neither reader uses — {@link manifestJsonProblem}.
 * The cases are the shared golden fixture's `manifests.validText` / `invalidText`.
 */
import { hasLoneSurrogate } from '@builderforce/model-artifact';

/**
 * The deepest a manifest may nest, counting the top-level object as 1: serde_json's recursion
 * limit is 128, and it refuses the container that reaches it, so 127 levels parse and 128 do not.
 */
export const MAX_MANIFEST_JSON_DEPTH = 127;

/** Strict UTF-8: an invalid byte throws (never U+FFFD), and a BOM is kept, so `JSON.parse` refuses it as serde_json does. */
const STRICT_UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** Parse a sidecar's bytes as bfi does: strict UTF-8, then JSON. Throws on either failure. */
export function parseManifestBytes(bytes: Uint8Array): unknown {
    return JSON.parse(STRICT_UTF8.decode(bytes));
}

/**
 * Why the parsed sidecar `value` holds what serde_json refuses, or undefined: a lone surrogate in a
 * string or key, nesting past {@link MAX_MANIFEST_JSON_DEPTH}, or a number that is not finite.
 */
export function manifestJsonProblem(value: unknown): string | undefined {
    return jsonProblemAt(value, 1);
}

function jsonProblemAt(value: unknown, depth: number): string | undefined {
    if (typeof value === 'number') return Number.isFinite(value) ? undefined : `holds a number that is not finite (${value})`;
    if (typeof value === 'string') return hasLoneSurrogate(value) ? 'holds a string with a lone UTF-16 surrogate' : undefined;
    if (value === null || typeof value !== 'object') return undefined;
    if (depth > MAX_MANIFEST_JSON_DEPTH) return `nests deeper than ${MAX_MANIFEST_JSON_DEPTH} levels`;
    const entries: Array<[string | undefined, unknown]> = Array.isArray(value) ? value.map((item) => [undefined, item]) : Object.entries(value);
    for (const [key, item] of entries) {
        if (key !== undefined && hasLoneSurrogate(key)) return 'holds a key with a lone UTF-16 surrogate';
        const problem = jsonProblemAt(item, depth + 1);
        if (problem) return problem;
    }
    return undefined;
}
