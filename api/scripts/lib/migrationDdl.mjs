/**
 * THE lexical reading of migration DDL shared by the guards: the top-level comma split of a
 * definition list, a column clause's `REFERENCES`, and the foreign keys a track's migrations
 * leave LIVE once every one of them has run.
 *
 * `check-migrations.mjs` (the FK type guard and the seed guard) reads the first two; the
 * fresh-schema foreign-key check (`migrationOnlyForeignKeys.mjs` and the full-schema PGlite test)
 * reads the third. One reading, so the guards and the bootstrap cannot disagree about what a
 * migration declared.
 *
 * Lexical and forgiving, like every guard here. A `DO $$ … $$` block's static table DDL is read in
 * place (`migrationDoBlocks.mjs`), and a file's `-- @schema-drift-rename-*` directives
 * (`schemaDriftRenames.mjs`) stand for the renames its DO block makes dynamically. What it does NOT
 * read is reported in `unparsed`, never guessed: DDL built with `EXECUTE`, and DDL in a function body.
 */
import { doBlockBody, doBlockTableStatements, KEY_DDL_RE, withoutComments } from './migrationDoBlocks.mjs';
import { readRenameDirectives } from './schemaDriftRenames.mjs';
import { splitSqlStatements } from './splitSqlStatements.mjs';

/**
 * Split a definition list on TOP-LEVEL commas only, so `NUMERIC(10,2)` and `PRIMARY KEY (a, b)`
 * stay one clause and a multi-column `ALTER TABLE … ADD COLUMN a …, ADD COLUMN b …` is one clause
 * per action. Reading either as "everything up to the next `;`" attributes one column's
 * `REFERENCES` (or `DEFAULT`) to the previous column.
 */
export function splitTopLevelCommas(body) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) { out.push(body.slice(start, i)); start = i + 1; }
  }
  out.push(body.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** The `REFERENCES t(c)` a column clause carries, or null. */
export function readColumnReference(clause) {
  const colM = /^["']?(\w+)["']?\s+([\s\S]+)$/.exec(clause.trim());
  if (!colM) return null;
  const ref = /references\s+["']?(\w+)["']?\s*\(\s*["']?(\w+)["']?\s*\)/i.exec(colM[2]);
  if (!ref) return null;
  return { column: colM[1].toLowerCase(), refTable: ref[1].toLowerCase(), refColumn: ref[2].toLowerCase() };
}

/**
 * The type token(s) at the start of a column definition, stopping BEFORE the
 * constraint keywords that follow it (`NOT NULL`, `PRIMARY KEY`, `REFERENCES`,
 * `DEFAULT`…). Handles the multi-word Postgres spellings; everything else is a
 * single identifier.
 */
const TYPE_TOKEN_RE =
  /^(character\s+varying|double\s+precision|timestamp\s+with(?:out)?\s+time\s+zone|time\s+with(?:out)?\s+time\s+zone|bit\s+varying|[A-Za-z]\w*)\s*(\([^)]*\))?/i;

/** Postgres type aliases folded to one canonical name, so `INT4`/`INTEGER`/`SERIAL`
 *  and `VARCHAR(36)`/`CHARACTER VARYING` compare as equal rather than as drift. */
export function canonicalSqlType(raw) {
  const m = TYPE_TOKEN_RE.exec(raw.trim());
  // Unparseable → return something that can never match, so the caller's
  // "target not found" path skips it rather than reporting a phantom mismatch.
  if (!m) return '';
  const bare = m[1].toLowerCase().replace(/\s+/g, ' ');
  const ALIASES = {
    int: 'integer', int4: 'integer', integer: 'integer',
    serial: 'integer', serial4: 'integer',
    int8: 'bigint', bigint: 'bigint', bigserial: 'bigint', serial8: 'bigint',
    int2: 'smallint', smallint: 'smallint', smallserial: 'smallint',
    varchar: 'varchar', 'character varying': 'varchar', char: 'varchar', 'character': 'varchar',
    text: 'text',
    uuid: 'uuid',
    bool: 'boolean', boolean: 'boolean',
  };
  return ALIASES[bare] ?? bare;
}

/**
 * FK compatibility as Postgres actually enforces it: the types must be comparable.
 * `varchar` vs `text` IS allowed (both are string types with an equality operator);
 * `integer` vs `varchar` is not. Kept deliberately narrow — it exists to catch the
 * fatal mismatch, not to police style.
 */
export function fkTypesCompatible(a, b) {
  if (!a || !b) return true; // unparseable side — never fail on a guess
  if (a === b) return true;
  const STRINGY = new Set(['varchar', 'text']);
  if (STRINGY.has(a) && STRINGY.has(b)) return true;
  const INTY = new Set(['integer', 'bigint', 'smallint']);
  if (INTY.has(a) && INTY.has(b)) return true; // Postgres permits int-family FKs
  return false;
}

/** Postgres's identifier limit (NAMEDATALEN - 1). */
const MAX_IDENTIFIER = 63;

/**
 * The name Postgres gives an unnamed foreign key: `<table>_<col>[_<col>…]_fkey`, shortened as
 * `makeObjectName` does — the longer of the two parts loses a character at a time until it fits.
 */
export function defaultForeignKeyName(table, columns) {
  const name2 = columns.join('_');
  const avail = MAX_IDENTIFIER - 'fkey'.length - 2;
  let n1 = table.length;
  let n2 = name2.length;
  while (n1 + n2 > avail) {
    if (n1 > n2) n1--;
    else n2--;
  }
  return `${table.slice(0, n1)}_${name2.slice(0, n2)}_fkey`;
}

const IDENT = String.raw`(?:"?public"?\.)?"?(\w+)"?`;
const ON_DELETE_RE = /on\s+delete\s+(cascade|set\s+null|set\s+default|restrict|no\s+action)/i;
const REFERENCES_RE = new RegExp(String.raw`references\s+${IDENT}\s*(?:\(([^)]*)\))?`, 'i');
const identList = (text) => text.split(',').map((c) => c.trim().replace(/"/g, '').toLowerCase()).filter(Boolean);

/** `REFERENCES t[(c, …)] [ON DELETE x]` → its target and delete rule; null when the text has none. */
function readReferences(text) {
  const ref = REFERENCES_RE.exec(text);
  if (!ref) return null;
  const onDelete = ON_DELETE_RE.exec(text)?.[1].toLowerCase().replace(/\s+/g, ' ') ?? 'no action';
  return { refTable: ref[1].toLowerCase(), refColumns: ref[2] ? identList(ref[2]) : ['id'], onDelete };
}

/** A table-level `[CONSTRAINT n] FOREIGN KEY (cols) REFERENCES …` clause, or null. */
function readTableForeignKey(table, clause) {
  const m = /^(?:constraint\s+"?(\w+)"?\s+)?foreign\s+key\s*\(([^)]*)\)\s*([\s\S]*)$/i.exec(clause.trim());
  if (!m) return null;
  const refs = readReferences(m[3]);
  if (!refs) return null;
  const columns = identList(m[2]);
  return { name: m[1]?.toLowerCase() ?? defaultForeignKeyName(table, columns), table, columns, ...refs };
}

/** A column clause's inline `[CONSTRAINT n] REFERENCES …`, or null. */
function readColumnForeignKey(table, column, rest) {
  const refs = readReferences(rest);
  if (!refs) return null;
  const named = /constraint\s+"?(\w+)"?\s+references/i.exec(rest)?.[1]?.toLowerCase();
  return { name: named ?? defaultForeignKeyName(table, [column]), table, columns: [column], ...refs };
}

/** The body between the first `(` at or after `from` and its matching `)`; null when unbalanced. */
function parenBody(text, from) {
  const open = text.indexOf('(', from);
  if (open === -1) return null;
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return text.slice(open + 1, i);
  }
  return null;
}

const CONSTRAINT_CLAUSE_RE = /^(primary\s+key|unique|check|exclude|like)\b/i;
const fkIdentity = (fk) => `${fk.table}|${fk.columns.join(',')}|${fk.refTable}`;

/**
 * The foreign keys ONE track's migrations leave live, in apply order: inline and table-level
 * `REFERENCES` in `CREATE TABLE`, `ALTER TABLE … ADD [COLUMN] … REFERENCES`, `ADD [CONSTRAINT n]
 * FOREIGN KEY`, minus every `DROP CONSTRAINT`, `DROP COLUMN` and `DROP TABLE` that follows, with
 * `RENAME TO` / `RENAME COLUMN` / `RENAME CONSTRAINT` applied. A `CREATE TABLE IF NOT EXISTS` of a table that already
 * exists, and an `ADD COLUMN IF NOT EXISTS` of a known column, are no-ops, as they are in Postgres.
 *
 * @param {{ file: string, text: string }[]} sqlFiles in apply order
 * @returns {{ foreignKeys: Array<{ name: string, table: string, columns: string[], refTable: string, refColumns: string[], onDelete: string, file: string }>, tables: string[], unparsed: Array<{ file: string, reason: string }> }}
 *   `tables`: every table the track's own `CREATE TABLE` made and leaves existing once all of it has
 *   run. An `ALTER` of a table the track never created (another track's) does not count.
 */
export function collectLiveForeignKeys(sqlFiles) {
  const live = new Map(); // `${table}|${name}` -> fk
  const columnsOf = new Map(); // table -> Set<column> (also tables only ALTERed here)
  const created = new Set(); // tables this track's CREATE TABLE made, as renamed / dropped since
  const unparsed = [];

  const addColumn = (table, column) => {
    if (!columnsOf.has(table)) columnsOf.set(table, new Set());
    columnsOf.get(table).add(column);
  };
  // Every constraint is tracked by NAME, even when another of the same identity is live: Postgres
  // holds both, so a DROP of one name leaves the other. The result collapses each identity to its
  // first key (`firstPerIdentity`).
  const addForeignKey = (fk, file) => {
    if (!fk) return;
    const key = `${fk.table}|${fk.name}`;
    if (!live.has(key)) live.set(key, { ...fk, file });
  };
  const dropWhere = (predicate) => {
    for (const [key, fk] of [...live]) if (predicate(fk)) live.delete(key);
  };
  const renameTable = (from, to) => {
    for (const [key, fk] of [...live]) {
      if (fk.table !== from && fk.refTable !== from) continue;
      live.delete(key);
      const moved = { ...fk, table: fk.table === from ? to : fk.table, refTable: fk.refTable === from ? to : fk.refTable };
      live.set(`${moved.table}|${moved.name}`, moved);
    }
    if (columnsOf.has(from)) { columnsOf.set(to, columnsOf.get(from)); columnsOf.delete(from); }
    if (created.delete(from)) created.add(to);
  };
  const renameColumn = (table, from, to) => {
    for (const fk of live.values()) {
      if (fk.table === table) fk.columns = fk.columns.map((c) => (c === from ? to : c));
      if (fk.refTable === table) fk.refColumns = fk.refColumns.map((c) => (c === from ? to : c));
    }
    const cols = columnsOf.get(table);
    if (cols?.delete(from)) cols.add(to);
  };
  const renameConstraint = (table, from, to) => {
    const fk = live.get(`${table}|${from}`);
    if (!fk) return;
    live.delete(`${table}|${from}`);
    live.set(`${table}|${to}`, { ...fk, name: to });
  };

  /** One `<name> <type> … [REFERENCES …]` column clause of `table`. */
  const readColumnClause = (table, clause, file, ifNotExists) => {
    const m = /^"?(\w+)"?\s+([\s\S]+)$/.exec(clause);
    if (!m) return;
    const column = m[1].toLowerCase();
    if (ifNotExists && columnsOf.get(table)?.has(column)) return;
    addColumn(table, column);
    addForeignKey(readColumnForeignKey(table, column, m[2]), file);
  };

  const createTable = (sql, file) => {
    const m = new RegExp(String.raw`^create\s+(?:unlogged\s+)?table\s+(if\s+not\s+exists\s+)?${IDENT}\s*\(`, 'i').exec(sql);
    if (!m) return;
    const table = m[2].toLowerCase();
    if (m[1] && columnsOf.has(table)) return;
    const body = parenBody(sql, m.index + m[0].length - 1);
    if (body === null) return;
    columnsOf.set(table, new Set());
    created.add(table);
    for (const clause of splitTopLevelCommas(body)) {
      if (/^(constraint\s+"?\w+"?\s+)?foreign\s+key\b/i.test(clause)) addForeignKey(readTableForeignKey(table, clause), file);
      else if (/^constraint\b/i.test(clause) || CONSTRAINT_CLAUSE_RE.test(clause)) continue;
      else readColumnClause(table, clause, file, false);
    }
  };

  const alterTable = (sql, file, inBlock) => {
    const m = new RegExp(String.raw`^alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${IDENT}\s+([\s\S]*)$`, 'i').exec(sql);
    if (!m) return;
    const table = m[1].toLowerCase();
    // A DO block's guard (`IF to_regclass('public.t') IS NOT NULL`) skips the WHOLE statement when
    // the table does not exist yet: no column, no key (`ADD CONSTRAINT … FOREIGN KEY` included), and
    // the table never becomes known — or a later `CREATE TABLE IF NOT EXISTS` of it would read as a
    // no-op (0056 alters `agents` only if it exists; 0123 creates it).
    if (inBlock && !columnsOf.has(table)) return;
    const actions = m[2].trim();
    const renameTo = /^rename\s+to\s+"?(\w+)"?\s*$/i.exec(actions);
    if (renameTo) return renameTable(table, renameTo[1].toLowerCase());
    const renameCon = /^rename\s+constraint\s+"?(\w+)"?\s+to\s+"?(\w+)"?\s*$/i.exec(actions);
    if (renameCon) return renameConstraint(table, renameCon[1].toLowerCase(), renameCon[2].toLowerCase());
    const renameCol = /^rename\s+(?:column\s+)?"?(\w+)"?\s+to\s+"?(\w+)"?\s*$/i.exec(actions);
    if (renameCol) return renameColumn(table, renameCol[1].toLowerCase(), renameCol[2].toLowerCase());
    for (const action of splitTopLevelCommas(actions)) {
      let a;
      if ((a = /^add\s+(?=(constraint\s+"?\w+"?\s+)?foreign\s+key\b)([\s\S]+)$/i.exec(action))) {
        addForeignKey(readTableForeignKey(table, a[2]), file);
      } else if ((a = /^add\s+column\s+(if\s+not\s+exists\s+)?([\s\S]+)$/i.exec(action))) {
        readColumnClause(table, a[2].trim(), file, !!a[1]);
      } else if ((a = /^add\s+(?!constraint\b|primary\b|unique\b|check\b|exclude\b|foreign\b)([\s\S]+)$/i.exec(action))) {
        readColumnClause(table, a[1].trim(), file, false);
      } else if ((a = /^drop\s+constraint\s+(?:if\s+exists\s+)?"?(\w+)"?/i.exec(action))) {
        const name = a[1].toLowerCase();
        dropWhere((fk) => fk.table === table && fk.name === name);
      } else if ((a = /^drop\s+(?:column\s+)?(?:if\s+exists\s+)?"?(\w+)"?/i.exec(action))) {
        const column = a[1].toLowerCase();
        dropWhere((fk) => (fk.table === table && fk.columns.includes(column)) || (fk.refTable === table && fk.refColumns.includes(column)));
        columnsOf.get(table)?.delete(column);
      }
    }
  };

  const dropTable = (sql) => {
    const m = /^drop\s+table\s+(?:if\s+exists\s+)?([\s\S]+?)(?:\s+(?:cascade|restrict))?\s*$/i.exec(sql);
    if (!m) return;
    for (const raw of m[1].split(',')) {
      const table = raw.trim().replace(/^"?public"?\./i, '').replace(/"/g, '').toLowerCase();
      // The table's own keys go with it; a key INTO it needs CASCADE, which drops that key too.
      dropWhere((fk) => fk.table === table || fk.refTable === table);
      columnsOf.delete(table);
      created.delete(table);
    }
  };

  /** A `-- @schema-drift-rename-replace a -> b`: every table and column name containing `a`. */
  const replaceInNames = (from, to) => {
    const swap = (name) => name.split(from).join(to);
    for (const [key, fk] of [...live]) {
      live.delete(key);
      const moved = { ...fk, table: swap(fk.table), refTable: swap(fk.refTable), columns: fk.columns.map(swap), refColumns: fk.refColumns.map(swap) };
      live.set(`${moved.table}|${moved.name}`, moved);
    }
    for (const [table, cols] of [...columnsOf]) {
      columnsOf.delete(table);
      columnsOf.set(swap(table), new Set([...cols].map(swap)));
    }
    for (const table of [...created]) { created.delete(table); created.add(swap(table)); }
  };

  const readStatement = (sql, file, inBlock = false) => {
    if (/^create\s+(unlogged\s+)?table\b/i.test(sql)) createTable(sql, file);
    else if (/^alter\s+table\b/i.test(sql)) alterTable(sql, file, inBlock);
    else if (/^drop\s+table\b/i.test(sql)) dropTable(sql);
  };

  /** A DO block's static table DDL is read in place; what is built at run time is reported. */
  const readDoBlock = (sql, file, declaresRenames) => {
    const body = doBlockBody(sql);
    if (body === null) {
      if (KEY_DDL_RE.test(sql)) unparsed.push({ file, reason: `a DO block that is not dollar-quoted is not read: ${excerpt(sql)}` });
      return;
    }
    const block = doBlockTableStatements(body);
    for (const statement of block.statements) readStatement(statement, file, true);
    // A dynamic rename its file declares with `@schema-drift-rename-*` directives is read from them.
    const unread = block.dynamic.filter((d) => !(d.renameOnly && declaresRenames));
    if (unread.length) unparsed.push({ file, reason: `DDL built with EXECUTE in a DO block cannot be read: ${excerpt(unread[0].text)}` });
    if (block.unrecognised.length) unparsed.push({ file, reason: `DDL in a DO block in a form this reading does not open: ${excerpt(block.unrecognised[0])}` });
  };

  for (const { file, text } of sqlFiles) {
    const renames = readRenameDirectives(text);
    const declaresRenames = renames.tables.length + renames.replaces.length > 0;
    for (const raw of splitSqlStatements(text)) {
      const sql = withoutComments(raw).replace(/;\s*$/, '');
      if (!sql) continue;
      if (/^do\b/i.test(sql)) {
        readDoBlock(sql, file, declaresRenames);
        continue;
      }
      if (/^create\s+(or\s+replace\s+)?(function|procedure)\b/i.test(sql)) {
        if (KEY_DDL_RE.test(sql)) unparsed.push({ file, reason: `DDL inside a function body runs only when the function is called, so it is not read: ${excerpt(sql)}` });
        continue;
      }
      readStatement(sql, file);
    }
    // The directives declare what the file's dynamic DDL renamed; they apply once the file has run.
    for (const { from, to } of renames.tables) renameTable(from, to);
    for (const { from, to } of renames.replaces) replaceInNames(from, to);
  }
  return { foreignKeys: firstPerIdentity([...live.values()]), tables: [...created], unparsed };
}

/** One key per (table, columns, referenced table): the first one live, in apply order. */
function firstPerIdentity(foreignKeys) {
  const seen = new Set();
  return foreignKeys.filter((fk) => {
    const identity = fkIdentity(fk);
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

/** The first words of a statement, whitespace folded, for an `unparsed` reason. */
function excerpt(sql) {
  const flat = sql.replace(/\s+/g, ' ').trim();
  return flat.length > 100 ? `${flat.slice(0, 100)}…` : flat;
}
