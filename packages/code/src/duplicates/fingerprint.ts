/**
 * fingerprint.ts - one file's duplicate-detection fingerprint: the content hash the CALLER supplies (the cache key, hashed
 * once by the host) and one entry per unit of at least MIN_UNIT_TOKENS normalized tokens, each with the exact-match hash
 * (positional placeholders), the MinHash signature (the near stream: free identifiers collapsed, member names and object
 * keys literal, so an early inserted parameter or local does not shift every later shingle but two tables of different
 * things are not alike), the identifier-bag signature, the distinct shingle count, the arity, and whether the file imports
 * the unit's own name. Per file and cacheable by `contentHash` and {@link DETECTOR_VERSION}.
 *
 * The file is parsed ONCE through the host's {@link ParseProgram} port; the identifier roles read from that AST drive every
 * unit's normalization. Async only because a host's parser may be (a Worker's wasm build is not guaranteed sync).
 */

import { paramCount } from "./arity.js";
import { hash64 } from "./hash.js";
import { identifierRoles, type IdentifierRoles, type ParseProgram } from "./identifierRoles.js";
import { bagSignature, distinctShingles, minhashSignature } from "./minhash.js";
import { identifierNames, tokenStreams } from "./normalize.js";
import { MIN_UNIT_TOKENS, type CodeUnit, type FileFingerprint } from "./types.js";
import { extractUnits } from "./units.js";

/** Told every time a file with syntax errors is measured (that file contributes no units). */
export type ParseErrorSink = (error: unknown) => void;

/**
 * The roles of `source`, parsed once. A parse with syntax errors yields no roles: oxc returns an EMPTY program on a fatal error, so
 * every identifier would read as a literal and the file would be measured silently wrong. The cause is reported, never swallowed.
 */
async function rolesOf(
  path: string, source: string, parse: ParseProgram, onError: ParseErrorSink | undefined,
): Promise<IdentifierRoles | { parseErrors: number }> {
  const result = await parse(path, source);
  if (result.errors.length > 0) {
    onError?.(new Error(`${path}: not measured, the parser reported ${result.errors.length} syntax error(s); first: ${result.errors[0]!.message}`));
    return { parseErrors: result.errors.length };
  }
  return identifierRoles(result, source);
}

export async function duplicateFingerprint(
  path: string, source: string, contentHash: string, parse: ParseProgram, onError?: ParseErrorSink,
): Promise<FileFingerprint> {
  const spans = extractUnits(path, source);
  if (spans.length === 0) return { path, contentHash, units: [] };
  const roles = await rolesOf(path, source, parse, onError);
  if ("parseErrors" in roles) return { path, contentHash, units: [], parseErrors: roles.parseErrors };
  const units: CodeUnit[] = [];
  const bodies = roles.bodies ?? [];
  let cursor = 0;
  for (const span of spans) {
    // A multiline argument type can close before the executable block. Use the parser's
    // full function range in that case so identical parameter objects cannot match alone.
    const end = span.offset + span.text.length;
    // Both lists are in source order, including methods nested in classes.
    while (cursor < bodies.length && bodies[cursor]![0] < span.offset) cursor++;
    const next = bodies[cursor];
    const range = span.kind !== "class" && next && next[0] < end ? next : undefined;
    const extra = range && range[2] > end ? source.slice(end, range[2]) : "";
    const { normalized: tokens, near, body, bodyTokens } = tokenStreams(span.text + extra, roles, span.offset, range?.[1]);
    if (tokens.length < MIN_UNIT_TOKENS) continue;
    const arity = paramCount(span.masked, span.kind);
    units.push({
      path,
      name: span.name,
      kind: span.kind,
      exported: span.exported,
      startLine: span.startLine,
      endLine: span.endLine + extra.split("\n").length - 1,
      tokens: tokens.length,
      hash: hash64(tokens.join(" ") + "\n" + body.join(" ")),
      bodyTokens,
      bodySignature: minhashSignature(body),
      signature: minhashSignature(near),
      shingles: distinctShingles(near),
      idSignature: bagSignature(identifierNames(span.masked)),
      ...(arity !== undefined ? { arity } : {}),
      ...(span.importsOwnName ? { importsOwnName: true as const } : {}),
    });
  }
  return { path, contentHash, units };
}
