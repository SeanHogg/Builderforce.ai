/**
 * fingerprint.ts - one file's duplicate-detection fingerprint: the content hash the CALLER supplies (the cache key, hashed
 * once by the host) and one entry per unit of at least MIN_UNIT_TOKENS normalized tokens, each with the exact-match hash
 * (positional placeholders), the MinHash signature (the near stream: free identifiers collapsed, member names and object
 * keys literal, so an early inserted parameter or local does not shift every later shingle but two tables of different
 * things are not alike), the identifier-bag signature, the distinct shingle count, the arity, and whether the file imports
 * the unit's own name. Per file, pure, and cacheable by `contentHash` and {@link DETECTOR_VERSION}.
 */

import { paramCount } from "./arity.js";
import { hash64 } from "./hash.js";
import { bagSignature, distinctShingles, minhashSignature } from "./minhash.js";
import { identifierNames, nearTokens, normalizeTokens } from "./normalize.js";
import { MIN_UNIT_TOKENS, type CodeUnit, type FileFingerprint } from "./types.js";
import { extractUnits } from "./units.js";

export function duplicateFingerprint(path: string, source: string, contentHash: string): FileFingerprint {
  const units: CodeUnit[] = [];
  for (const span of extractUnits(path, source)) {
    const tokens = normalizeTokens(span.masked);
    if (tokens.length < MIN_UNIT_TOKENS) continue;
    const near = nearTokens(span.masked);
    const arity = paramCount(span.masked, span.kind);
    units.push({
      path,
      name: span.name,
      kind: span.kind,
      exported: span.exported,
      startLine: span.startLine,
      endLine: span.endLine,
      tokens: tokens.length,
      hash: hash64(tokens.join(" ")),
      signature: minhashSignature(near),
      shingles: distinctShingles(near),
      idSignature: bagSignature(identifierNames(span.masked)),
      ...(arity !== undefined ? { arity } : {}),
      ...(span.importsOwnName ? { importsOwnName: true as const } : {}),
    });
  }
  return { path, contentHash, units };
}
