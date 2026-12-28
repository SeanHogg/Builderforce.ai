/**
 * THE placeholder table — unfinished work written into code, matched the same way on every
 * surface: the Brain's per-write guard (`packages/brain-embedded/src/placeholderGuard.ts`) and the cloud's
 * finish scan (`api/.../scanForPlaceholders.ts`) both call {@link findPlaceholders}.
 *
 * Two scopes, one table:
 *  - `comment` patterns are tested only against the COMMENT part of a line, because the same
 *    words in a string are product copy (`placeholder="For now, search by name"`);
 *  - `any` patterns are structural or announce themselves outright (`throw new Error('not
 *    implemented')`, a merge-conflict marker) and are tested against the whole text.
 *
 * Precision over recall: each pattern is narrow enough that ordinary finished code does not trip
 * it. Pure: no I/O, no clock.
 */

export type PlaceholderScope = "comment" | "any";

export interface PlaceholderPattern {
  /** Names the smell, so the agent gets an actionable reason. */
  label: string;
  re: RegExp;
  scope: PlaceholderScope;
}

/** One placeholder line and the pattern that named it. */
export interface PlaceholderMatch {
  label: string;
  /** The offending line, trimmed and capped. */
  line: string;
}

const LINE_CAP = 160;

export const PLACEHOLDER_PATTERNS: readonly PlaceholderPattern[] = [
  // --- Comments that say "this is not done" (the Brain's table). ---
  { label: "unfinished-work comment", scope: "comment", re: /\b(?:TODO|FIXME|XXX)\b/ },
  { label: "for-now comment", scope: "comment", re: /\bfor now\b/i },
  { label: "proper-implementation aside", scope: "comment", re: /\b(?:a|the) (?:proper|real|full) implementation (?:would|should|will)\b/i },
  { label: "not-wired comment", scope: "comment", re: /\bnot (?:yet )?wired\b/i },
  // The model's own reasoning left in the source — it was talking to itself, not documenting the code.
  { label: "model reasoning left in source", scope: "comment", re: /\blet me\b/i },
  { label: "model reasoning left in source", scope: "comment", re: /\bI'll\b/ },

  // --- Announced stubs (the cloud's table). ---
  { label: "placeholder stub comment", scope: "any", re: /\bplaceholder\s+(for|implementation|function|until|that|version)\b|\/\/\s*placeholder\b|\bis\s+(?:just\s+)?a\s+placeholder\b/i },
  { label: '"in a real …" stub aside', scope: "any", re: /\bin\s+a\s+real\s+(system|implementation|scenario|app|application|world|setup|project|service|codebase)\b/i },
  { label: '"in production this would" stub', scope: "any", re: /\bin\s+production,?\s+(?:this|you|the|we|it)\b[^.\n]{0,40}\b(would|will|should|must)\b/i },
  { label: '"assuming … exists/defined" hand-wave', scope: "any", re: /\bassuming\b[^.\n]{0,70}\b(exist|exists|defined|imported|already|globally|elsewhere)\b/i },
  { label: "not-implemented stub", scope: "any", re: /\bnot\s+implemented\b|\bnotimplemented\b|\bunimplemented\b/i },
  { label: "simulated I/O stub", scope: "any", re: /\b(simulate|simulating|simulates|simulation)\b[^.\n]{0,30}\b(email|send|network|api|latency|delay|fetch|request|call|response)\b|\bfor\s+this\s+simulation\b/i },
  { label: '"replace with actual" token', scope: "any", re: /\b(to\s+be\s+replaced|replace\s+(?:this\s+)?with\s+(?:the\s+)?actual|substituted?\s+with\s+(?:the\s+)?actual|replace\s+with\s+real)\b/i },
  { label: "bracketed placeholder token", scope: "any", re: /\[(platform\s+name|your[\s_-][a-z ]+|todo|placeholder|insert[\s_-][a-z ]+)\]/i },
  { label: "mock value stub", scope: "any", re: /\b(mock|dummy|fake|stub(?:bed)?)\s+(email|data|response|value|implementation|return|account|user|result)\b|\breturn\s+(?:a\s+)?mock\b/i },

  // --- Structural tells: stubs that do NOT announce themselves in a comment. ---
  // A thrown not-implemented/TODO/stub error — unambiguously unfinished.
  { label: "not-implemented throw", scope: "any", re: /\bthrow\s+new\s+\w*Error\s*\([^)]*\b(not[\s_-]?implemented|unimplemented|not\s+yet|todo|stub)\b|\bNotImplementedError\b/i },
  // `return null/undefined/{}/[]/"" as SomeType` — an empty value cast purely to satisfy a return signature.
  { label: "type-cast empty return", scope: "any", re: /\breturn\s+(?:null|undefined|\{\s*\}|\[\s*\]|''|""|``|0|false)\s+as\b/i },
  // A leftover work marker in code the agent just wrote for a task it calls done.
  { label: "TODO/FIXME marker", scope: "any", re: /(?:\/\/|\/\*|\*)\s*(?:todo|fixme)\b/i },
  // An empty body on a function/arrow with a non-void return type: it can't return what it promises.
  // The `= {}` guard means typed object-literal assignments don't match; requiring the empty braces at
  // end-of-line means a `Record<string, {}>` return type doesn't.
  { label: "empty typed function body", scope: "any", re: /:\s*(?!void\b|Promise<\s*void\s*>|never\b|undefined\b|unknown\b|any\b)[A-Za-z_][\w.<>,\[\] |]*\s*(?:=>\s*)?\{\s*\}[ \t]*$/m },
  // Hard-coded reserved-example data / obvious secret placeholders standing in for a real value or lookup.
  { label: "placeholder example/secret literal", scope: "any", re: /@example\.(?:com|org|net)\b|['"`][^'"`]{0,40}(?:your[-_ ]?(?:api[-_ ]?key|token|secret)|xxxx+)[^'"`]{0,40}['"`]/i },
  // An unresolved git merge-conflict marker: seven `<` at line start followed by whitespace never occurs in finished source.
  { label: "unresolved merge-conflict marker", scope: "any", re: /^<{7}[ \t].*$[\s\S]*?^>{7}[ \t]/m },
];

/** Every pattern as a global matcher, built once. */
const GLOBAL: ReadonlyArray<{ pattern: PlaceholderPattern; re: RegExp }> = PLACEHOLDER_PATTERNS.map((pattern) => ({
  pattern,
  re: new RegExp(pattern.re.source, pattern.re.flags.includes("g") ? pattern.re.flags : `${pattern.re.flags}g`),
}));

/** The comment part of one source line, or null when the line carries none. */
function commentOf(line: string): string | null {
  const t = line.trim();
  if (t.startsWith("//") || t.startsWith("#") || t.startsWith("*") || t.startsWith("/*")) return t;
  const slash = line.indexOf("//");
  // `://` is a URL, not a comment.
  if (slash > 0 && line[slash - 1] !== ":") return line.slice(slash);
  return null;
}

function lineAt(text: string, index: number): string {
  const start = text.lastIndexOf("\n", index - 1) + 1;
  const end = text.indexOf("\n", index);
  return text.slice(start, end < 0 ? text.length : end).replace(/\r$/, "").trim().slice(0, LINE_CAP);
}

/**
 * Every placeholder line in `text` with the label that named it, in source order. A line more
 * than one pattern names is reported once per distinct label.
 */
export function findPlaceholders(text: string): PlaceholderMatch[] {
  const found: Array<PlaceholderMatch & { at: number }> = [];
  const seen = new Set<string>();
  const add = (label: string, line: string, at: number): void => {
    const key = `${label}\u0000${line}`;
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ label, line, at });
  };
  let offset = 0;
  for (const raw of text.split("\n")) {
    const comment = commentOf(raw);
    if (comment) {
      for (const { pattern, re } of GLOBAL) {
        if (pattern.scope !== "comment") continue;
        re.lastIndex = 0;
        if (re.test(comment)) add(pattern.label, raw.replace(/\r$/, "").trim().slice(0, LINE_CAP), offset);
      }
    }
    offset += raw.length + 1;
  }
  for (const { pattern, re } of GLOBAL) {
    if (pattern.scope !== "any") continue;
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) add(pattern.label, lineAt(text, m.index ?? 0), m.index ?? 0);
  }
  return found.sort((a, b) => a.at - b.at).map(({ label, line }) => ({ label, line }));
}

/** The distinct labels present in `text` (what the cloud's finish scan reports per file). */
export function detectPlaceholderMarkers(text: string): string[] {
  return [...new Set(findPlaceholders(text).map((m) => m.label))];
}

/** The distinct placeholder lines in `text` — the unit the Brain's ledger compares writes in. */
export function placeholderLines(text: string): string[] {
  return [...new Set(findPlaceholders(text).map((m) => m.line))];
}
