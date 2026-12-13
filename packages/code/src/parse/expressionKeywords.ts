/**
 * expressionKeywords.ts - the keywords after which an EXPRESSION starts (so a `/` begins a regex and a `<` may begin a JSX
 * element). ONE base set; each consumer adds only what is genuinely its own. Pure.
 */

/** Keywords after which an expression starts. */
export const EXPRESSION_KEYWORDS: ReadonlySet<string> = new Set([
  "return", "yield", "await", "case", "else", "in", "of", "typeof", "void", "throw", "do",
]);

/** Operator keywords whose operand is an expression too (`new <T/>`, `x instanceof /re/`). */
export const OPERATOR_KEYWORDS: ReadonlySet<string> = new Set(["instanceof", "new", "delete"]);

/** The base set plus operator keywords: what the lexers use to tell a regex or an element from a division or a comparison. */
export const EXPRESSION_OR_OPERATOR_KEYWORDS: ReadonlySet<string> = new Set([...EXPRESSION_KEYWORDS, ...OPERATOR_KEYWORDS]);
