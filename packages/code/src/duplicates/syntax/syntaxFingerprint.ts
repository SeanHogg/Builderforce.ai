/**
 * syntax/syntaxFingerprint.ts - one non-JS file's duplicate-detection fingerprint, read through the host's tree-sitter port
 * ({@link SyntaxParse}). Every unit carries exactly the fields `fingerprint.ts` gives a JS/TS unit, through the same hash, MinHash,
 * identifier-bag and shingle functions and the same {@link MIN_UNIT_TOKENS} floor, plus its `language` (so grouping never pairs a
 * Rust unit with a JS one) and `test` when the unit is a test (`#[test]`, `#[cfg(test)] mod`, `def test_*`...).
 *
 * A parse with a syntax error keeps every clean unit (one whose node holds no error and sits inside no `ERROR` node): the
 * fingerprint carries `partial` (the error line, the skipped units and the unit-free error regions), is cacheable, and the cause goes to `onError`
 * ({@link partialParseError}). A parse whose error leaves NO clean unit, a parser throw, or a grammar that does not load is NOT
 * measured: the cause goes to `onError` and the fingerprint carries `parseErrors`, so no caller ever caches it (the oxc rule).
 */

import { grammarOf, isExported } from "../../parse/grammars.js";
import type { ParseErrorSink } from "../fingerprint.js";
import { hash64 } from "../hash.js";
import { languageGroup } from "../languages.js";
import { bagSignature, distinctShingles, minhashSignature } from "../minhash.js";
import { MIN_UNIT_TOKENS, type CodeUnit, type FileFingerprint, type PartialParse } from "../types.js";
import { syntaxLanguageOf } from "./languages.js";
import { grammarRetry } from "./grammarRetry.js";
import { syntaxStreams } from "./syntaxStreams.js";
import { syntaxUnits, type SyntaxUnit } from "./syntaxUnits.js";
import type { SyntaxLanguage, SyntaxNode, SyntaxParse } from "./types.js";

/** The error a partly measured file reports, on every measurement (a cache hit too: the analyzer calls it with the cached `partial`). */
export function partialParseError(path: string, language: string, partial: PartialParse): Error {
  return new Error(
    `${path}: partly measured, the ${language} parser reported a syntax error near line ${partial.errorLine}; ${partial.skippedUnits} unit(s) skipped, `
      + `${partial.errorRegions} error region(s) outside any unit`,
  );
}

/** The 1-based line of the innermost node holding the first syntax error. */
function errorLine(root: SyntaxNode): number {
  let node = root;
  for (let next = node.children.find((c) => c.hasError || c.type === "ERROR"); next; next = node.children.find((c) => c.hasError || c.type === "ERROR")) node = next;
  return node.startPosition.row + 1;
}

function codeUnitsOf(path: string, source: string, units: readonly SyntaxUnit[], lang: SyntaxLanguage): CodeUnit[] {
  const family = grammarOf(path)?.family ?? "oo";
  const lines = source.split("\n");
  // The grouping family leads the key: two languages' units never share an exact hash, but C and C++ (`c-family`) do.
  const keyPrefix = `${languageGroup(lang.id)}\n`;
  const out: CodeUnit[] = [];
  for (const unit of units) {
    const { normalized: tokens, near, body, bodyTokens, names } = syntaxStreams(unit.node, unit.nameNode, unit.body, lang);
    if (tokens.length < MIN_UNIT_TOKENS) continue;
    const { node, nameNode } = unit;
    const startLine = node.startPosition.row + 1;
    const endLine = Math.max(startLine, node.endPosition.row + (node.endPosition.column > 0 ? 1 : 0));
    const name = nameNode.text;
    out.push({
      path,
      name,
      kind: unit.kind,
      exported: isExported(family, name, lines[nameNode.startPosition.row] ?? ""),
      startLine,
      endLine,
      tokens: tokens.length,
      hash: hash64(keyPrefix + tokens.join(" ") + "\n" + body.join(" ")),
      bodyTokens,
      bodySignature: minhashSignature(body),
      signature: minhashSignature(near),
      shingles: distinctShingles(near),
      idSignature: bagSignature(names),
      ...(unit.arity !== undefined ? { arity: unit.arity } : {}),
      language: lang.id,
      ...(unit.test ? { test: true as const } : {}),
      ...(unit.qualifiedName !== undefined ? { qualifiedName: unit.qualifiedName } : {}),
    });
  }
  return out;
}

type Read = { units: CodeUnit[]; testModules: string[]; partial?: PartialParse } | { errorLine: number };

function readTree(path: string, source: string, root: SyntaxNode, lang: SyntaxLanguage): Read {
  const { units, skipped, errorRegions, testModules } = syntaxUnits(root, lang, source);
  if (!root.hasError) return { units: codeUnitsOf(path, source, units, lang), testModules };
  const line = errorLine(root);
  // No unit node came through clean: the file is unmeasured, exactly as before partial reads.
  if (units.length === 0) return { errorLine: line };
  return { units: codeUnitsOf(path, source, units, lang), testModules, partial: { errorLine: line, skippedUnits: skipped, errorRegions } };
}

export async function syntaxFingerprint(
  path: string, source: string, contentHash: string, syntax: SyntaxParse, onError?: ParseErrorSink,
): Promise<FileFingerprint> {
  const lang = syntaxLanguageOf(path);
  if (!lang) return { path, contentHash, units: [] };
  let read: Read | undefined;
  try {
    read = await syntax<Read>(path, source, (root) => readTree(path, source, root, lang));
    if (read && ('errorLine' in read || read.partial)) {
      const retry = grammarRetry(lang.id, source);
      if (retry !== source) {
        // A second failure must preserve the original partial units and diagnostics.
        const recovered = await syntax<Read | undefined>(path, retry, root =>
          root.hasError ? undefined : readTree(path, retry, root, lang)).catch(() => undefined);
        if (recovered) read = recovered;
      }
    }
  } catch (error) {
    // One file the wasm parser traps on is that file unmeasured, never the whole measurement failed.
    onError?.(new Error(`${path}: not measured, the ${lang.id} parser threw: ${error instanceof Error ? error.message : String(error)}`));
    return { path, contentHash, units: [], parseErrors: 1 };
  }
  if (read === undefined) {
    onError?.(new Error(`${path}: not measured, the ${lang.id} tree-sitter grammar could not load`));
    return { path, contentHash, units: [], parseErrors: 1 };
  }
  if ("errorLine" in read) {
    onError?.(new Error(`${path}: not measured, the ${lang.id} parser reported a syntax error near line ${read.errorLine}`));
    return { path, contentHash, units: [], parseErrors: 1 };
  }
  const print: FileFingerprint = {
    path, contentHash, units: read.units,
    ...(read.partial ? { partial: read.partial } : {}),
    ...(read.testModules.length > 0 ? { testModules: read.testModules } : {}),
  };
  if (read.partial) onError?.(partialParseError(path, lang.id, read.partial));
  return print;
}
