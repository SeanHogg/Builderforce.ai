/**
 * Symbol extraction — "what does this file DEFINE, and on which line" — for every
 * surface that needs a code map without reading whole files.
 *
 * ── WHY IT EXISTS ────────────────────────────────────────────────────────────
 * An agent that wants one function out of a 5,000-line service file had exactly two
 * moves: `search_code` for the name (a list of every line that MENTIONS it — calls,
 * imports and comments included) or `read_file` in 2,000-line windows. Measured on a
 * VS Code Brain run: one 153 KB service read twelve times and searched six more, 31%
 * of the run's calls revisiting ground it had already covered. A definition index —
 * name → file:line — answers "where is X defined" in one call, and a file OUTLINE
 * turns "page through the file" into "jump to line N".
 *
 * Three copies of this idea had grown apart: the creation canvas's `exportedSymbols`
 * (JS/TS exports only), the on-prem semantic searcher's `ssExtractSymbols` (names only,
 * no lines), and nothing at all in the editor. This is the one extractor all of them
 * read, so "what counts as a symbol" has one answer.
 *
 * Heuristic, line-anchored regexes — deliberately NOT a parser: it must run in the
 * Worker, the browser and Node with zero dependencies, over any language, and a
 * missed or spurious symbol costs one extra read, never a wrong edit. Pure: no I/O.
 */

import { CallbackOwnerScan } from "./callbackOwners.js";

/** What a definition is. `heading` is a Markdown section, `table` a SQL object. */
export type SymbolKind =
  | "function"
  | "method"
  | "field"
  | "class"
  | "interface"
  | "type"
  | "enum"
  | "const"
  | "struct"
  | "trait"
  | "module"
  | "table"
  | "heading";

/** The kinds a caller may filter on — every {@link SymbolKind}, as a list for schemas. */
export const SYMBOL_KINDS: readonly SymbolKind[] = [
  "function", "method", "field", "class", "interface", "type", "enum", "const",
  "struct", "trait", "module", "table", "heading",
];

/** One definition found in a file. `line` is 1-based. */
export interface CodeSymbol {
  name: string;
  kind: SymbolKind;
  line: number;
  /** Visible outside its file/module (an `export`, a capitalised Go name, a `pub` item…). */
  exported: boolean;
  /**
   * The type a member belongs to: the class of a JS/TS or Python method, the receiver type of a Go
   * method, the target of a Rust `impl` (or the `trait` an item is declared in). Absent on a
   * top-level definition and in languages whose members are not attributed.
   */
  container?: string;
  /**
   * A CALLBACK OWNER (`callbackOwners.ts`): a `function` that is the inline callback of a top-level statement (a route
   * handler, a listener), named after its call (`routes.post "/me"`). Called by its framework, never by name.
   */
  callback?: true;
}

/** A definition with the line span of its whole body (what the chunker cuts on). */
export interface DefinitionSpan extends CodeSymbol {
  /** Undefined when only the fallback can identify the definition. */
  startLine?: number;
  endLine?: number;
}

/** Definitions returned per file — a generated or data file must not flood a map. */
export const MAX_SYMBOLS_PER_FILE = 400;

type Language = "js" | "python" | "go" | "rust" | "oo" | "ruby" | "sql" | "markdown";

const LANGUAGE_BY_EXT: Record<string, Language> = {
  ts: "js", tsx: "js", js: "js", jsx: "js", mjs: "js", cjs: "js", mts: "js", cts: "js",
  py: "python",
  go: "go",
  rs: "rust",
  java: "oo", kt: "oo", kts: "oo", cs: "oo", swift: "oo", php: "oo", scala: "oo",
  rb: "ruby",
  sql: "sql",
  md: "markdown", mdx: "markdown",
};

function extensionOf(path: string): string {
  const base = path.slice(path.lastIndexOf("/") + 1);
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

function languageOf(path: string): Language | undefined {
  return LANGUAGE_BY_EXT[extensionOf(path.replace(/\\/g, "/"))];
}

/** The language family {@link extractSymbols} reads `path` as — exported so a consumer
 *  that adds per-language facts (the repo map's comment and import syntax) keys its own
 *  tables on the SAME family instead of re-deriving it from the extension. */
export type SymbolLanguage = Language;
export function symbolLanguageOf(path: string): SymbolLanguage | undefined {
  return languageOf(path);
}

/** True when {@link extractSymbols} understands this file's language. */
export function isSymbolIndexable(path: string): boolean {
  return languageOf(path) !== undefined;
}

/** A capture group as a string — an unmatched optional group reads as "". */
function group(m: RegExpExecArray, n: number): string {
  return m[n] ?? "";
}

/**
 * Walk a file's lines, handing each to `visit` with its 1-based number, until the file
 * ends or the per-file cap is reached. The one loop every extractor shares.
 */
let symbolCap = MAX_SYMBOLS_PER_FILE;
function eachLine(lines: readonly string[], out: CodeSymbol[], visit: (line: string, lineNo: number) => void): void {
  for (let i = 0; i < lines.length && out.length < symbolCap; i += 1) {
    visit(lines[i] ?? "", i + 1);
  }
}

const ID = "[A-Za-z_$][\\w$]*";

// JS/TS. Top-level declarations must start at column 0 (a nested helper is not part of
// the file's map); an `export` may be indented (inside a `declare module` / namespace).
const JS_RULES: Array<{ re: RegExp; kind: SymbolKind }> = [
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?(?:default\\s+)?(?:async\\s+)?function\\s*\\*?\\s*(${ID})`), kind: "function" },
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?(?:default\\s+)?(?:abstract\\s+)?class\\s+(${ID})`), kind: "class" },
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?interface\\s+(${ID})`), kind: "interface" },
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?type\\s+(${ID})\\s*[<=]`), kind: "type" },
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?(?:const\\s+)?enum\\s+(${ID})`), kind: "enum" },
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?(?:const|let|var)\\s+(${ID})`), kind: "const" },
  // `namespace A.B {`, `declare module "x" {` — the module's name, its quotes dropped.
  { re: new RegExp(`^(\\s*export\\s+)?(?:declare\\s+)?(?:namespace|module)\\s+(${ID}(?:\\.${ID})*|"[^"]+"|'[^']+')\\s*\\{`), kind: "module" },
];
/** A class-body member: one indent level, a name, a parameter list, a body brace. */
const JS_METHOD = new RegExp(
  `^(?:\\t|  |    )(?:(?:public|private|protected|static|readonly|override|abstract|async|get|set)\\s+)*\\*?\\s*(${ID})\\s*(?:<[^>]*>)?\\s*\\(.*\\)?[^;]*\\{\\s*$`,
);
/** An abstract member SIGNATURE — it has no body brace, so {@link JS_METHOD} never sees it. */
const JS_ABSTRACT_METHOD = new RegExp(
  `^(?:\\t|  |    )(?:(?:public|private|protected|static|readonly|override)\\s+)*abstract\\s+(?:(?:public|private|protected|static|readonly|override|async)\\s+)*(${ID})\\s*\\??\\s*(?:<[^>]*>)?\\s*\\(`,
);
/** Interface members are signatures; their lines have no body brace. A field typed by a multi-line literal (`opts: {`) opens a brace and is still a field. */
const JS_INTERFACE_METHOD = new RegExp(`^(?:\\t|  |    )(${ID})\\s*\\??\\s*(?:<[^>]*>)?\\s*\\(`);
const JS_FIELD = new RegExp(
  `^(?:\\t|  |    )(?:(?:public|private|protected|static|readonly|override|abstract|declare)\\s+)*(#?${ID})[!?]?\\s*(?:(?::|=(?!=))[^;]*;|:[^;{]*\\{)\\s*$`,
);
/** A member whose parameter list opens a multi-line signature: `  async find(` with the parameters on the lines below. */
const JS_METHOD_OPEN = new RegExp(
  `^(?:\\t|  |    )(?:(?:public|private|protected|static|readonly|override|async|get|set)\\s+)*\\*?\\s*(${ID})\\s*(?:<[^>]*>)?\\s*\\(\\s*$`,
);
/** The line closing such a signature with a body brace: `)`, `): Promise<Row> {`. A call statement closes with `);`. */
const JS_SIGNATURE_CLOSE = /^\s*\)\s*(?::[^;=]*)?\{\s*$/;
/** How far below its first line a multi-line signature is looked for its close. */
const MAX_SIGNATURE_LINES = 40;
const JS_KEYWORDS = new Set(["if", "for", "while", "switch", "catch", "return", "function", "with", "do", "else", "try"]);

/** Whether the multi-line signature opened on line `at` (0-based) closes with a body brace: its first `)`-led line. */
function closesWithBody(lines: readonly string[], at: number): boolean {
  for (let i = at + 1; i < Math.min(lines.length, at + MAX_SIGNATURE_LINES); i += 1) {
    const line = lines[i] ?? "";
    if (/^\s*\)/.test(line)) return JS_SIGNATURE_CLOSE.test(line);
  }
  return false;
}

function extractJs(lines: string[], out: CodeSymbol[], path = ""): void {
  // The class whose body we are in (its closing brace sits at column 0).
  let cls: string | undefined;
  let isInterface = false;
  let memberIndent: string | undefined;
  // The callback owners (callbackOwners.ts): a route handler or a listener owns its callback's body.
  const owners = new CallbackOwnerScan(path);
  eachLine(lines, out, (line, lineNo) => {
    if (/^\}/.test(line)) { cls = undefined; isInterface = false; }
    if (owners.inBody(line)) return;
    owners.track(line);
    for (const rule of JS_RULES) {
      const m = rule.re.exec(line);
      if (!m) continue;
      const exported = !!m[1];
      // A non-exported declaration only counts at column 0 (top level).
      if (!exported && /^\s/.test(line)) continue;
      const name = group(m, 2).replace(/^["']|["']$/g, "");
      out.push({ name, kind: rule.kind, line: lineNo, exported });
      if (rule.kind === "class" || rule.kind === "interface") {
        cls = /\}\s*;?\s*$/.test(line) ? undefined : name;
        isInterface = rule.kind === "interface";
        memberIndent = undefined;
      }
      return;
    }
    if (cls === undefined) {
      const owner = owners.ownerAt(line, lineNo);
      if (owner) out.push(owner);
      return;
    }
    if (/^\s*$/.test(line)) return;
    const indent = /^\s*/.exec(line)?.[0] ?? "";
    // The body's member indent is the first non-blank line after the opener (a nested type literal's members sit deeper).
    memberIndent ??= indent;
    if (indent !== memberIndent) return;
    const open = JS_METHOD_OPEN.exec(line);
    const method = isInterface ? JS_INTERFACE_METHOD.exec(line)
      : JS_METHOD.exec(line) ?? JS_ABSTRACT_METHOD.exec(line) ?? (open && closesWithBody(lines, lineNo - 1) ? open : null);
    const name = method ? group(method, 1) : "";
    if (name && !JS_KEYWORDS.has(name)) {
      out.push({ name, kind: "method", line: lineNo, exported: false, container: cls });
    } else {
      const field = JS_FIELD.exec(line);
      if (field && !JS_KEYWORDS.has(group(field, 1))) {
        out.push({ name: group(field, 1), kind: "field", line: lineNo, exported: false, container: cls });
      }
    }
  });
}

function extractPython(lines: string[], out: CodeSymbol[]): void {
  // The top-level class we are in, and the indent its members use (the first member fixes it).
  let cls: string | undefined;
  let memberIndent: string | undefined;
  eachLine(lines, out, (line, lineNo) => {
    const m = /^(\s*)(?:async\s+)?(def|class)\s+([A-Za-z_]\w*)/.exec(line);
    const indent = m ? group(m, 1) : (/^(\s*)\S/.exec(line)?.[1] ?? "");
    // A statement at column 0 other than a decorator or a comment ends the class body.
    if (indent === "" && /^[^\s@#)\]}]/.test(line) && !(m && group(m, 2) === "class")) { cls = undefined; memberIndent = undefined; }
    if (!m) return;
    const name = group(m, 3);
    if (group(m, 2) === "class") {
      if (indent === "") { cls = name; memberIndent = undefined; out.push({ name, kind: "class", line: lineNo, exported: !name.startsWith("_") }); return; }
      // A class one level inside a class.
      if (cls !== undefined && (memberIndent === undefined || indent === memberIndent)) {
        memberIndent ??= indent;
        out.push({ name, kind: "class", line: lineNo, exported: !name.startsWith("_"), container: cls });
      }
      return;
    }
    if (indent === "") { out.push({ name, kind: "function", line: lineNo, exported: !name.startsWith("_") }); return; }
    // An indented def is a method only directly in a top-level class; a closure (in a function, or in a method) is not part of the map.
    if (cls === undefined) return;
    memberIndent ??= indent;
    if (indent === memberIndent) out.push({ name, kind: "method", line: lineNo, exported: !name.startsWith("_"), container: cls });
  });
}

/** The type name of a Go receiver: `(r *Repo[T])` → `Repo`. */
const goReceiver = (receiver: string): string | undefined => /\(\s*(?:[A-Za-z_]\w*\s+)?\*?\s*([A-Za-z_]\w*)/.exec(receiver)?.[1];

function extractGo(lines: string[], out: CodeSymbol[]): void {
  eachLine(lines, out, (line, lineNo) => {
    const fn = /^func\s+(\([^)]*\)\s*)?([A-Za-z_]\w*)/.exec(line);
    if (fn) {
      const name = group(fn, 2);
      const container = fn[1] ? goReceiver(fn[1]) : undefined;
      out.push({ name, kind: fn[1] ? "method" : "function", line: lineNo, exported: /^[A-Z]/.test(name), ...(container ? { container } : {}) });
      return;
    }
    const ty = /^type\s+([A-Za-z_]\w*)\s+(struct|interface)?/.exec(line);
    if (!ty) return;
    const name = group(ty, 1);
    const word = group(ty, 2);
    const kind: SymbolKind = word === "struct" ? "struct" : word === "interface" ? "interface" : "type";
    out.push({ name, kind, line: lineNo, exported: /^[A-Z]/.test(name) });
  });
}

/** The type an `impl` block is for: `impl<T> Trait for Foo<T> {` and `impl Foo {` are both `Foo`. */
function rustImplTarget(line: string): string | undefined {
  const m = /^\s*(?:unsafe\s+)?impl\b(?:\s*<[^>]*>)?\s+([^{]*)/.exec(line);
  if (!m) return undefined;
  const text = group(m, 1).replace(/\bwhere\b.*$/, "");
  const target = text.includes(" for ") ? text.slice(text.indexOf(" for ") + 5) : text;
  return /(?:[A-Za-z_]\w*::)*([A-Za-z_]\w*)/.exec(target.replace(/^[\s&]+(?:mut\s+|dyn\s+)?/, ""))?.[1];
}

function extractRust(lines: string[], out: CodeSymbol[]): void {
  // The impl (or trait) block we are in; its closing brace sits at column 0.
  let block: string | undefined;
  eachLine(lines, out, (line, lineNo) => {
    if (/^\}/.test(line)) block = undefined;
    const target = rustImplTarget(line);
    if (target) { block = target; return; }
    const m = /^(\s*)(pub(?:\([^)]*\))?\s+)?(?:(?:async|unsafe|const|extern(?:\s+"[^"]*")?)\s+)*(fn|struct|enum|trait|mod|type)\s+([A-Za-z_]\w*)/.exec(line);
    if (!m) return;
    const word = group(m, 3);
    const indented = group(m, 1).length > 0;
    const kind: SymbolKind =
      word === "fn" ? (indented ? "method" : "function")
        : word === "mod" ? "module"
          : (word as SymbolKind);
    const name = group(m, 4);
    const container = kind === "method" ? block : undefined;
    out.push({ name, kind, line: lineNo, exported: !!m[2], ...(container ? { container } : {}) });
    if (word === "trait" && !indented) block = name;
  });
}

const OO_TYPE = /^\s*(?:(?:public|private|protected|internal|static|final|abstract|sealed|open|data|partial|export|inline|value)\s+)*(class|interface|enum|record|object|struct|protocol|trait)\s+([A-Za-z_]\w*)/;
const OO_FUNC = /^\s*(?:(?:public|private|protected|internal|static|final|override|open|suspend|inline|abstract)\s+)*(?:fun|func|function)\s+([A-Za-z_]\w*)/;

function extractOo(lines: string[], out: CodeSymbol[]): void {
  eachLine(lines, out, (line, lineNo) => {
    const exported = !/\bprivate\b/.test(line);
    const ty = OO_TYPE.exec(line);
    if (ty) {
      const word = group(ty, 1);
      const kind: SymbolKind =
        word === "interface" || word === "protocol" ? "interface"
          : word === "enum" ? "enum"
            : word === "struct" ? "struct"
              : word === "trait" ? "trait"
                : "class";
      out.push({ name: group(ty, 2), kind, line: lineNo, exported });
      return;
    }
    const fn = OO_FUNC.exec(line);
    if (fn) out.push({ name: group(fn, 1), kind: /^\s/.test(line) ? "method" : "function", line: lineNo, exported });
  });
}

function extractRuby(lines: string[], out: CodeSymbol[]): void {
  eachLine(lines, out, (line, lineNo) => {
    const ty = /^\s*(class|module)\s+([A-Z]\w*(?:::\w+)*)/.exec(line);
    if (ty) {
      out.push({ name: group(ty, 2), kind: group(ty, 1) === "module" ? "module" : "class", line: lineNo, exported: true });
      return;
    }
    const fn = /^(\s*)def\s+(?:self\.)?([A-Za-z_]\w*[?!=]?)/.exec(line);
    if (fn) out.push({ name: group(fn, 2), kind: group(fn, 1).length > 0 ? "method" : "function", line: lineNo, exported: true });
  });
}

const SQL_CREATE = /^\s*create\s+(?:or\s+replace\s+)?(?:unique\s+)?(table|view|materialized\s+view|function|procedure|index|type|trigger)\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?([\w."]+)/i;

function extractSql(lines: string[], out: CodeSymbol[]): void {
  eachLine(lines, out, (line, lineNo) => {
    const m = SQL_CREATE.exec(line);
    if (!m) return;
    const word = group(m, 1).toLowerCase();
    const kind: SymbolKind =
      word === "function" || word === "procedure" || word === "trigger" ? "function"
        : word === "index" || word === "type" ? "type"
          : "table";
    out.push({ name: group(m, 2).replace(/"/g, ""), kind, line: lineNo, exported: true });
  });
}

function extractMarkdown(lines: string[], out: CodeSymbol[]): void {
  let fenced = false;
  eachLine(lines, out, (line, lineNo) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      return;
    }
    if (fenced) return;
    const m = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
    // The heading level stays in the name ("## Gap Register"): an outline has to show
    // the document's shape, and a substring query still finds it.
    if (m) out.push({ name: `${group(m, 1)} ${group(m, 2).slice(0, 120)}`, kind: "heading", line: lineNo, exported: true });
  });
}

const EXTRACTORS: Record<Language, (lines: string[], out: CodeSymbol[], path: string) => void> = {
  js: extractJs,
  python: extractPython,
  go: extractGo,
  rust: extractRust,
  oo: extractOo,
  ruby: extractRuby,
  sql: extractSql,
  markdown: extractMarkdown,
};

/**
 * The definitions in one file, in line order. Empty for a language this does not
 * understand (see {@link isSymbolIndexable}). Capped at {@link MAX_SYMBOLS_PER_FILE} unless a larger `cap` is given.
 */
export function extractSymbols(path: string, content: string, cap: number = MAX_SYMBOLS_PER_FILE): CodeSymbol[] {
  const language = languageOf(path);
  if (!language) return [];
  const out: CodeSymbol[] = [];
  // The cap bounds the symbol INDEX; a caller that needs the true count (the god-module badges) passes a larger one. Synchronous, so the swap cannot interleave.
  const outer = symbolCap;
  symbolCap = cap;
  try { EXTRACTORS[language](content.split(/\r?\n/), out, path.replace(/\\/g, "/")); } finally { symbolCap = outer; }
  return out;
}

const JS_SOURCE = /\.(js|jsx|ts|tsx|mjs|cjs|mts|cts)$/i;

/**
 * The exported names of a JS/TS module — the part of a file another file needs to know
 * about. Empty for anything else. `default` is included when the module has a default
 * export. Capped at 25 names: this feeds one-line-per-file workspace maps.
 */
export function exportedSymbols(path: string, content: string): string[] {
  if (!JS_SOURCE.test(path)) return [];
  const found = new Set<string>();
  for (const symbol of extractSymbols(path, content)) {
    if (symbol.exported) found.add(symbol.name);
  }
  if (/\bexport\s+default\b/.test(content)) found.add("default");
  return [...found].slice(0, 25);
}

/** One symbol as a compact, model-readable line: `L123 function name (export)`. */
export function formatSymbol(symbol: CodeSymbol): string {
  return `L${symbol.line} ${symbol.kind} ${symbol.name}${symbol.exported && symbol.kind !== "heading" ? " (export)" : ""}`;
}
