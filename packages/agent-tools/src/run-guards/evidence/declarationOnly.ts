/**
 * Is a source file DECLARATION-ONLY — a barrel (nothing but re-exports and imports) or a
 * type-only module (nothing but `type` / `interface` declarations)? Such a file has no
 * behaviour a test could exercise, so the new-source-needs-a-test rule must not refuse it.
 * The host reads the file's bytes at `HEAD` and sets `OutgoingFile.declarationOnly` from this.
 *
 * FAILS CLOSED: anything this scanner cannot positively classify (runtime code, a bare
 * side-effect import, unbalanced brackets, an unterminated string) is NOT declaration-only,
 * so a file with real code is never waved through.
 */

/** The characters a `${…}` interpolation may hold when it is type text (a template literal type). */
const TYPE_TEXT_CHAR = /[\w$.\s<>,|&?:[\]]/;

/**
 * The index of the `}` closing a `${` interpolation that holds ONLY type text — identifiers, dots,
 * `|` `&` `<` `>` `,` `?` `:` `[` `]` and simple quoted keys (`Foo["k"]`) — else -1.
 */
function typeInterpolationEnd(text: string, start: number): number {
  for (let j = start; j < text.length; j += 1) {
    const c = text[j]!;
    if (c === "}") return j;
    if (c === '"' || c === "'") {
      const close = text.indexOf(c, j + 1);
      const body = close < 0 ? "" : text.slice(j + 1, close);
      if (close < 0 || /[\\\n`]/.test(body)) return -1;
      j = close;
      continue;
    }
    if (!TYPE_TEXT_CHAR.test(c)) return -1;
  }
  return -1;
}

/**
 * Comments removed and string / template contents blanked, so brackets inside literals can
 * never move the depth counter. Null when a literal or block comment never closes.
 */
function sanitize(text: string): string | null {
  let out = "";
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i]!;
    const next = text[i + 1];
    if (ch === "/" && next === "/") {
      const end = text.indexOf("\n", i);
      i = end < 0 ? n : end;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) return null;
      out += " ";
      i = end + 2;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      out += ch;
      i += 1;
      let closed = false;
      while (i < n) {
        const c = text[i]!;
        if (c === "\\") { out += "__"; i += 2; continue; }
        if (ch === "`" && c === "$" && text[i + 1] === "{") {
          // An interpolation is accepted ONLY as type text (a template literal type). Anything else
          // (a call, an assignment, nested braces) fails closed. Only a `type` alias or `interface`
          // statement can be classified as a declaration, so a template can never sit in runtime code.
          const end = typeInterpolationEnd(text, i + 2);
          if (end < 0) return null;
          out += "_";
          i = end + 1;
          continue;
        }
        if (c === ch) { closed = true; i += 1; break; }
        if (c === "\n" && ch !== "`") return null;
        out += c === "\n" ? "\n" : "_";
        i += 1;
      }
      if (!closed) return null;
      out += ch;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

const CONTINUES_AT_END = /(?:=|\||&|,|<|:|\?|=>|\()\s*$/;
/**
 * A next line starting with one of these continues a TYPE ALIAS only. There is deliberately NO leading `.` or
 * `)`: in a type a line never starts with either, while `.5.toFixed(run())` / `.foo()` is runtime code that
 * would otherwise be merged into the declaration above it and hidden by its head.
 */
const CONTINUES_AT_START = /^\s*(?:\||&|\?|:|=)/;
/** `from "x"` may start the next line only for an import or `export * / { … }` re-export head. */
const FROM_HEAD = /^\s*(?:import\b|export\s+(?:type\s+)?(?:\*|\{))/;
const FROM_AT_START = /^\s*from\b/;
/** `extends` / `implements` may start the next line only inside an interface head. */
const INTERFACE_HEAD = /^\s*(?:export\s+)?(?:declare\s+)?interface\b/;
const HERITAGE_AT_START = /^\s*(?:extends|implements)\b/;
const TYPE_ALIAS_HEAD = /^\s*(?:export\s+)?(?:declare\s+)?type\s+[\w$]+/;
const TYPEISH_HEAD = /^\s*(?:export\s+)?(?:declare\s+)?(?:type|interface)\s+[\w$]+/;
const FROM_CLAUSE = /^[ \t]*from[ \t]*["'][^"'\n]*["'][ \t]*;?[ \t]*$/;
/** Type-only continuations after an object type: union, intersection, indexed access, conditional type. */
const TYPE_CONTINUATION = /^[ \t]*(?:[|&[?:]|extends\b)/;

/**
 * May `rest` (the same line after a depth-0 `}`) follow the body of the statement `current`? Nothing, or a
 * `;`, always. A type continuation (`| X`, `& X`, `[K]`, `extends …`) ONLY after a `type` alias — after an
 * interface or anything else it would be runtime code (`interface A {} [0].forEach(run)`). `from "…"` only
 * ends an import / re-export head. ANYTHING else is runtime code → fail closed.
 */
function afterBodyAllowed(current: string, rest: string): boolean {
  if (/^[ \t]*;?[ \t]*$/.test(rest)) return true;
  if (FROM_CLAUSE.test(rest)) return FROM_HEAD.test(current);
  return TYPE_CONTINUATION.test(rest) && TYPE_ALIAS_HEAD.test(current);
}

/** Does the next line continue `current`? Keyword continuations are tied to the statement's own head. */
function continues(current: string, following: string): boolean {
  if (CONTINUES_AT_END.test(current)) return true;
  // After an interface (or an import / re-export) a line starting `|`, `&`, `=` … is a NEW statement, never a continuation.
  if (CONTINUES_AT_START.test(following) && TYPE_ALIAS_HEAD.test(current)) return true;
  if (FROM_AT_START.test(following) && FROM_HEAD.test(current)) return true;
  return HERITAGE_AT_START.test(following) && INTERFACE_HEAD.test(current);
}

/** Top-level statements, or null when brackets do not balance. */
function statements(text: string): string[] | null {
  const out: string[] = [];
  let depth = 0;
  /** `<…>` nesting, tracked ONLY inside a `type` / `interface` statement (generics, `Record<K, {…}>`). */
  let angle = 0;
  let current = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (ch === "{" || ch === "(" || ch === "[") depth += 1;
    else if (ch === "}" || ch === ")" || ch === "]") {
      depth -= 1;
      if (depth < 0) return null;
    } else if ((ch === "<" || ch === ">") && TYPEISH_HEAD.test(current)) {
      // The `>` of `=>` (a function type) closes nothing.
      if (ch === "<") angle += 1;
      else if (text[i - 1] !== "=") {
        angle -= 1;
        if (angle < 0) return null;
      }
    }
    current += ch;
    if (depth !== 0 || angle !== 0) continue;
    if (ch === ";") {
      out.push(current);
      current = "";
    } else if (ch === "}") {
      const eol = text.indexOf("\n", i + 1);
      if (!afterBodyAllowed(current, text.slice(i + 1, eol < 0 ? text.length : eol))) return null;
    } else if (ch === "\n" && current.trim()) {
      const rest = text.slice(i + 1);
      const nextLine = rest.slice(0, rest.indexOf("\n") < 0 ? rest.length : rest.indexOf("\n"));
      // A blank next line is looked past to the next non-blank one.
      const following = nextLine.trim() ? nextLine : rest.trimStart().split("\n")[0] ?? "";
      if (!continues(current, following)) {
        out.push(current);
        current = "";
      }
    }
  }
  if (depth !== 0 || angle !== 0) return null;
  if (current.trim()) out.push(current);
  return out;
}

const REEXPORT_FROM = /^export\s+(?:type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s*["'][^"']*["']\s*;?$/;
const EXPORT_LIST = /^export\s+(?:type\s+)?\{[^}]*\}\s*;?$/;
const IMPORT_BINDING = /^import\s+(?:type\s+)?(?:[\w$]+|\*\s+as\s+[\w$]+|\{[^}]*\})(?:\s*,\s*(?:\*\s+as\s+[\w$]+|\{[^}]*\}))?\s*from\s*["'][^"']*["']\s*;?$/;
/** `type` is only a keyword as `type <ident>[<generics>] =`; `type instanceof X`, `type()` etc. are runtime code. */
const TYPE_DECLARATION = /^(?:export\s+)?(?:declare\s+)?(?:type\s+[\w$]+\s*(?:<.*?>)?\s*=|interface\s+[\w$]+)/;
/** A default import NAMED `type` is a value import, not `import type …`. */
const IMPORT_NAMED_TYPE = /^import\s+type\s*(?:,|from\b)/;

/** \r\n, a bare \r, U+2028 (line separator) and U+2029 (paragraph separator) — built from char codes, never literals. */
const LINE_BREAKS = new RegExp(`\r\n?|[${String.fromCharCode(0x2028, 0x2029)}]`, "g");

export function isDeclarationOnlySource(text: string): boolean {
  // TypeScript breaks lines at \r, \r\n, U+2028 and U+2029 too: normalise BEFORE anything scans by line, or a
  // line comment / continuation test would swallow or merge the statement on the next line.
  const clean = sanitize(text.replace(LINE_BREAKS, "\n"));
  if (clean === null || !clean.trim()) return false;
  const parts = statements(clean);
  if (!parts) return false;
  let sawDeclaration = false;
  for (const part of parts) {
    const s = part.replace(/\s+/g, " ").trim();
    if (!s || s === ";") continue;
    if (IMPORT_NAMED_TYPE.test(s)) return false;
    // A `${…}` template (a template LITERAL TYPE; the sanitizer already refused non-type interpolations) can only
    // sit in a statement that is a `type` alias or `interface`: TYPE_DECLARATION below is the only rule admitting one.
    if (REEXPORT_FROM.test(s) || EXPORT_LIST.test(s) || IMPORT_BINDING.test(s) || TYPE_DECLARATION.test(s)) {
      sawDeclaration = true;
      continue;
    }
    return false;
  }
  return sawDeclaration;
}
