/**
 * bracketKinds.ts - what every `{` of a JS/TS unit opens, and which kind of bracket directly surrounds every token.
 *
 * `blk` a statement block (function / control-flow / case / label body): its words are locals.
 * `obj` an object literal, pattern or type literal: member names are the API surface.
 * `cls` a class body: member definitions are DECLARATIONS, like a function name, so they are placeholders.
 * `decl` an interface / enum / type-alias body: member names are the API surface.
 * `jsx` a JSX expression container (attribute value, spread attribute, child expression): block-like.
 *
 * A `{` is a BLOCK only after a closed set of tokens (see {@link isBlockOpener}); everything else is an object or type
 * literal, so a doubtful brace errs toward literal member names (more distinct, never a false exact). Environment-neutral, pure.
 */
import { EXPRESSION_KEYWORDS, OPERATOR_KEYWORDS } from "../parse/expressionKeywords.js";
import { isQuotedOrNumber, isWord, type BraceKind, type Level } from "./tokens.js";

export interface BracketKinds {
  /** For a `{` token, what it opens; undefined for every other token. */
  own: Array<BraceKind | undefined>;
  /** For every token, the kind of the innermost bracket enclosing it (for a `{`, the bracket it sits in). */
  within: Level[];
}

/** Words directly before a `{` that begin a block. */
const BLOCK_WORDS: ReadonlySet<string> = new Set(["else", "try", "finally", "do"]);
/** Words directly before a `{` that begin an object / pattern / type literal (any OTHER word is a return type: `): T {`). */
const OBJECT_WORDS: ReadonlySet<string> = new Set([
  ...EXPRESSION_KEYWORDS, ...OPERATOR_KEYWORDS,
  "as", "satisfies", "keyof", "extends", "const", "let", "var", "import", "export",
]);

/** The `class` / `interface` / `enum` / `type` header whose body `{` has not been seen yet. */
interface Header {
  depth: number;
  /** `<` / `>` nesting inside the header: a `{` inside type arguments (`extends B<{ x: T }>`) is a type literal. */
  angle: number;
  body: "cls" | "decl";
  /** A `type X = ...` alias: only the `{` right after the `=` is its body. */
  alias: boolean;
}

/** Is the `:` before the `{` at `i` the colon of `case x:`, `default:` or a label (so the `{` is a block, not a value)? */
function closesCaseOrLabel(raws: readonly string[], i: number, parent: Level): boolean {
  const before = raws[i - 2];
  if (before === "default") return true;
  const blockLike = parent === "blk" || parent === "jsx" || parent === "top";
  if (blockLike && isWord(before)) {
    const lead = raws[i - 3];
    if (lead === undefined || lead === "{" || lead === "}" || lead === ";") return true; // label
  }
  let nested = 0;
  for (let k = i - 2; k >= 0 && k > i - 80; k--) {
    const t = raws[k]!;
    if (t === ")" || t === "]" || t === "}") nested++;
    else if (t === "(" || t === "[" || t === "{") { if (nested === 0) return false; nested--; }
    else if (nested === 0 && (t === ";" || t === "?")) return false; // a `?` arm: `case 1: return c ? null : {` is a ternary
    else if (nested === 0 && t === "case") return true;
  }
  return false;
}

/** Does a `{` after the token before it start a statement block? */
function isBlockOpener(raws: readonly string[], i: number, parent: Level): boolean {
  const prev = raws[i - 1];
  if (prev === undefined || prev === ")" || prev === "=>" || prev === "{" || prev === "}" || prev === ";") return true;
  if (prev === ">" || prev === "]") return true; // `): Promise<T> {` / `): T[] {`
  if (prev === ":") return closesCaseOrLabel(raws, i, parent);
  if (isWord(prev)) {
    if (BLOCK_WORDS.has(prev)) return true;
    if (prev === "default") return raws[i - 2] !== "export";
    return !OBJECT_WORDS.has(prev);
  }
  return isQuotedOrNumber(prev);
}

/** A header starts at a `class` / `interface` / `enum` / `type` keyword (not a member `o.class`, not `class:`). */
function startHeader(raws: readonly string[], i: number, depth: number): Header | undefined {
  const raw = raws[i]!;
  const prev = raws[i - 1];
  const next = raws[i + 1];
  if (prev === "." || prev === "?." || next === undefined) return undefined;
  if (raw === "type" && isWord(next)) return { depth, angle: 0, body: "decl", alias: true };
  if (raw !== "class" && raw !== "interface" && raw !== "enum") return undefined;
  if (next !== "{" && !isWord(next)) return undefined;
  return { depth, angle: 0, body: raw === "class" ? "cls" : "decl", alias: false };
}

/** What a `{` at `i` opens given the header in force (undefined when it is not the header's body). */
function headerBody(header: Header | undefined, raws: readonly string[], i: number, depth: number): "cls" | "decl" | undefined {
  if (header === undefined || header.depth !== depth || header.angle !== 0) return undefined;
  return header.alias && raws[i - 1] !== "=" ? undefined : header.body;
}

function classifyBrace(raws: readonly string[], i: number, parent: Level, jsxContainer: boolean, body: BraceKind | undefined): BraceKind {
  if (body !== undefined) return body;
  if (jsxContainer) return "jsx";
  if (parent === "jsx" && raws[i - 1] === "{") return "obj"; // `style={{ a: 1 }}`
  return isBlockOpener(raws, i, parent) ? "blk" : "obj";
}

/** Classify every `{` of `raws`. `jsxContainer[i]` marks the `{` that opens a JSX attribute value / child expression. */
export function bracketKinds(raws: readonly string[], jsxContainer: readonly boolean[]): BracketKinds {
  const own = new Array<BraceKind | undefined>(raws.length).fill(undefined);
  const within = new Array<Level>(raws.length);
  const levels: Level[] = ["top"];
  let header: Header | undefined;
  for (let i = 0; i < raws.length; i++) {
    const raw = raws[i]!;
    const parent = levels[levels.length - 1]!;
    within[i] = parent;
    const depth = levels.length;
    if (isWord(raw)) header = startHeader(raws, i, depth) ?? header;
    else if (header !== undefined && header.depth === depth && (raw === "<" || raw === ">" || raw === ";")) {
      if (raw === "<") header.angle++;
      else if (raw === ">") header.angle = Math.max(0, header.angle - 1);
      else header = undefined;
    } else if (raw === "{") {
      const body = headerBody(header, raws, i, depth);
      if (body !== undefined) header = undefined;
      const kind = classifyBrace(raws, i, parent, jsxContainer[i] === true, body);
      own[i] = kind;
      levels.push(kind);
    } else if (raw === "(" || raw === "[") levels.push("par");
    else if ((raw === ")" || raw === "]" || raw === "}") && levels.length > 1) {
      levels.pop();
      if (header !== undefined && levels.length < header.depth) header = undefined;
    }
  }
  return { own, within };
}
