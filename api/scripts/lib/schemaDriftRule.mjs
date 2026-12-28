import { schemaFacts, source, retain } from './drizzleTables.mjs';
import { MIGRATION_TRACKS, SIBLING_TRACKS } from './migrationTracks.mjs';
import { readRenameDirectives } from './schemaDriftRenames.mjs';

const exemptions = ['api/scripts/.schema-drift-allowlist.txt', 'api/scripts/.schema-missing-allowlist.txt'];
const tracks = MIGRATION_TRACKS.map(track => 'api/' + track.dir);
const migration = path => tracks.some(dir => path.startsWith(dir + '/') && path.endsWith('.sql'));

export const schemaRule = {
  id: 'check:schema', scope: 'repo', targets: ['api/src', ...tracks, ...exemptions],
  support: path => migration(path) || exemptions.includes(path),
  whole: true,
  accepts: path => source(path) || migration(path) || exemptions.includes(path),
  retain,
  ready: texts => [...texts.keys()].some(source) && [...texts.keys()].some(migration),
  run: schemaDrift,
};

function parseTrack(texts, dir) {
  const prefix = 'api/' + dir + '/';
  const sqlFiles = [...texts.keys()].filter(path => path.startsWith(prefix) && /^[^/]+\.sql$/.test(path.slice(prefix.length))).sort();

  const migratedColumns = new Map(); // table -> Set<column>

  /**
   * Split a CREATE TABLE / ALTER TABLE body on its TOP-LEVEL commas.
   *
   * Splitting on newlines instead (the original approach) only ever sees the FIRST
   * column of a line, so a compactly-written migration — which is exactly how
   * transactional-migrations/0001 declares its tables:
   *   id serial PRIMARY KEY, method varchar(10), path varchar(500), message text,
   * silently contributes one column per line and reports the rest as missing.
   *
   * Commas inside parentheses (`numeric(10,2)`, `PRIMARY KEY (a, b)`) and inside
   * string literals (`DEFAULT 'a,b'`) are not separators.
   */
  function splitTopLevel(sqlBlock) {
    const parts = [];
    let depth = 0;
    let quoted = false;
    let current = '';
    for (let i = 0; i < sqlBlock.length; i++) {
      const ch = sqlBlock[i];
      if (quoted) {
        current += ch;
        if (ch === "'") quoted = false;
        continue;
      }
      if (ch === "'") { quoted = true; current += ch; continue; }
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { parts.push(current); current = ''; continue; }
      current += ch;
    }
    parts.push(current);
    return parts;
  }

  /**
   * True when a CREATE TABLE clause is a table constraint rather than a column. `check` and `unique`
   * are also legal column names (`governance_rules.check JSONB`, mig 1336): as constraints they are
   * followed by `(` (or `NULLS [NOT] DISTINCT (` for UNIQUE); as a column, by its type.
   */
  function isTableConstraint(keyword, rest) {
    if (['primary', 'constraint', 'foreign', 'exclude'].includes(keyword)) return true;
    if (keyword === 'check') return /^\s*\(/.test(rest);
    if (keyword === 'unique') return /^\s*(\(|nulls\b)/i.test(rest);
    return false;
  }

  function recordColumns(table, sqlBlock) {
    if (!migratedColumns.has(table)) migratedColumns.set(table, new Set());
    const cols = migratedColumns.get(table);
    // Capture column names — the leading identifier of each comma-separated clause
    // of the CREATE TABLE / ALTER TABLE … ADD COLUMN body. Strip a leading
    // "ADD COLUMN [IF NOT EXISTS]" so the multi-action ALTER form parses too.
    for (let part of splitTopLevel(sqlBlock)) {
      part = part.trim().replace(/^ADD COLUMN(?:\s+IF NOT EXISTS)?\s+/i, '');
      // A quoted identifier ("check") is always a column, never a constraint keyword.
      const quoted = part.match(/^"([a-z_][a-z_0-9]*)"/i);
      if (quoted) { cols.add(quoted[1].toLowerCase()); continue; }
      const m = part.match(/^([a-z_][a-z_0-9]*)/i);
      if (m && !isTableConstraint(m[1].toLowerCase(), part.slice(m[1].length))) {
        cols.add(m[1].toLowerCase());
      }
    }
  }

  // ── Rename-awareness ─────────────────────────────────────────────────────────
  //
  // A migration can RENAME a table/column it (or an earlier migration) created.
  // Without tracking that, the reconstructed model keeps the old name and reports
  // the new schema.ts name as "uncreated" drift. We follow renames from two
  // sources so the model reflects the true post-migration schema:
  //   1. Explicit static SQL:  ALTER TABLE [IF EXISTS] x RENAME TO y;
  //                            ALTER TABLE x RENAME COLUMN a TO b;
  //   2. Declarative directives (for migrations whose renames are dynamic — e.g.
  //      a DO-block that loops over information_schema and can't be parsed):
  //        -- @schema-drift-rename-table   old_name -> new_name
  //        -- @schema-drift-rename-replace old_substr -> new_substr   (applied to
  //           every table key + column name; mirrors `replace(name, a, b)`)

  function renameTableKey(oldT, newT) {
    if (oldT === newT || !migratedColumns.has(oldT)) return;
    const set = migratedColumns.get(oldT);
    if (migratedColumns.has(newT)) {
      for (const c of set) migratedColumns.get(newT).add(c);
    } else {
      migratedColumns.set(newT, set);
    }
    migratedColumns.delete(oldT);
  }

  function renameColumn(table, oldC, newC) {
    const set = migratedColumns.get(table);
    if (set && set.has(oldC)) { set.delete(oldC); set.add(newC); }
  }

  function replaceSubstr(a, b) {
    for (const key of [...migratedColumns.keys()]) {
      if (key.includes(a)) renameTableKey(key, key.split(a).join(b));
    }
    for (const set of migratedColumns.values()) {
      for (const c of [...set]) {
        if (c.includes(a)) { set.delete(c); set.add(c.split(a).join(b)); }
      }
    }
  }

  function applyRenames(raw, text) {
    // Directives first: explicit table renames (special-cases) before substring
    // replaces, mirroring how such migrations are written.
    const directives = readRenameDirectives(raw);
    for (const d of directives.tables) renameTableKey(d.from, d.to);
    for (const d of directives.replaces) replaceSubstr(d.from, d.to);
    // Explicit static rename statements.
    for (const m of text.matchAll(/ALTER TABLE\s+(?:IF EXISTS\s+)?([a-z_][a-z_0-9]*)\s+RENAME TO\s+([a-z_][a-z_0-9]*)/gi))
      renameTableKey(m[1].toLowerCase(), m[2].toLowerCase());
    for (const m of text.matchAll(/ALTER TABLE\s+(?:IF EXISTS\s+)?([a-z_][a-z_0-9]*)\s+RENAME COLUMN\s+([a-z_][a-z_0-9]*)\s+TO\s+([a-z_][a-z_0-9]*)/gi))
      renameColumn(m[1].toLowerCase(), m[2].toLowerCase(), m[3].toLowerCase());
  }

  /**
   * Every column dropped by an ALTER TABLE, INCLUDING the multi-action form.
   *
   * `ALTER TABLE t DROP COLUMN a, DROP COLUMN b;` is one statement, and only `a` sits
   * next to the `ALTER TABLE` keyword — matching the keyword and the column in a single
   * regex silently keeps every column after the first comma, which then reads as a
   * migrated column that schema.ts forgot to declare. This mirrors `alterBlockRe`,
   * which already treats ADD COLUMN as a comma-separated list.
   */
  function* droppedColumns(text) {
    for (const block of text.matchAll(/ALTER TABLE\s+(?:IF EXISTS\s+)?([a-z_][a-z_0-9]*)\s+([\s\S]*?);/gi)) {
      const table = block[1].toLowerCase();
      for (const drop of block[2].matchAll(/DROP COLUMN(?:\s+IF EXISTS)?\s+([a-z_][a-z_0-9]*)/gi))
        yield { table, column: drop[1].toLowerCase() };
    }
  }

  for (const file of sqlFiles) {
    const raw = texts.get(file);
    // Strip BLOCK comments before line comments: several migrations document
    // columns with `/** … */` inside the CREATE TABLE body, and that prose
    // contains both commas and apostrophes — which the top-level comma splitter
    // would otherwise read as column separators and string literals.
    const text = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');

    // CREATE TABLE [IF NOT EXISTS] <name> ( <cols> );
    const createRe = /CREATE TABLE(?:\s+IF NOT EXISTS)?\s+([a-z_][a-z_0-9]*)\s*\(([\s\S]*?)\)\s*;/gi;
    for (const m of text.matchAll(createRe)) recordColumns(m[1].toLowerCase(), m[2]);

    // ALTER TABLE <name> ADD COLUMN [IF NOT EXISTS] <col> …;  — single-column form
    const alterSingleRe = /ALTER TABLE\s+(?:IF EXISTS\s+)?([a-z_][a-z_0-9]*)\s+ADD COLUMN(?:\s+IF NOT EXISTS)?\s+([a-z_][a-z_0-9]*)/gi;
    for (const m of text.matchAll(alterSingleRe)) recordColumns(m[1].toLowerCase(), m[2]);

    // A later DROP COLUMN removes it from the live schema just like DROP TABLE removes
    // the table. Process before renames, in migration order.
    for (const { table, column } of droppedColumns(text)) {
      const direct = migratedColumns.get(table);
      if (direct) {
        direct.delete(column);
        continue;
      }
      // A migration may rename the table and then drop a legacy column in the same
      // file. Renames are applied at the end of the file, so resolve that one-step
      // alias here to preserve statement-order semantics.
      for (const rename of text.matchAll(/ALTER TABLE\s+(?:IF EXISTS\s+)?([a-z_][a-z_0-9]*)\s+RENAME TO\s+([a-z_][a-z_0-9]*)/gi)) {
        if (rename[2].toLowerCase() === table) migratedColumns.get(rename[1].toLowerCase())?.delete(column);
      }
    }

    // ALTER TABLE <name> [...]; — multi-action form with comma-separated ADD COLUMN clauses.
    const alterBlockRe = /ALTER TABLE\s+(?:IF EXISTS\s+)?([a-z_][a-z_0-9]*)\s+([\s\S]*?);/gi;
    for (const m of text.matchAll(alterBlockRe)) {
      const cols = m[2].matchAll(/ADD COLUMN(?:\s+IF NOT EXISTS)?\s+([a-z_][a-z_0-9]*)/gi);
      for (const c of cols) recordColumns(m[1].toLowerCase(), c[1]);
    }

    // DROP TABLE [IF EXISTS] a, b [CASCADE]; — a dropped table is no longer part of
    // the live schema, so it must leave the reconstructed model. Without this the
    // REVERSE check below would demand a schema.ts definition for a table that no
    // longer exists.
    for (const m of text.matchAll(/DROP TABLE(?:\s+IF EXISTS)?\s+([^;]+);/gi)) {
      for (const name of m[1].split(','))
        migratedColumns.delete(name.trim().replace(/\s+CASCADE|\s+RESTRICT/i, '').toLowerCase());
    }

    // Apply this migration's renames AFTER its creates, in file order, so a later
    // migration's rename mutates columns/tables added by earlier ones.
    applyRenames(raw, text);

    // Re-apply drops after renames as well. This handles `RENAME TO new; DROP COLUMN`
    // sequences in one migration without requiring a full SQL statement parser.
    for (const { table, column } of droppedColumns(text)) {
      migratedColumns.get(table)?.delete(column);
    }
  }

  return migratedColumns;
}

function schemaDrift(texts, keysOf, cache) {
  const [allowlist, reverseAllowlist] = exemptions.map(p => keysOf(texts.get(p) ?? ''));
  const { tables, declarations } = schemaFacts(texts, cache);
  const drizzleTables = [...tables]
    .map(([table, cols]) => ({ table, cols: new Set(cols.keys()) }));

  const migratedColumns = parseTrack(texts, 'migrations');
  const siblingTracks = SIBLING_TRACKS.map((track) => ({ track, columns: parseTrack(texts, track.dir) }));

  // ── Compare ─────────────────────────────────────────────────────────────────

  const errors = [];

  for (const { table, cols } of drizzleTables) {
    const migrated = migratedColumns.get(table);
    if (!migrated) {
      // A table born on a sibling track (e.g. tool_intents, transactional-migrations/0034)
      // never exists on the primary; its columns are verified against THAT track below.
      if (siblingTracks.some(({ columns }) => columns.has(table))) continue;
      const msg = `Table '${table}' is declared in schema.ts but never created by any migration.`;
      if (allowlist.has(msg)) continue;
      errors.push(msg);
      continue;
    }
    for (const col of cols) {
      if (!migrated.has(col.toLowerCase())) {
        const msg = `Column '${table}.${col}' is declared in schema.ts but never created/added by any migration.`;
        if (allowlist.has(msg)) continue;
        errors.push(msg);
      }
    }
  }

  // ── Sibling tracks: a table's columns must exist on the DB it is WRITTEN to ──
  //
  // `api/migrations` and each sibling track target DIFFERENT Neon databases. The
  // forward check above is satisfied by the primary track, so a column added there
  // for a table that actually lives on a sibling (operational, apps) looks perfectly
  // migrated — and then fails at runtime, on every write, forever.
  //
  // That has now happened twice, both silent because the writers swallow their own
  // errors:
  //   - api_error_log.{tenant_id,source,operation,handled,context} (mig 0375 →
  //     primary): the centralized error reporter persisted NOTHING in production.
  //   - activity_log.event_key (mig 0374 → primary): the unified audit log dropped
  //     every event, ~350/hour.
  //
  // Any table CREATED in a sibling track lives on that sibling's database, so every
  // Drizzle column it declares must be present in THAT track.


  for (const { track, columns } of siblingTracks) {
    for (const { table, cols } of drizzleTables) {
      const present = columns.get(table);
      if (!present) continue;
      for (const col of cols) {
        if (present.has(col.toLowerCase())) continue;
        const msg = `Column '${table}.${col}' is missing from the ${track.label} migration track — ${table} is written to ${track.env}, so adding it under api/migrations/ does not create it.`;
        if (allowlist.has(msg)) continue;
        errors.push(msg);
      }
    }
  }

  // ── Reverse: every migrated table needs a Drizzle definition ────────────────
  //
  // Drizzle is the ONE database access layer, so a table that exists in the
  // migrations but has NO `pgTable` declaration is unreachable by design: the
  // only way to touch it would be a raw client, which is exactly what this
  // codebase no longer allows. That gap is how 9 tables (freelancer_messages,
  // ide_datasets, tenant_llm_provider_keys, …) ended up served by ad-hoc raw SQL.
  // The forward check above could never see it — it only walks schema.ts.

  const declaredTables = new Set(drizzleTables.map((t) => t.table));
  const declaredColumns = new Map(drizzleTables.map((t) => [t.table, t.cols]));

  for (const table of migratedColumns.keys()) {
    if (declaredTables.has(table)) continue;
    if (reverseAllowlist.has(table)) continue;
    errors.push(
      `Table '${table}' is created by a migration but has no pgTable() declaration in schema.ts ` +
      `— it is unreachable, since Drizzle is the only database access layer.`,
    );
  }

  // A table-level reverse check is not enough: an omitted column still forces callers
  // back onto untyped SQL even though the table itself looks mapped. Compare against the
  // same rename-aware, post-migration model used by the forward check so historical
  // table/column renames do not become false positives.
  for (const [table, columns] of migratedColumns) {
    const declared = declaredColumns.get(table);
    if (!declared) continue; // Reported by the table-level reverse check above.
    for (const column of columns) {
      if (declared.has(column)) continue;
      const msg = `Column '${table}.${column}' exists in migrations but is missing from schema.ts.`;
      if (allowlist.has(msg)) continue;
      errors.push(msg);
    }
  }
  return errors.map(message => {
    const table = /'([^'.]+)/.exec(message)?.[1];
    const at = declarations.get(table) ?? { file: 'api/migrations', line: 0 };
    return { ...at, message };
  });
}
