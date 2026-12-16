/**
 * THE one PGlite-compatibility rewrite every PGlite test shares: the full-schema harness
 * (`./pgliteSchema`) and the per-migration fixtures (e.g. run-delta) both go through it.
 */

/**
 * Rewrite SQL written for Neon so PGlite (which ships no pgvector) can apply it:
 *
 *  - `CREATE EXTENSION ... vector` becomes a no-op, since PGlite has no such extension to load. The name must be `vector`
 *    exactly (never `vectorscale`), and only the statement's own options (`WITH`, `SCHEMA`, `VERSION`, `CASCADE`) and its `;`
 *    go with it, so an unterminated statement never swallows the SQL after it;
 *  - every pgvector type becomes `text`: `vector(N)` and `halfvec(N)` anywhere in the SQL, and the bare dimensionless
 *    `vector` / `halfvec` only in a TYPE position:
 *      - after `::` (`NULL::vector`, `'[1,2]'::vector[]`);
 *      - after `AS` inside `CAST(…)` (`CAST(x AS vector)`, `CAST(x AS vector[])`);
 *      - after `RETURNS` or `RETURNS SETOF`;
 *      - after `TYPE` (`ALTER COLUMN e TYPE vector`), or as a domain's base type (`CREATE DOMAIN d AS vector`);
 *      - after a column or argument name in a definition list (`(e vector`, `, e vector`, `, IN e vector`,
 *        `ADD COLUMN e vector`) and followed by the end of that definition;
 *      - as an unnamed argument of a routine signature (`CREATE FUNCTION f(text, vector)`, `DROP FUNCTION f(vector)`),
 *        and only there: `ON m (vector)` and `INSERT INTO m (id, vector)` are column lists and are kept;
 *      - as a plpgsql variable's type in a `DECLARE` section (`DECLARE v vector; w CONSTANT halfvec := …`).
 *    Each may be schema-qualified by ANY schema, quoted or not (`public.vector`, `extensions.vector(3)`, `"public"."vector"`);
 *  - every vector-only index (`USING hnsw` / `USING ivfflat`) is dropped.
 *
 * LEXING. String literals and comments are masked first, so no rewrite reaches inside one: a `'… vector …'` value or a
 * `-- a vector column` note is kept byte for byte. Strings follow Postgres: `''` doubles a quote, and inside an escape
 * string (`E'…'`) a backslash escapes the next character. Block comments nest, as they do in Postgres: an opener inside
 * one needs its own closer. A dollar-quoted body (`$$…$$`, `$tag$…$tag$`) is cut out whole, so an apostrophe inside one
 * never pairs with a quote after it, and its inside is rewritten ON ITS OWN by this same function before it is masked:
 * a `DO $$ … $$` block or a function body holds DDL and declarations whose types must be rewritten too (plpgsql resolves
 * a declared type when the function is created). A dollar-quoted VALUE that is prose (`COMMENT … IS $$ … $$`) is
 * rewritten by the same rules.
 *
 * NAMES ARE LEFT ALONE. An unquoted column or alias NAMED `vector` is not a type position. A `, name vector` pair is a
 * definition only inside brackets that do not open a query: at the top level, or inside `(SELECT …` / `(WITH …` /
 * `(VALUES …`, it is a select-list alias (`SELECT a, e vector FROM m`) and is kept. Likewise `AS vector` is a cast only
 * when its innermost bracket is `CAST(`; `(SELECT e AS vector)` keeps its alias. Brackets inside a quoted identifier
 * (`"a(b"`) are counted as brackets: a limitation of a rewriter that is not a parser, and no schema uses such a name.
 *
 * WHY THAT IS SAFE. Only approximate-nearest-neighbour reads use those columns and
 * indexes, and nothing a PGlite test drives issues one: the bench and the run-delta
 * tests write and read rows by id, and embeddings are null or opaque there. A `text`
 * column still accepts the NULL or the serialised value a writer binds. A test that
 * needs real vector search cannot run on PGlite and must not use this.
 *
 * `tsvector` / `to_tsvector` are untouched (no word boundary before `vector` inside them), and so are operator classes
 * (`vector_cosine_ops`: `_` is a word character). A quoted bare `"vector"` in a name position is left alone.
 */

/**
 * Where a lexeme starts: a quoted identifier (consumed so a `'` inside it is not misread; never masked), an escape string,
 * a plain string, a line comment, a block-comment opener, or a dollar-quote tag (a tag is an identifier without `$`, and
 * never follows an identifier character, so `a$b$` and `$1` are not tags). Block comments and dollar bodies are closed by
 * hand, since one nests and the other ends at its own tag.
 */
const LEXEME_SOURCE =
  String.raw`"(?:[^"]|"")*"|(?<![\w$])[Ee]'(?:[^'\\]|\\[\s\S]|'')*'|'(?:[^']|'')*'|--[^\n]*|\/\*|` +
  String.raw`(?<![\w$])\$(?:(?:[A-Za-z_]|[^\x00-\x7f])(?:\w|[^\x00-\x7f])*)?\$`;
const STRING_MARK = '\u0000';
const COMMENT_MARK = '\u0001';
/** A masked string or dollar body (`\u0000N\u0000`) or comment (`\u0001N\u0001`). */
const MASKED = /([\u0000\u0001])(\d+)\1/g;

/** Whitespace, or a masked comment standing where whitespace would. */
const WS = String.raw`(?:\s|\u0001\d+\u0001)`;
const IDENT = String.raw`(?:"(?:[^"]|"")+"|(?!(?:COLUMN|CONSTRAINT|PRIMARY|UNIQUE|CHECK|FOREIGN|EXCLUDE)\b)[A-Za-z_][\w$]*)`;
/** An optional schema prefix, any schema, quoted or not. */
const SCHEMA = String.raw`(?:(?:"(?:[^"]|"")+"|[A-Za-z_][\w$]*)\s*\.\s*)?`;
const NAME = String.raw`(?:"(?:vector|halfvec)"|(?:vector|halfvec)\b)`;
/** What may follow a type in a column definition (or `ALTER COLUMN … TYPE`, or a domain's base type). */
const FOLLOW = String.raw`(?=${WS}*(?:\[|[,;)]|$|(?:NOT|NULL|DEFAULT|PRIMARY|UNIQUE|REFERENCES|CHECK|CONSTRAINT|COLLATE|GENERATED|USING)\b))`;
/** A function argument's mode, which may stand before its name. */
const ARG_MODE = String.raw`(?:(?:INOUT|IN|OUT|VARIADIC)${WS}+)?`;

/** The bare type right after `lead` (captured and kept); `follow` is checked after it. The type itself becomes `text`. */
const bareTypeAfter = (lead: string, follow = '', flags = 'gi'): RegExp =>
  new RegExp(String.raw`(${lead})${SCHEMA}${NAME}(?!\s*\()${follow}`, flags);

const PGVECTOR_EXTENSION = new RegExp(
  String.raw`CREATE${WS}+EXTENSION${WS}+(?:IF${WS}+NOT${WS}+EXISTS${WS}+)?(?:"vector"|vector(?![\w$]))` +
  String.raw`(?:${WS}+(?:WITH|CASCADE|SCHEMA${WS}+${IDENT}|VERSION${WS}+(?:${IDENT}|\u0000\d+\u0000)))*(?:${WS}*;)?`,
  'gi',
);
const PGVECTOR_SIZED = new RegExp(String.raw`(?<![\w$"])${SCHEMA}${NAME}\s*\(\s*\d+\s*\)`, 'gi');
const PGVECTOR_CAST = bareTypeAfter(String.raw`::${WS}*`);
const PGVECTOR_CAST_AS = bareTypeAfter(String.raw`\bAS${WS}+`, String.raw`(?=${WS}*(?:\[[^\]]*\]${WS}*)*\))`);
const PGVECTOR_RETURNS = bareTypeAfter(String.raw`\bRETURNS${WS}+(?:SETOF${WS}+)?`);
const PGVECTOR_DOMAIN = bareTypeAfter(String.raw`\bDOMAIN${WS}+${SCHEMA}${IDENT}${WS}+(?:AS${WS}+)?`, FOLLOW, 'gim');
const PGVECTOR_COLUMN = bareTypeAfter(
  String.raw`\bTYPE${WS}+|\bADD${WS}+(?:COLUMN${WS}+)?(?:IF${WS}+NOT${WS}+EXISTS${WS}+)?${IDENT}${WS}+|[(,]${WS}*${ARG_MODE}${IDENT}${WS}+`,
  FOLLOW,
  'gim',
);
/** An unnamed argument (`f(text, vector)`, `DROP FUNCTION f(vector)`): kept only inside a routine's signature. */
const PGVECTOR_UNNAMED_ARG = bareTypeAfter(String.raw`[(,]${WS}*${ARG_MODE}`, FOLLOW, 'gim');
/** A plpgsql `DECLARE` section, up to its `BEGIN` (or the end, when there is none). */
const DECLARE_SECTION = /\bDECLARE\b[\s\S]*?(?:\bBEGIN\b|$)/gi;
/** A variable's type inside a `DECLARE` section: after `DECLARE` or `;`, a name, and an optional `CONSTANT`. */
const PGVECTOR_DECLARED = bareTypeAfter(
  String.raw`(?:\bDECLARE|;)${WS}*${IDENT}${WS}+(?:CONSTANT${WS}+)?`,
  String.raw`(?=${WS}*(?:\[|;|:=|=|(?:NOT|DEFAULT|COLLATE)\b))`,
);
const VECTOR_INDEX = /CREATE\s+(?:UNIQUE\s+)?INDEX[^;]*?USING\s+"?(?:hnsw|ivfflat)"?[^;]*;?/gi;
/** A bracket that opens a query, whose `, name vector` pairs are select-list aliases. */
const OPENS_QUERY = new RegExp(String.raw`^${WS}*(?:SELECT|WITH|VALUES)\b`, 'i');
/** The text right before a `CAST(` bracket. */
const BEFORE_CAST = new RegExp(String.raw`\bCAST${WS}*$`, 'i');
/** The text right before a routine's argument bracket: `FUNCTION name(`, `PROCEDURE name(`, `AGGREGATE name(`. */
const BEFORE_SIGNATURE = new RegExp(String.raw`\b(?:FUNCTION|PROCEDURE|AGGREGATE)${WS}+(?:IF${WS}+EXISTS${WS}+)?${SCHEMA}${IDENT}${WS}*$`, 'i');

/** The index of the innermost bracket still open at `offset`, or -1 at the top level. */
function enclosingBracket(code: string, offset: number): number {
  let depth = 0;
  for (let i = offset - 1; i >= 0; i--) {
    if (code[i] === ')') depth++;
    else if (code[i] === '(' && depth-- === 0) return i;
  }
  return -1;
}

/** True when `offset` is in a select list: at the top level, or inside a bracket that opens a query. */
function inQueryList(code: string, offset: number): boolean {
  const open = enclosingBracket(code, offset);
  return open < 0 || OPENS_QUERY.test(code.slice(open + 1));
}

/** True when `offset` is directly inside a `CAST(` bracket. */
function inCast(code: string, offset: number): boolean {
  const open = enclosingBracket(code, offset);
  return open >= 0 && BEFORE_CAST.test(code.slice(Math.max(0, open - 64), open));
}

/** True when the match at `offset` (led by `(` or `,`) is an argument of a routine signature, not a column list. */
function inSignature(code: string, offset: number, lead: string): boolean {
  const open = lead.startsWith('(') ? offset : enclosingBracket(code, offset);
  return open >= 0 && BEFORE_SIGNATURE.test(code.slice(Math.max(0, open - 256), open));
}

/** The end of the block comment whose body starts at `from`: Postgres nests them. Unterminated runs to the end. */
function blockCommentEnd(sql: string, from: number): number {
  const delimiter = /\/\*|\*\//g;
  delimiter.lastIndex = from;
  let depth = 1;
  for (let m = delimiter.exec(sql); m; m = delimiter.exec(sql)) {
    depth += m[0] === '/*' ? 1 : -1;
    if (depth === 0) return delimiter.lastIndex;
  }
  return sql.length;
}

/** Mask every string, comment and dollar body as `<mark>N<mark>`, pushing the original (a dollar body rewritten) to `masked`. */
function maskLexemes(sql: string, masked: string[]): string {
  const lexer = new RegExp(LEXEME_SOURCE, 'g');
  let out = '';
  let last = 0;
  for (let m = lexer.exec(sql); m; m = lexer.exec(sql)) {
    const start = m.index;
    const head = m[0];
    if (head.startsWith('"')) continue;
    let end = lexer.lastIndex;
    let lexeme = head;
    let mark = head.startsWith('--') ? COMMENT_MARK : STRING_MARK;
    if (head === '/*') {
      end = blockCommentEnd(sql, end);
      lexeme = sql.slice(start, end);
      mark = COMMENT_MARK;
    } else if (head.startsWith('$')) {
      const close = sql.indexOf(head, end);
      const bodyEnd = close < 0 ? sql.length : close;
      lexeme = head + pgliteCompatibleSql(sql.slice(end, bodyEnd)) + (close < 0 ? '' : head);
      end = close < 0 ? sql.length : close + head.length;
    }
    masked.push(lexeme);
    out += `${sql.slice(last, start)}${mark}${masked.length - 1}${mark}`;
    last = end;
    lexer.lastIndex = end;
  }
  return out + sql.slice(last);
}

export function pgliteCompatibleSql(sql: string): string {
  const masked: string[] = [];
  const toText = (_m: string, lead: string) => `${lead}text`;
  return maskLexemes(sql, masked)
    .replace(PGVECTOR_EXTENSION, '')
    .replace(PGVECTOR_SIZED, 'text')
    .replace(PGVECTOR_CAST, toText)
    .replace(PGVECTOR_CAST_AS, (m: string, lead: string, offset: number, code: string) => (inCast(code, offset) ? `${lead}text` : m))
    .replace(PGVECTOR_RETURNS, toText)
    .replace(PGVECTOR_DOMAIN, toText)
    .replace(PGVECTOR_COLUMN, (m: string, lead: string, offset: number, code: string) =>
      lead.startsWith(',') && inQueryList(code, offset) ? m : `${lead}text`)
    .replace(PGVECTOR_UNNAMED_ARG, (m: string, lead: string, offset: number, code: string) =>
      inSignature(code, offset, lead) ? `${lead}text` : m)
    .replace(DECLARE_SECTION, (section: string) => section.replace(PGVECTOR_DECLARED, toText))
    .replace(VECTOR_INDEX, '')
    .replace(MASKED, (_m, _mark: string, index: string) => masked[Number(index)]!);
}
