/**
 * languages.ts - which language the duplicate detector reads a path as: `js` (JS/TS, read by oxc through the `ParseProgram`
 * port) or a tree-sitter row (`syntax/languages.ts`, read through the `SyntaxParse` port). The ONE place a path becomes a
 * detector language; candidate rules and hosts ask here. Pure.
 */

import { grammarOf } from "../parse/grammars.js";
import { directorySegments, osSourceSetOf } from "./sourceSets.js";
import { SYNTAX_LANGUAGES, syntaxLanguageOf } from "./syntax/languages.js";

/** JS and TypeScript, every module flavour: the oxc front end. */
export const JS_LANGUAGE = "js";

/** What a host measures when it binds no tree-sitter port. */
export const JS_ONLY: readonly string[] = [JS_LANGUAGE];

/** Every language the detector can read: `js` first, then the tree-sitter rows. */
export const DUPLICATE_LANGUAGES: readonly string[] = [JS_LANGUAGE, ...Object.keys(SYNTAX_LANGUAGES)];

/** The detector language of `path`, undefined for a file it cannot read. */
export function duplicateLanguageOf(path: string): string | undefined {
  // The JS rows of the ONE grammar table (`.ts .tsx .js .jsx .mjs .cjs .mts .cts`) are oxc's.
  if (grammarOf(path)?.family === "js") return JS_LANGUAGE;
  return syntaxLanguageOf(path)?.id;
}

/** A unit's language: a unit without one is JS/TS (the oxc front end never stamps it, so its fingerprints are unchanged). */
export const unitLanguage = (unit: { language?: string }): string => unit.language ?? JS_LANGUAGE;

/** The grouping family of a detector language: languages of one family are compared together (C and C++); default itself. */
export const languageGroup = (language: string): string => SYNTAX_LANGUAGES[language]?.groupFamily ?? language;

/** camelCase boundaries become `_` (`axpyNeon` → `axpy_Neon`, `sumNEONFast` → `sum_NEON_Fast`). */
export const splitCamel = (name: string): string =>
  name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2");

/**
 * Whether `path`, read as `language`, is OS-bound code (its row's `platformBound`): one copy per OS directory is then a set of
 * platform alternatives. JS/TS (no row) and a language without the flag are not: an `ios/` + `android/` JS copy is a duplicate.
 * A `"source-set"` row (Java, Kotlin) is OS-bound only under a directory segment of the one Kotlin Multiplatform source-set
 * shape (`sourceSets.ts`: `androidMain`, `iosArm64Main`, `androidTest`); a bare `android/` or `ios/` directory is not one.
 */
export function isPlatformBound(language: string, path: string): boolean {
  const bound = SYNTAX_LANGUAGES[language]?.platformBound;
  if (bound !== "source-set") return bound === true;
  return directorySegments(path).some((segment) => osSourceSetOf(segment) !== undefined);
}

/** How a person names a detector language: `JS/TS`, `C#`, `C++`; else its id (`rust`, `python`). */
export const languageLabel = (language: string): string =>
  language === JS_LANGUAGE ? "JS/TS" : SYNTAX_LANGUAGES[language]?.label ?? language;
