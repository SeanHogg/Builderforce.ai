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
const CONTINUES_AT_START = /^\s*(?:\||&|\?|:|=|\.|\))/;
/** `from "x"` may start the next line only for an import or `export * / { … }` re-export head. */
const FROM_HEAD = /^\s*(?:import\b|export\s+(?:type\s+)?(?:\*|\{))/;
const FROM_AT_START = /^\s*from\b/;
/** `extends` / `implements` may start the next line only inside an interface head. */
const INTERFACE_HEAD = /^\s*(?:export\s+)?(?:declare\s+)?interface\b/;
const HERITAGE_AT_START = /^\s*(?:extends|implements)\b/;
/** What can only start a NEW statement: after a closing `}` on the same line it ends the current one. */
const NEW_STATEMENT = /^[ \t]*(?:export|import|const|let|var|function|class|enum|async|declare|type|interface|namespace|module|abstract|await|if|for|while|switch|try|return|throw)\b/;

/** Does the next line continue `current`? Keyword continuations are tied to the statement's own head. */
function continues(current: string, following: string): boolean {
  if (CONTINUES_AT_END.test(current) || CONTINUES_AT_START.test(following)) return true;
  if (FROM_AT_START.test(following) && FROM_HEAD.test(current)) return true;
  return HERITAGE_AT_START.test(following) && INTERFACE_HEAD.test(current);
}

/** Top-level statements, or null when brackets do not balance. */
function statements(text: string): string[] | null {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (ch === "{" || ch === "(" || ch === "[") depth += 1;
    else if (ch === "}" || ch === ")" || ch === "]") {
      depth -= 1;
      if (depth < 0) return null;
    }
    current += ch;
    if (depth !== 0) continue;
    if (ch === ";") {
      out.push(current);
      current = "";
    } else if (ch === "}" && NEW_STATEMENT.test(text.slice(i + 1))) {
      // `interface A { … } export function run() {}` — the body closed and a NEW statement follows on the line.
      out.push(current);
      current = "";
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
  if (depth !== 0) return null;
  if (current.trim()) out.push(current);
  return out;
}

const REEXPORT_FROM = /^export\s+(?:type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s*["'][^"']*["']\s*;?$/;
const EXPORT_LIST = /^export\s+(?:type\s+)?\{[^}]*\}\s*;?$/;
const IMPORT_BINDING = /^import\s+(?:type\s+)?(?:[\w$]+|\*\s+as\s+[\w$]+|\{[^}]*\})(?:\s*,\s*(?:\*\s+as\s+[\w$]+|\{[^}]*\}))?\s*from\s*["'][^"']*["']\s*;?$/;
const TYPE_DECLARATION = /^(?:export\s+)?(?:declare\s+)?(?:type\s+[\w$]+|interface\s+[\w$]+)/;

export function isDeclarationOnlySource(text: string): boolean {
  const clean = sanitize(text);
  if (clean === null || !clean.trim()) return false;
  const parts = statements(clean);
  if (!parts) return false;
  let sawDeclaration = false;
  for (const part of parts) {
    const s = part.replace(/\s+/g, " ").trim();
    if (!s || s === ";") continue;
    if (REEXPORT_FROM.test(s) || EXPORT_LIST.test(s) || IMPORT_BINDING.test(s) || TYPE_DECLARATION.test(s)) {
      sawDeclaration = true;
      continue;
    }
    return false;
  }
  return sawDeclaration;
}
