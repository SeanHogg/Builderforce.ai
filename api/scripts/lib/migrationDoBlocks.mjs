/**
 * THE reading of the table DDL a migration issues from inside a `DO $$ … $$` block.
 *
 * Most such blocks only wrap a static statement in a guard — `IF NOT EXISTS (… pg_constraint …) THEN
 * ALTER TABLE … ADD CONSTRAINT … FOREIGN KEY …; END IF;`, a `BEGIN … EXCEPTION WHEN duplicate_object`
 * block — and that statement is plain SQL the caller can read like any top-level one. What cannot be
 * read is DDL BUILT at run time (`EXECUTE 'ALTER TABLE …'`, `EXECUTE format('ALTER TABLE %I …', …)`):
 * its table and column names exist only when the block runs. Those pieces are returned as `dynamic`,
 * never guessed.
 *
 * Lexical, like every migration guard here: the body is split on its top-level semicolons
 * (`splitSqlStatements`, quote- and dollar-quote-aware) and each piece's statement is taken from the
 * first `ALTER TABLE` / `CREATE TABLE` / `DROP TABLE` that opens it or follows a PL/pgSQL keyword that
 * starts a statement (`BEGIN`, `THEN`, `ELSE`, `LOOP`). A keyword inside a string literal follows a
 * quote, never one of those, so `EXECUTE '…ALTER TABLE…'` is not mistaken for a static statement.
 */
import { splitSqlStatements } from './splitSqlStatements.mjs';

/** `DO [LANGUAGE x] $tag$ body $tag$ [LANGUAGE x]` → its body; null when `sql` is not a DO block. */
export function doBlockBody(sql) {
  const m = /^do\s+(?:language\s+\w+\s+)?(\$\w*\$)([\s\S]*)\1(?:\s+language\s+\w+)?\s*;?\s*$/i.exec(sql.trim());
  return m ? m[2] : null;
}

/** A piece's static table statement: from its first table-DDL keyword at a statement start. */
const STATIC_TABLE_DDL_RE = /(^|\b(?:begin|then|else|loop)\s+)((?:alter|drop)\s+table\b|create\s+(?:unlogged\s+)?table\b)/i;
/** DDL that adds or removes a key: a reference, a key constraint, or a column or table drop. */
const KEY_CHANGE_RE = /\breferences\s|\bforeign\s+key|\bdrop\s+(?:constraint|column|table)\b/i;
/**
 * DDL a foreign-key reading cares about: {@link KEY_CHANGE_RE} plus TABLE renames, which move a key.
 * A type, index or sequence rename moves none.
 */
export const KEY_DDL_RE = /\breferences\s|\bforeign\s+key|\bdrop\s+(?:constraint|column|table)\b|\balter\s+table\b[^;]*\brename\b/i;
const EXECUTE_RE = /\bexecute\b/i;

/** Comments blanked out of SQL text (`--` to end of line, block comments), trimmed. */
export const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, '').trim();
/** Single-quoted and dollar-quoted literals blanked out, so a catalog lookup's `'FOREIGN KEY'` is not read as DDL. */
const withoutLiterals = (text) => text.replace(/'(?:[^']|'')*'/g, "''").replace(/(\$\w*\$)[\s\S]*?\1/g, "''");

const CONSTANT_EXECUTE_RE = /(?:^|\b(?:begin|then|else|loop)\s+)execute\s+(?:'((?:[^']|'')*)'|(\$\w*\$)([\s\S]*)\2)\s*$/i;

/**
 * The SQL of an `EXECUTE` whose argument is ONE constant literal (`EXECUTE 'DROP TABLE t'`,
 * `EXECUTE $q$…$q$`) — static SQL however it is spelled; null for anything else, including a literal
 * that is concatenated or formatted, which is built at run time.
 */
export function constantExecuteSql(piece) {
  const m = CONSTANT_EXECUTE_RE.exec(piece);
  if (!m) return null;
  return (m[1] !== undefined ? m[1].replace(/''/g, "'") : m[3]).trim();
}

/**
 * The table DDL one DO block issues, in body order.
 *
 * @param {string} body the block's body, as {@link doBlockBody} returns it
 * @returns {{ statements: string[], dynamic: Array<{ text: string, renameOnly: boolean }>, unrecognised: string[] }}
 *   `statements` — static `ALTER/CREATE/DROP TABLE` statements, without their trailing `;`;
 *   `dynamic` — `EXECUTE`-built key DDL (`renameOnly` when all it does is rename);
 *   `unrecognised` — static key DDL in a shape this reading does not open (reported, never guessed).
 */
export function doBlockTableStatements(body) {
  const statements = [];
  const dynamic = [];
  const unrecognised = [];
  for (const raw of splitSqlStatements(body)) {
    const piece = withoutComments(raw).trim();
    if (!piece) continue;
    const constant = constantExecuteSql(piece);
    if (constant !== null) {
      if (STATIC_TABLE_DDL_RE.test(constant)) statements.push(constant);
      continue;
    }
    if (EXECUTE_RE.test(withoutLiterals(piece))) {
      if (KEY_DDL_RE.test(piece)) dynamic.push({ text: piece, renameOnly: !KEY_CHANGE_RE.test(piece) });
      continue;
    }
    const m = STATIC_TABLE_DDL_RE.exec(piece);
    if (m) {
      statements.push(piece.slice(m.index + m[1].length).trim());
      continue;
    }
    if (KEY_DDL_RE.test(withoutLiterals(piece))) unrecognised.push(piece);
  }
  return { statements, dynamic, unrecognised };
}
