/**
 * jsxScan.ts - which tokens of a JS/TS unit are JSX markup. A STACK of open tag / children frames (each remembering the bracket
 * depth it opened at), so an element nested in an attribute value (`icon={<I />}`) never ends the outer tag, and a child
 * expression `{...}` is an ordinary expression level. Environment-neutral and pure.
 */
import { EXPRESSION_KEYWORDS } from "../parse/expressionKeywords.js";
import { isWord } from "./tokens.js";

export interface JsxScan {
  /** A word that is part of the markup: a tag name (member `A.B` / namespaced `a:b` too), an attribute name, or child text. */
  literal: boolean[];
  /** A `{` that opens an attribute value, a spread attribute or a child expression. */
  container: boolean[];
}

/** What may precede a `<` that opens a JSX tag outside children (never a word, `)` or `]`: those make `<` a comparison or a type argument). */
const JSX_PREV: ReadonlySet<string> = new Set([
  ...EXPRESSION_KEYWORDS, "default",
  "", "(", ",", "=", ":", "?", "=>", "&&", "||", "??", "{", "}", ";", "[", "!", ">", "&", "|",
]);

interface Frame {
  kind: "tag" | "children";
  /** Bracket depth the frame lives at; tokens deeper than this belong to an expression inside it. */
  depth: number;
  /** A children frame whose closing tag `</` has begun. */
  closing: boolean;
}

/** Does the `<` at `i` open a tag when NOT directly inside children (where every `<` + word does)? */
function opensTag(raws: readonly string[], i: number): boolean {
  const next = raws[i + 1];
  if (!(isWord(next) || next === ">")) return false;
  if (!JSX_PREV.has(raws[i - 1] ?? "")) return false;
  // `<T>(x) => ...` / `<T, U>(...)` are generic arrows, not elements.
  if (isWord(next) && raws[i + 2] === ">" && raws[i + 3] === "(" && isGenericArrowParams(raws, i + 3)) return false;
  if (isWord(next) && (raws[i + 2] === "," || raws[i + 2] === "extends")) return false;
  // A bare `<T>` is an element only if a closing tag follows; otherwise it is a type assertion (`<T>value`).
  if (raws[i + 2] === ">" || next === ">") return hasClosingTag(raws, i + 2);
  return true;
}

/** Does the `(` at `open` close with a `)` that is followed by `=>` or `:` (a generic arrow's parameter list and return type)? */
function isGenericArrowParams(raws: readonly string[], open: number): boolean {
  let nested = 0;
  for (let k = open; k < raws.length; k++) {
    const t = raws[k];
    if (t === "(") nested++;
    else if (t === ")" && --nested === 0) return raws[k + 1] === "=>" || raws[k + 1] === ":";
  }
  return false;
}

/** Is there a `</` within the next few hundred tokens? */
function hasClosingTag(raws: readonly string[], from: number): boolean {
  const end = Math.min(raws.length - 1, from + 300);
  for (let k = from; k < end; k++) if (raws[k] === "<" && raws[k + 1] === "/") return true;
  return false;
}

/** Scan `raws` once; see {@link JsxScan}. */
export function scanJsx(raws: readonly string[]): JsxScan {
  const literal = new Array<boolean>(raws.length).fill(false);
  const container = new Array<boolean>(raws.length).fill(false);
  const stack: Frame[] = [];
  let depth = 0;
  for (let i = 0; i < raws.length; i++) {
    const raw = raws[i]!;
    const top = stack[stack.length - 1];
    if (top !== undefined && top.depth === depth && top.kind === "tag") {
      if (isWord(raw)) literal[i] = true;
      else if (raw === ">") {
        stack.pop();
        if (raws[i - 1] !== "/") stack.push({ kind: "children", depth, closing: false });
        continue;
      }
      else if (raw === "{") container[i] = true;
    } else if (top !== undefined && top.depth === depth) {
      const next = raws[i + 1];
      if (raw === "<" && next === "/") { top.closing = true; continue; }
      if (raw === "<" && (isWord(next) || next === ">")) { stack.push({ kind: "tag", depth, closing: false }); continue; }
      if (raw === ">" && top.closing) { stack.pop(); continue; }
      if (isWord(raw)) literal[i] = true;
      else if (raw === "{") container[i] = true;
    } else if (raw === "<" && opensTag(raws, i)) {
      stack.push({ kind: "tag", depth, closing: false });
      continue;
    }
    if (raw === "(" || raw === "[" || raw === "{") depth++;
    else if (raw === ")" || raw === "]" || raw === "}") {
      depth--;
      while (stack.length > 0 && stack[stack.length - 1]!.depth > depth) stack.pop();
    } else if (raw === ";") {
      while (stack.length > 0 && stack[stack.length - 1]!.kind === "tag" && stack[stack.length - 1]!.depth === depth) stack.pop();
    }
  }
  return { literal, container };
}
