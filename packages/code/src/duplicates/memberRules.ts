/**
 * memberRules.ts - pure predicates that decide whether ONE word token is a literal name (kept by name in the normalized
 * stream) rather than a free identifier, over `(raws, i, level)`. `raws` is the token list, `i` the word's index and `level`
 * the kind of bracket directly around it (see bracketKinds.ts). Environment-neutral: no parser, no node imports.
 */
import { isWord, type Level } from "./tokens.js";

/** Modifier tokens after which a word is still the start of a member. */
const MODIFIERS: ReadonlySet<string> = new Set([
  "readonly", "public", "private", "protected", "static", "declare", "abstract", "override", "async", "get", "set", "accessor",
]);
/** The token that may follow a member name. */
const MEMBER_NEXT: ReadonlySet<string> = new Set([":", "?", "(", "<", "=", ",", "}", ";", "!"]);
/** Tokens after which a word starts a member (object / type body). */
const MEMBER_START: ReadonlySet<string> = new Set(["{", ",", ";", "}", ")"]);
/** Tokens before a `*` that make it a generator-method marker rather than a multiplication. */
const STAR_PREV: ReadonlySet<string> = new Set(["{", ",", ";", "}"]);

/** A member access: `a.b` / `a?.b` names `b`. */
export function isMemberAccess(raws: readonly string[], i: number): boolean {
  return raws[i - 1] === "." || raws[i - 1] === "?.";
}

/** A `case X:` constant is part of the switch's behaviour, not a local. */
export function isCaseConstant(raws: readonly string[], i: number): boolean {
  return raws[i - 1] === "case";
}

/** Every name used as a `break` / `continue` target: a `name :` for such a name is a label definition wherever it sits. */
export function labelNames(raws: readonly string[]): Set<string> {
  const names = new Set<string>();
  raws.forEach((raw, k) => {
    if ((raws[k - 1] === "break" || raws[k - 1] === "continue") && isWord(raw)) names.add(raw);
  });
  return names;
}

/** A label reference (`break outer`) or definition (`outer:`), so labels compare by name. */
export function isLabel(raws: readonly string[], i: number, labels: ReadonlySet<string>): boolean {
  const prev = raws[i - 1];
  return prev === "break" || prev === "continue" || (raws[i + 1] === ":" && labels.has(raws[i]!));
}

/** Does the `*` at `star` mark a generator method (`{ *g() {} }`, `async *g()`), as opposed to `w * h`? */
export function isGeneratorStar(raws: readonly string[], star: number): boolean {
  const before = raws[star - 1];
  return before !== undefined && (STAR_PREV.has(before) || MODIFIERS.has(before));
}

/**
 * Per-token: is the token inside a `let` / `const` / `var` declarator list at its own bracket level? There `, b: T = ...`
 * declares a typed second variable, not an object key. A nested bracket opens a fresh level; the closing bracket restores the
 * outer one; `;` ends the list. Only a keyword that STARTS a declaration opens a list: not `as const`, a member `o.var`, a type
 * argument `<const T>`, or a key `let:`.
 */
export function declaratorListFlags(raws: readonly string[]): boolean[] {
  const stack: boolean[] = [false];
  return raws.map((raw, i) => {
    if (isWord(raw)) {
      const prev = raws[i - 1];
      const next = raws[i + 1];
      if (
        (raw === "let" || raw === "const" || raw === "var") &&
        prev !== "as" && prev !== "." && prev !== "?." && prev !== "<" && prev !== "," &&
        next !== undefined && (next === "{" || next === "[" || isWord(next))
      ) stack[stack.length - 1] = true;
      return stack[stack.length - 1]!;
    }
    if (raw === "(" || raw === "[" || raw === "{") stack.push(false);
    else if ((raw === ")" || raw === "]" || raw === "}") && stack.length > 1) stack.pop();
    else if (raw === ";") stack[stack.length - 1] = false;
    return false;
  });
}

/**
 * An object-literal key / destructured property name / label definition: a word before `:` directly after `{`, `;` or a
 * comma (not inside a declarator list). In a class body only the `name:` (typed field) form counts: the HEAD test "every class
 * field name stays literal" pins it; every other class member form is a declaration (see isMemberDefinition).
 */
export function isKey(raws: readonly string[], i: number, level: Level, inDeclList: boolean): boolean {
  if (level !== "blk" && level !== "obj" && level !== "decl" && level !== "cls") return false;
  const prev = raws[i - 1];
  const afterComma = prev === "," && !inDeclList;
  return (prev === "{" || afterComma || prev === ";") && raws[i + 1] === ":";
}

/**
 * A member / property name in an object or type-body level (shorthand `{ a }`, `a?: T`, `readonly a`, `a = 1`, `a() {}`, enum
 * `A = 1`, a newline-separated interface member): renaming it changes the contract. Class bodies are excluded on purpose.
 */
export function isMemberDefinition(raws: readonly string[], i: number, level: Level): boolean {
  if (level !== "obj" && level !== "decl") return false;
  const prev = raws[i - 1];
  const next = raws[i + 1];
  if (next === undefined) return false;
  const start = prev !== undefined && (MEMBER_START.has(prev) || MODIFIERS.has(prev) || (prev === "*" && isGeneratorStar(raws, i - 1)));
  if (start && MEMBER_NEXT.has(next)) return true;
  return level === "decl" && prev !== undefined && (isWord(prev) || prev === ">" || prev === "]" || prev === ")") && (next === ":" || next === "?");
}
