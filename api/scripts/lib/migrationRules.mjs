import { source, retain, schemaFacts } from './drizzleTables.mjs';
import { splitSqlStatements } from './splitSqlStatements.mjs';
import { MIGRATION_TRACKS, SIBLING_TRACKS } from './migrationTracks.mjs';
import { canonicalSqlType, fkTypesCompatible, readColumnReference, splitTopLevelCommas } from './migrationDdl.mjs';
import { readRenameDirectives } from './schemaDriftRenames.mjs';


const main = 'api/migrations/';
const collisions = main + '.migration-collisions-allowlist.txt';
const driftFile = main + '.schema-type-drift-allowlist.txt';
const sql = path => path.endsWith('.sql') && !path.split('/').some(p => p.startsWith('.') && p !== '.github');
const SANCTIONED_DIRS = MIGRATION_TRACKS.map(track => 'api/' + track.dir);
const ALLOWED_SQL_FILES = new Set([
  // Hand-run rollback for the claw→builderforce rename; never auto-applied.
  'api/scripts/rollback-0078-claw-rename.sql',
  // Docker's postgres entrypoint script. It CREATEs the two databases — the
  // primary and the transactional one — so it necessarily runs before either
  // migration runner has a database to connect to. Numbering it would be wrong:
  // it is not a schema change, it is the container that holds the schemas.
  'docker/postgres-init/01-databases.sql',
]);

/** Fragments INLINED into a generated migration rather than applied on their own.
 *  `gen-consolidation-migration.mjs` derives the consolidation DDL from the Drizzle
 *  module (PRD 20 §5 step 2) and appends the matching file from here — the
 *  statements it cannot derive lexically, such as a self-referencing foreign key.
 *  They carry no migration number and cannot have one reissued, because they are
 *  not files the runner ever sees; the numbered file that embeds them is. */
const INLINED_FRAGMENT_DIR = 'api/scripts/migration-extras';


export function migrationFiles(texts, dir) {
  const prefix = 'api/' + dir + '/';
  return [...texts.keys()].filter(p => p.startsWith(prefix) && p.endsWith('.sql') && !p.slice(prefix.length).includes('/'))
    .map(p => p.slice(prefix.length)).sort();
}

function migrations(texts, keysOf, cache) {
  const findings = [];
  const report = (file, message, line = 1, severity = 'error') => findings.push({ file, line, message, severity });
  const sqlFile = file => file.includes('/') ? 'api/' + file : main + file;
  const files = migrationFiles(texts, 'migrations');
  const allowlist = keysOf(texts.get(collisions) ?? '');
  const byPrefix = new Map(); // prefix -> string[] filenames
  for (const file of files) {
    const us = file.indexOf('_');
    const prefix = us === -1 ? file.replace(/\.sql$/, '') : file.slice(0, us);
    if (!/^[0-9]/.test(prefix)) continue; // ignore non-numbered files
    if (!byPrefix.has(prefix)) byPrefix.set(prefix, []);
    byPrefix.get(prefix).push(file);
  }

  const newCollisions = []; // [{ prefix, files }]
  const collidingPrefixes = new Set();
  for (const [prefix, group] of byPrefix) {
    if (group.length > 1) {
      collidingPrefixes.add(prefix);
      if (!allowlist.has(prefix)) newCollisions.push({ prefix, files: group });
    }
  }

  // Allowlist hygiene: an entry that no longer collides is dead weight.
  const staleAllowlist = [...allowlist].filter((p) => !collidingPrefixes.has(p));
  for (const path of texts.keys()) {
    if (!sql(path) || ALLOWED_SQL_FILES.has(path) || path.startsWith(INLINED_FRAGMENT_DIR + '/')) continue;
    if (!SANCTIONED_DIRS.some(dir => path.startsWith(dir + '/'))) report(path, 'SQL file outside the applied migration tracks.');
  }
  for (const group of newCollisions) {
    report(main + group.files[0], 'Duplicate migration prefix ' + group.prefix + ' in ' + group.files.join(', '));
  }
  for (const key of staleAllowlist) report(collisions, 'Remove stale migration prefix ' + key);

  // THIRD GUARD — foreign-key column types.
  //
  // Postgres REFUSES to create a foreign key whose column type is incompatible with
  // the referenced key's type: `foreign key constraint "…_fkey" cannot be implemented
  // … "created_by" of the referencing table and "id" of the referenced table are of
  // incompatible types: integer and character varying`. That is not a warning — the
  // CREATE TABLE fails, the migration aborts, and the DEPLOY dies.
  //
  // Nothing caught it before it shipped: `check-schema-drift.mjs` deliberately checks
  // only that a column EXISTS ("this script flags missing columns, not type
  // mismatches"), the typechecker happily accepts a Drizzle `integer()` pointed at a
  // `varchar()` primary key, and no test touches real DDL. So the first signal was a
  // red deploy (0372_rehearsal.sql: `created_by INTEGER REFERENCES users(id)` against
  // `users.id VARCHAR(36)`).
  //
  // This guard closes that hole statically: collect every column declaration across
  // all migrations, then re-read each inline `REFERENCES <table>(<col>)` and compare
  // the declared type of both sides. Purely lexical — no database needed — so it runs
  // in the same CI step as the rest of the migration guards.
  // ---------------------------------------------------------------------------

  // Column types are canonicalised and FK sides compared by the shared `canonicalSqlType` and
  // `fkTypesCompatible` (lib/migrationDdl.mjs) — the bootstrap's migration-only FKs judge the same way.

  /**
   * Parse every `CREATE TABLE` body across the migrations into
   * `table -> column -> { type, refTable, refColumn, file }`.
   *
   * Deliberately lexical and forgiving: a line it cannot parse is skipped rather than
   * guessed at, because a false FAILURE here blocks every deploy while a false pass
   * only means we keep the status quo.
   */
  function collectMigrationColumns(sqlFiles) {
    const columns = new Map(); // table -> Map<column, {type,file}>
    const fks = [];            // { table, column, type, refTable, refColumn, file }

    // Definition lists split on TOP-LEVEL commas (`splitTopLevelCommas`, lib/migrationDdl.mjs), so
    // `NUMERIC(10,2)` stays one clause and one column's `REFERENCES` is never read as the previous one's.

    /** Record one `<name> <type> … [REFERENCES t(c)]` clause. */
    function readClause(table, clause, file) {
      // Table-level constraints carry no column type.
      if (/^(primary\s+key|unique|constraint|foreign\s+key|check|exclude)\b/i.test(clause)) return;
      const colM = /^["']?(\w+)["']?\s+([\s\S]+)$/.exec(clause);
      if (!colM) return;
      const column = colM[1].toLowerCase();
      const type = canonicalSqlType(colM[2]);
      if (!type) return;
      if (!columns.has(table)) columns.set(table, new Map());
      if (!columns.get(table).has(column)) columns.get(table).set(column, { type, file });
      const ref = readColumnReference(clause);
      if (ref) fks.push({ table, column, type, refTable: ref.refTable, refColumn: ref.refColumn, file });
    }

    for (const { file, text } of sqlFiles) {
      // Strip line comments so a commented-out REFERENCES never registers.
      const sql = text.replace(/--[^\n]*/g, '');

      const createRe = /create\s+table\s+(?:if\s+not\s+exists\s+)?["']?(\w+)["']?\s*\(([\s\S]*?)\n\s*\)\s*;/gi;
      let m;
      while ((m = createRe.exec(sql)) !== null) {
        const table = m[1].toLowerCase();
        for (const clause of splitTopLevelCommas(m[2])) readClause(table, clause, file);
      }

      // `ALTER TABLE x ADD COLUMN y <type> … REFERENCES z(c)[, ADD COLUMN …]` — the
      // other way a typed FK column enters the schema.
      const alterRe = /alter\s+table\s+["']?(\w+)["']?\s+([\s\S]*?);/gi;
      while ((m = alterRe.exec(sql)) !== null) {
        const table = m[1].toLowerCase();
        for (const clause of splitTopLevelCommas(m[2])) {
          const addM = /^add\s+column\s+(?:if\s+not\s+exists\s+)?([\s\S]+)$/i.exec(clause);
          if (addM) readClause(table, addM[1], file);
        }
      }

      applyRenames(text, sql);
    }
    return { columns, fks };

    /** Register `table.column` under a new name, keeping the original: the column set
     *  is a UNION over time, so a pre-rename migration still resolves the old name. */
    function alias(table, column, newTable, newColumn) {
      const entry = columns.get(table)?.get(column);
      if (!entry) return;
      if (!columns.has(newTable)) columns.set(newTable, new Map());
      if (!columns.get(newTable).has(newColumn)) columns.get(newTable).set(newColumn, entry);
    }
    function renameTable(oldT, newT) {
      if (oldT === newT || !columns.has(oldT)) return;
      for (const column of columns.get(oldT).keys()) alias(oldT, column, newT, column);
    }
    function replaceSubstr(a, b) {
      for (const [table, cols] of [...columns]) {
        for (const column of [...cols.keys()]) {
          const newTable = table.split(a).join(b);
          const newColumn = column.split(a).join(b);
          if (newTable !== table || newColumn !== column) alias(table, column, newTable, newColumn);
        }
      }
    }
    /**
     * Renames — the SAME directives and statements `check-schema-drift.mjs` reads.
     * 0078 renamed every `*claw*` column to `*agent_host*` inside a DO block that
     * loops over information_schema, so there is no literal `RENAME COLUMN` to
     * parse; its `-- @schema-drift-rename-*` directives declare the transformation.
     * Without this, a column that only ever existed under its renamed name (0442's
     * `team_memory.agent_host_id`, created as `claw_id` in 0068a) resolved solely
     * through the Drizzle fallback — and vanished from the union the moment the
     * table was retired from the schema (1131).
     */
    function applyRenames(raw, stripped) {
      const directives = readRenameDirectives(raw);
      for (const d of directives.tables) renameTable(d.from, d.to);
      for (const d of directives.replaces) replaceSubstr(d.from, d.to);
      for (const d of stripped.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?["']?(\w+)["']?\s+rename\s+to\s+["']?(\w+)["']?/gi))
        renameTable(d[1].toLowerCase(), d[2].toLowerCase());
      for (const d of stripped.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?["']?(\w+)["']?\s+rename\s+column\s+["']?(\w+)["']?\s+to\s+["']?(\w+)["']?/gi))
        alias(d[1].toLowerCase(), d[2].toLowerCase(), d[1].toLowerCase(), d[3].toLowerCase());
    }
  }

  const sqlTexts = files.map((f) => ({ file: f, text: texts.get(main + f) }));
  const { columns: migColumns, fks: migFks } = collectMigrationColumns(sqlTexts);

  // Baseline tables (`users`, …) predate the tracked migration set — nothing in
  // api/migrations/ creates them — so the SQL pass alone cannot resolve `users.id`.
  // That is precisely the FK that broke the deploy, so fall back to the Drizzle
  // schema, which is the live declaration of those columns. Shared parser with
  // check-schema-drift.mjs so the two guards read the schema identically.
  const drizzleTypes = schemaFacts(texts, cache).tables;

  /** The declared type of a referenced column: migrations first (they are the DDL of
   *  record), then the schema for tables no migration creates. */
  function resolveTargetType(table, column) {
    const fromSql = migColumns.get(table)?.get(column);
    if (fromSql) return { type: fromSql.type, source: fromSql.file };
    const fromSchema = drizzleTypes.get(table)?.get(column);
    if (fromSchema?.type) return { type: fromSchema.type, source: `schema: ${table}.${column}` };
    return null;
  }

  const fkTypeMismatches = [];
  const fkUnresolvedTargets = [];
  for (const fk of migFks) {
    const target = resolveTargetType(fk.refTable, fk.refColumn);
    // Still unresolved → the referenced table is declared somewhere neither pass can
    // see. Silence beats a false failure that blocks every deploy, so this NEVER
    // fails the build — but it is reported, because the same shape is produced by a
    // genuine typo (`REFERENCES userz(id)`), which otherwise surfaces only as a red
    // deploy. Warning, not gate: see the report below.
    if (!target) {
      fkUnresolvedTargets.push(fk);
      continue;
    }
    if (!fkTypesCompatible(fk.type, target.type)) {
      fkTypeMismatches.push({ ...fk, targetType: target.type, targetFile: target.source });
    }
  }
  for (const f of fkTypeMismatches) {
    report(sqlFile(f.file), 'Incompatible foreign key ' + f.table + '.' + f.column + ' (' + f.type + ') references ' +
      f.refTable + '.' + f.refColumn + ' (' + f.targetType + ').');
  }
  for (const f of fkUnresolvedTargets) {
    report(sqlFile(f.file), 'Unresolved foreign key target ' + f.refTable + '.' + f.refColumn, 1, 'warning');
  }
  const siblingTexts = SIBLING_TRACKS.flatMap(track => migrationFiles(texts, track.dir)
    .map(f => ({ file: track.dir + '/' + f, text: texts.get('api/' + track.dir + '/' + f) })));
  const allSqlTexts = [...sqlTexts, ...siblingTexts];

  /** table -> Set<column>: every column any migration declares, plus the live schema. */
  function buildKnownColumns() {
    const known = new Map();
    const add = (table, column) => {
      const t = table.toLowerCase();
      if (!known.has(t)) known.set(t, new Set());
      known.get(t).add(column.toLowerCase());
    };
    for (const [table, cols] of collectMigrationColumns(allSqlTexts).columns) {
      for (const col of cols.keys()) add(table, col);
    }
    for (const [table, cols] of drizzleTypes) {
      for (const col of cols.keys()) add(table, col);
    }
    // A renamed column is legitimately referenced under BOTH names — the old one by
    // every migration before the rename, the new one by every migration after it.
    const renameRe = /alter\s+table\s+(?:if\s+exists\s+)?["']?(\w+)["']?\s+rename\s+column\s+["']?(\w+)["']?\s+to\s+["']?(\w+)["']?/gi;
    for (const { text } of allSqlTexts) {
      for (const m of text.replace(/--[^\n]*/g, '').matchAll(renameRe)) {
        add(m[1], m[2]);
        add(m[1], m[3]);
      }
    }
    return known;
  }

  const knownColumns = buildKnownColumns();

  /**
   * The tables whose FULL shape is known — a `CREATE TABLE` in the migrations, or a
   * `pgTable` in the schema. A table seen only through `ALTER TABLE … ADD COLUMN`
   * is deliberately excluded: `knownColumns` would hold just the added column, and
   * every pre-existing one it references would be reported as missing.
   */
  const declaredTables = new Set(drizzleTypes.keys());
  for (const { text } of allSqlTexts) {
    for (const m of text.replace(/--[^\n]*/g, '').matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?["']?(\w+)/gi)) {
      declaredTables.add(m[1].toLowerCase());
    }
  }

  /** After a `,`, a `(` or an `=`, a dollar-quoted block is a VALUE. Anywhere else
   *  (`DO $$`, `AS $$`) it is executable code. */
  const VALUE_POSITION = new Set([',', '(', '=']);

  /**
   * Blank the CONTENT of every literal, preserving length and newlines.
   *
   * Seed migrations insert English prose — `0210_seed_system_prompts.sql` ships a
   * prompt variable described as "e.g. idea, pre-launch", which parses as `e.g`, a
   * qualified reference to a column named `g` on whatever `e` is bound to in the
   * same statement. Blanking is by content, not by removal, so reported line numbers
   * still point at real source.
   *
   * Dollar-quoted blocks split by position. In VALUE position (`$v$[…]$v$` as an
   * INSERT value) the body is prose and is blanked. Everywhere else it is plpgsql —
   * `DO $$ … $$`, `CREATE FUNCTION … AS $$ … $$` — and is KEPT, because the
   * segment_id backfills in `0056` live inside those blocks and are exactly the DML
   * this guard exists to read. Their inner `'…'` literals are still blanked.
   */
  function blankLiterals(text) {
    const out = text.split('');
    const blank = (from, to) => {
      for (let k = from; k < to && k < out.length; k++) if (out[k] !== '\n') out[k] = ' ';
    };
    let i = 0;
    let lastNonWs = '';
    while (i < text.length) {
      const ch = text[i];
      if (ch === "'") {
        let j = i + 1;
        for (; j < text.length; j++) {
          if (text[j] === "'") {
            if (text[j + 1] === "'") { j++; continue; } // '' is an escaped quote
            break;
          }
        }
        blank(i + 1, j);
        i = j + 1;
        lastNonWs = "'";
        continue;
      }
      const tag = ch === '$' ? /^\$[A-Za-z0-9_]*\$/.exec(text.slice(i))?.[0] : null;
      if (tag) {
        const close = text.indexOf(tag, i + tag.length);
        const bodyEnd = close === -1 ? text.length : close;
        if (VALUE_POSITION.has(lastNonWs)) {
          blank(i + tag.length, bodyEnd);
        } else {
          const inner = blankLiterals(text.slice(i + tag.length, bodyEnd));
          for (let k = 0; k < inner.length; k++) out[i + tag.length + k] = inner[k];
        }
        i = close === -1 ? text.length : close + tag.length;
        lastNonWs = '$';
        continue;
      }
      if (!/\s/.test(ch)) lastNonWs = ch;
      i++;
    }
    return out.join('');
  }

  /** Words that can follow a table name without being an alias. */
  const NOT_AN_ALIAS = new Set([
    'as', 'on', 'using', 'where', 'set', 'select', 'from', 'join', 'inner', 'left', 'right',
    'full', 'outer', 'cross', 'lateral', 'natural', 'group', 'order', 'having', 'limit',
    'offset', 'fetch', 'for', 'union', 'except', 'intersect', 'window', 'returning', 'values',
    'and', 'or', 'not', 'is', 'null', 'in', 'exists', 'when', 'then', 'else', 'end', 'case',
    'add', 'drop', 'alter', 'rename', 'column', 'table', 'index', 'only', 'do', 'nothing',
    'conflict', 'constraint', 'default', 'with', 'without', 'distinct', 'all', 'into',
    'tablesample', 'ordinality', 'primary', 'key', 'unique', 'references', 'cascade', 'restrict',
  ]);

  /**
   * Split on top-level `;`, leaving `$tag$ … $tag$` bodies intact, and return each
   * statement with its offset so a finding can be reported at its real line.
   *
   * A `DO $$ … $$` block is ONE statement and keeps its body: the segment_id
   * backfills in 0056 live inside those blocks, and dropping them would blind the
   * guard to the exact shape of DML most likely to name a column wrong.
   */
  function splitStatements(sql) {
    const out = [];
    let start = 0;
    let i = 0;
    let dollarTag = null;
    const push = (end) => { if (sql.slice(start, end).trim()) out.push({ text: sql.slice(start, end), offset: start }); };
    while (i < sql.length) {
      if (dollarTag) {
        if (sql.startsWith(dollarTag, i)) { i += dollarTag.length; dollarTag = null; continue; }
        i++;
        continue;
      }
      const tag = sql[i] === '$' ? /^\$[A-Za-z0-9_]*\$/.exec(sql.slice(i)) : null;
      if (tag) { dollarTag = tag[0]; i += tag[0].length; continue; }
      if (sql[i] === ';') { push(i); start = i + 1; }
      i++;
    }
    push(sql.length);
    return out;
  }

  const BIND_RE = /\b(?:from|join|update|insert\s+into|into)\s+(?:only\s+)?["']?(\w+)["']?(?:\s+as\b)?(?:\s+(\w+))?/gi;
  /** `) alias` — a derived table, a LATERAL or a parenthesised set. Its columns are
   *  computed, so any alias bound this way is unresolvable and must be left alone. */
  const DERIVED_RE = /\)\s*(?:as\s+)?(\w+)/gi;
  /** `name AS (` — a CTE. Same reasoning. */
  const CTE_RE = /\b(\w+)\s+as\s*\(/gi;
  const REF_RE = /\b(\w+)\.(\w+)\b/g;

  const unknownRefs = [];
  for (const { file, text } of allSqlTexts) {
    const sql = blankLiterals(text.replace(/--[^\n]*/g, ''));
    for (const { text: statement, offset } of splitStatements(sql)) {
      // Names that cannot be resolved to a real table, and are therefore off limits.
      const opaque = new Set();
      for (const m of statement.matchAll(DERIVED_RE)) opaque.add(m[1].toLowerCase());
      for (const m of statement.matchAll(CTE_RE)) opaque.add(m[1].toLowerCase());

      /** alias -> table, or null once the alias is ambiguous. */
      const bound = new Map();
      const bind = (alias, table) => {
        const a = alias.toLowerCase();
        if (bound.has(a) && bound.get(a) !== table) bound.set(a, null);
        else bound.set(a, table);
      };
      for (const m of statement.matchAll(BIND_RE)) {
        const table = m[1].toLowerCase();
        bind(table, table); // an unaliased table is referenced by its own name
        const alias = m[2];
        if (alias && !NOT_AN_ALIAS.has(alias.toLowerCase())) bind(alias, table);
      }

      for (const m of statement.matchAll(REF_RE)) {
        const alias = m[1].toLowerCase();
        const column = m[2].toLowerCase();
        if (opaque.has(alias)) continue;
        const table = bound.get(alias);
        if (!table || !declaredTables.has(table)) continue;
        const cols = knownColumns.get(table);
        // An empty column set means the parse failed, not that the table is empty.
        if (!cols || cols.size === 0) continue;
        if (cols.has(column)) continue;
        const line = sql.slice(0, offset + m.index).split('\n').length;
        unknownRefs.push({ file, line, alias, table, column });
      }
    }
  }
  for (const r of unknownRefs) report(sqlFile(r.file), 'Unknown column ' + r.table + '.' + r.column + ' via ' + r.alias, r.line);

  function typeFamily(type) {
    if (!type) return null;
    const t = type.toLowerCase();
    if (['varchar', 'text', 'char', 'character', 'character varying', 'bpchar', 'citext'].includes(t)) return 'string';
    if (['integer', 'bigint', 'smallint'].includes(t)) return 'integer';
    if (['real', 'double precision', 'numeric', 'decimal', 'money'].includes(t)) return 'number';
    if (t === 'boolean') return 'boolean';
    if (t === 'uuid') return 'uuid';
    if (['json', 'jsonb'].includes(t)) return 'json';
    if (t.startsWith('timestamp') || t === 'date' || t.startsWith('time') || t === 'interval') return 'temporal';
    if (['bytea', 'blob'].includes(t)) return 'binary';
    if (t.endsWith('[]')) return 'array';
    return null; // unknown → never judged
  }

  /**
   * table -> column -> type, as the MIGRATIONS finally leave it. The base type comes
   * from CREATE TABLE / ADD COLUMN (already collected), then every
   * `ALTER TABLE t ALTER COLUMN c [SET DATA] TYPE x` overrides it — without that
   * override a column that was legitimately migrated to a new type would report as
   * drift against the schema that correctly followed it.
   */
  function buildMigrationTypes() {
    const types = new Map();
    for (const [table, cols] of collectMigrationColumns(allSqlTexts).columns) {
      types.set(table, new Map([...cols].map(([c, v]) => [c, v.type])));
    }
    const alterTypeRe =
      /alter\s+table\s+(?:if\s+exists\s+)?["']?(\w+)["']?\s+alter\s+column\s+["']?(\w+)["']?\s+(?:set\s+data\s+)?type\s+([\s\S]*?)(?=\s+using\b|,|;)/gi;
    for (const { text } of allSqlTexts) {
      for (const m of text.replace(/--[^\n]*/g, '').matchAll(alterTypeRe)) {
        const table = m[1].toLowerCase();
        const column = m[2].toLowerCase();
        const type = canonicalSqlType(m[3]);
        if (!type) continue;
        if (!types.has(table)) types.set(table, new Map());
        types.get(table).set(column, type);
      }
    }
    return types;
  }

  const migrationTypes = buildMigrationTypes();
  const driftAllowlist = keysOf((texts.get(driftFile) ?? '').replace(/#.*$/gm, ''));
  const typeDrift = [];
  const seenDriftKeys = new Set();
  for (const [table, cols] of drizzleTypes) {
    const migCols = migrationTypes.get(table);
    if (!migCols) continue; // table declared only in the schema — check-schema-drift's job
    for (const [column, { type: schemaType, builder }] of cols) {
      const sqlType = migCols.get(column);
      if (!sqlType || !schemaType) continue; // one side unknown → never judged
      const schemaFamily = typeFamily(schemaType);
      const sqlFamily = typeFamily(sqlType);
      if (!schemaFamily || !sqlFamily || schemaFamily === sqlFamily) continue;
      const key = `${table}.${column}`;
      seenDriftKeys.add(key);
      if (driftAllowlist.has(key)) continue;
      typeDrift.push({ table, column, schemaType, sqlType, builder });
    }
  }
  const staleDriftAllowlist = [...driftAllowlist].filter((k) => !seenDriftKeys.has(k));
  for (const f of typeDrift) {
    report(schemaFacts(texts, cache).declarations.get(f.table)?.file ?? main, 'Type drift on ' + f.table + '.' + f.column + ' (' + f.schemaType + ' vs ' + f.sqlType + ').');
  }
  for (const key of staleDriftAllowlist) report(driftFile, 'Remove stale schema type exemption ' + key);
  const splitSeedClauses = splitTopLevelCommas;

  /** Split `(a, b), (c, d)` into `[[a,b],[c,d]]`, respecting nesting. Literals are
   *  already blanked, so a comma inside a seeded JSON string cannot split a tuple. */
  function splitValueTuples(body) {
    const tuples = [];
    let depth = 0;
    let current = null;
    let start = 0;
    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      if (ch === '(') {
        if (depth === 0) { current = []; start = i + 1; }
        depth++;
      } else if (ch === ')') {
        depth--;
        if (depth === 0 && current) { current.push(body.slice(start, i)); tuples.push(current); current = null; }
      } else if (ch === ',' && depth === 1 && current) {
        current.push(body.slice(start, i));
        start = i + 1;
      }
    }
    return tuples;
  }

  /** Columns declared `SERIAL`/`BIGSERIAL`/`SMALLSERIAL` or `GENERATED … AS
   *  IDENTITY` — the ones whose values start at 1 and can never be 0 or negative. */
  function collectAutoNumberedColumns(sqlFiles) {
    const auto = new Set(); // 'table.column'
    for (const { text } of sqlFiles) {
      const sql = blankLiterals(text.replace(/--[^\n]*/g, ''));
      const createRe = /create\s+table\s+(?:if\s+not\s+exists\s+)?["']?(\w+)["']?\s*\(([\s\S]*?)\n\s*\)\s*;/gi;
      let m;
      while ((m = createRe.exec(sql)) !== null) {
        const table = m[1].toLowerCase();
        for (const clause of splitSeedClauses(m[2])) {
          const colM = /^["']?(\w+)["']?\s+([\s\S]+)$/.exec(clause);
          if (!colM) continue;
          if (/^\s*(?:big|small)?serial\b/i.test(colM[2]) || /generated\s+(?:always|by\s+default)\s+as\s+identity/i.test(colM[2])) {
            auto.add(`${table}.${colM[1].toLowerCase()}`);
          }
        }
      }
    }
    return auto;
  }

  const autoNumbered = collectAutoNumberedColumns(allSqlTexts);
  // The Drizzle schema is the declaration of record for baseline tables no
  // migration creates — `tenants.id` among them, which is the whole case.
  for (const [table, cols] of drizzleTypes) {
    for (const [column, meta] of cols) {
      if (meta?.builder === 'serial' || meta?.builder === 'bigserial') autoNumbered.add(`${table}.${column}`);
    }
  }

  /**
   * The three events that decide whether a sentinel write is fatal — a FK
   * appearing, a FK being dropped, and a value being written — in the order
   * `scripts/migrate.mjs` actually applies them, so "the constraint was dropped
   * first" is answered the way Postgres answers it.
   */
  const seedEvents = [];
  for (const { file, text } of allSqlTexts) {
    const sql = blankLiterals(text.replace(/--[^\n]*/g, ''));
    let m;

    const createRe = /create\s+table\s+(?:if\s+not\s+exists\s+)?["']?(\w+)["']?\s*\(([\s\S]*?)\n\s*\)\s*;/gi;
    while ((m = createRe.exec(sql)) !== null) {
      const table = m[1].toLowerCase();
      for (const clause of splitSeedClauses(m[2])) {
        const ref = readColumnReference(clause);
        if (ref) seedEvents.push({ at: m.index, file, kind: 'fk-add', table, ...ref });
      }
    }

    const alterRe = /alter\s+table\s+(?:if\s+exists\s+)?["']?(\w+)["']?\s+([\s\S]*?);/gi;
    while ((m = alterRe.exec(sql)) !== null) {
      const table = m[1].toLowerCase();
      const at = m.index;
      for (const clause of splitSeedClauses(m[2])) {
        const addCol = /^add\s+column\s+(?:if\s+not\s+exists\s+)?([\s\S]+)$/i.exec(clause);
        if (addCol) {
          const ref = readColumnReference(addCol[1]);
          if (ref) seedEvents.push({ at, file, kind: 'fk-add', table, ...ref });
          continue;
        }
        const addFk = /^(?:add\s+constraint\s+["']?\w+["']?\s+)?(?:add\s+)?foreign\s+key\s*\(\s*["']?(\w+)["']?\s*\)\s*references\s+["']?(\w+)["']?\s*\(\s*["']?(\w+)["']?\s*\)/i.exec(clause);
        if (addFk) {
          seedEvents.push({ at, file, kind: 'fk-add', table, column: addFk[1].toLowerCase(), refTable: addFk[2].toLowerCase(), refColumn: addFk[3].toLowerCase() });
          continue;
        }
        // A dropped constraint, split against the table the ALTER already named
        // rather than by guessing where the name divides: `deck_templates_tenant_
        // id_fkey` splits as (deck_templates, tenant_id), and a greedy regex reads
        // it as (deck_templates_tenant, id) — a column that does not exist, so the
        // drop silently fails to clear anything.
        const drop = /^drop\s+constraint\s+(?:if\s+exists\s+)?["']?(\w+)["']?/i.exec(clause);
        if (drop) {
          const name = drop[1].toLowerCase();
          if (name.startsWith(`${table}_`) && name.endsWith('_fkey')) {
            seedEvents.push({ at, file, kind: 'fk-drop', table, column: name.slice(table.length + 1, -'_fkey'.length) });
          }
        }
      }
    }

    // `INSERT INTO t (a, b) VALUES (…), (…)` — explicit column list only.
    const insertRe = /insert\s+into\s+["']?(\w+)["']?\s*\(([^)]*)\)\s*values\s*([\s\S]*?);/gi;
    while ((m = insertRe.exec(sql)) !== null) {
      const table = m[1].toLowerCase();
      const cols = m[2].split(',').map((c) => c.trim().replace(/["']/g, '').toLowerCase());
      for (const tuple of splitValueTuples(m[3])) {
        tuple.forEach((raw, i) => {
          const column = cols[i];
          if (!column || !/^-?\d+$/.test(raw.trim())) return;
          seedEvents.push({ at: m.index, file, kind: 'write', table, column, value: Number(raw.trim()) });
        });
      }
    }
  }

  /** Within one statement a constraint EXISTS before the row that has to satisfy
   *  it, so equal offsets order adds first and writes last. Without this a column
   *  declared and seeded in the same breath sorts arbitrarily. */
  const SEED_EVENT_RANK = { 'fk-add': 0, 'fk-drop': 1, write: 2 };
  seedEvents.sort((a, b) =>
    (a.file < b.file ? -1 : a.file > b.file ? 1 : a.at - b.at || SEED_EVENT_RANK[a.kind] - SEED_EVENT_RANK[b.kind]));

  /** FKs live at this point in the run: 'table.column' -> { refTable, refColumn }. */
  const liveFks = new Map();
  const sentinelFkWrites = new Map(); // deduped: many rows repeat one mistake
  for (const e of seedEvents) {
    const key = `${e.table}.${e.column}`;
    if (e.kind === 'fk-add') { liveFks.set(key, { refTable: e.refTable, refColumn: e.refColumn }); continue; }
    if (e.kind === 'fk-drop') { liveFks.delete(key); continue; }
    if (e.value > 0) continue;                        // a real id — a data question, not ours
    const fk = liveFks.get(key);
    if (!fk || !autoNumbered.has(`${fk.refTable}.${fk.refColumn}`)) continue;
    sentinelFkWrites.set(`${e.file}:${key}:${e.value}`, { ...e, ...fk });
  }
  for (const w of sentinelFkWrites.values()) {
    report(sqlFile(w.file), 'Seed value ' + w.value + ' for ' + w.table + '.' + w.column + ' cannot reference auto-numbered ' + w.refTable + '.' + w.refColumn);
  }
  return findings;
}

const key = (table, cols) => `${table}(${[...cols].sort().join(',')})`;

/** Balanced `(`…`)` starting at `open`; returns the inner text and the index after it. */
function balanced(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return [text.slice(open + 1, i), i + 1];
  }
  return [text.slice(open + 1), text.length];
}

// ── Schema ──────────────────────────────────────────────────────────────────

/** varName → { table, cols: Map<prop, sqlName> } */
function conflicts(texts) {
  const tablesByVar = new Map();
  const partial = new Set();
  const full = new Set();
  const sources = [...texts.keys()].filter(source).map(file => ({ file, text: texts.get(file) }));

  for (const { text } of sources) {
    for (const m of text.matchAll(/export\s+const\s+([\w$]+)\s*=\s*pgTable\(\s*'([^']+)'/g)) {
      const [args] = balanced(text, m.index + m[0].indexOf('pgTable(') + 'pgTable'.length);
      const table = m[2];
      const cols = new Map();
      for (const c of args.matchAll(/^\s*([\w$]+)\s*:\s*[\w$]+\(\s*'([^']+)'/gm)) cols.set(c[1], c[2]);
      tablesByVar.set(m[1], { table, cols });

      // Column-level `.unique()` / `.primaryKey()` — a declaration line ends at the next
      // property, so a lookahead to the line's end is the whole chain.
      for (const c of args.matchAll(/^\s*([\w$]+)\s*:\s*[\w$]+\(\s*'([^']+)'[^\n]*?\.(unique|primaryKey)\(\)/gm)) {
        full.add(key(table, [c[2]]));
      }
      const colsOf = (list) => [...list.matchAll(/[\w$]+\.([\w$]+)/g)].map((r) => cols.get(r[1]) ?? r[1]);
      for (const idx of args.matchAll(/\b(uniqueIndex|unique)\(\s*(?:'[^']*')?\s*\)\s*\.on\(/g)) {
        const [on, after] = balanced(args, idx.index + idx[0].length - 1);
        const isPartial = /^\s*\.where\(/.test(args.slice(after));
        (isPartial ? partial : full).add(key(table, colsOf(on)));
      }
      for (const pk of args.matchAll(/\bprimaryKey\(\s*\{\s*columns\s*:\s*\[([^\]]*)\]/g)) full.add(key(table, colsOf(pk[1])));
    }
  }

  // ── Migrations ──────────────────────────────────────────────────────────────

  const CREATE_UNIQUE = /^CREATE\s+UNIQUE\s+INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?"?([\w$]+)"?\s+ON\s+(?:ONLY\s+)?(?:public\.)?"?([\w$]+)"?\s*(?:USING\s+\w+\s*)?\(([\s\S]*?)\)\s*(NULLS\s+NOT\s+DISTINCT\s*)?(?:WHERE\s+([\s\S]+))?$/i;
  const DROP_INDEX = /^DROP\s+INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+EXISTS\s+)?(?:public\.)?"?([\w$]+)"?/i;
  const UNIQUE_CONSTRAINT = /(?:ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(?:public\.)?"?([\w$]+)"?[\s\S]*?)?\b(?:UNIQUE|PRIMARY\s+KEY)\s*(?:NULLS\s+NOT\s+DISTINCT\s*)?\(([^)]*)\)/gi;
  const CREATE_TABLE = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?([\w$]+)"?/i;

  for (const track of MIGRATION_TRACKS) {
    const files = migrationFiles(texts, track.dir);
    /** index name → key, replayed in order so a DROP retires the definition. */
    const live = new Map();
    for (const f of files) {
      for (const raw of splitSqlStatements(texts.get('api/' + track.dir + '/' + f))) {
        const stmt = raw.replace(/--[^\n]*/g, '').trim();
        const created = stmt.match(CREATE_UNIQUE);
        if (created) {
          const cols = created[3].split(',').map((s) => s.trim().replace(/"/g, ''));
          live.set(created[1], { k: key(created[2], cols), partial: !!created[5] });
          continue;
        }
        const dropped = stmt.match(DROP_INDEX);
        if (dropped) { live.delete(dropped[1]); continue; }
        const table = stmt.match(CREATE_TABLE)?.[1];
        for (const u of stmt.matchAll(UNIQUE_CONSTRAINT)) {
          const owner = u[1] ?? table;
          if (owner) full.add(key(owner, u[2].split(',').map((s) => s.trim().replace(/"/g, ''))));
        }
      }
    }
    for (const { k, partial: p } of live.values()) (p ? partial : full).add(k);
  }

  // ── Upserts ─────────────────────────────────────────────────────────────────

  const failures = [];
  for (const { file, text } of sources) {
    if (file.endsWith('.test.ts')) continue;
    for (const m of text.matchAll(/\.onConflictDo(Nothing|Update)\(/g)) {
      const [call] = balanced(text, m.index + m[0].length - 1);
      const target = call.match(/\btarget\s*:\s*(\[[^\]]*\]|[\w$]+\.[\w$]+)/);
      if (!target) continue;
      const refs = [...target[1].matchAll(/([\w$]+)\.([\w$]+)/g)];
      const owner = refs.length ? tablesByVar.get(refs[0][1]) : null;
      if (!owner) continue;
      const k = key(owner.table, refs.map((r) => owner.cols.get(r[2]) ?? r[2]));
      if (!partial.has(k) || full.has(k)) continue;
      if (/\b(?:targetWhere|where)\s*:/.test(call)) continue;
      const line = text.slice(0, m.index).split('\n').length;
      failures.push({ file, line, message: 'Restate the partial unique index predicate for ' + k + (m[1] === 'Nothing' ? ' using where.' : ' using targetWhere.') });
    }
  }
  return failures;
}

const common = {
  scope: 'repo', whole: true,
  ready: texts => migrationFiles(texts, 'migrations').length > 0 && [...texts.keys()].some(source),
};
export const migrationRules = [
  {
    ...common, id: 'check:migrations', targets: ['.'], retain, run: migrations,
    accepts: file => source(file) || sql(file) || file === collisions || file === driftFile,
    support: file => file === collisions || file === driftFile || (sql(file) && SANCTIONED_DIRS.some(d => file.startsWith(d + '/'))),
  },
  {
    ...common, id: 'check:conflict-targets', targets: ['api/src', ...SANCTIONED_DIRS], run: conflicts,
    accepts: file => source(file) || (sql(file) && SANCTIONED_DIRS.some(d => file.startsWith(d + '/'))),
  },
];
