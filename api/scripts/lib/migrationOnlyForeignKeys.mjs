/**
 * THE foreign keys a fresh schema gets from the MIGRATIONS because the Drizzle schema does not
 * declare them — derived, never hand-listed.
 *
 * A database built FROM the Drizzle schema (`bootstrap-db.mjs`, and the full-schema PGlite harness
 * `src/test/pgliteSchema.ts`) has exactly the keys Drizzle declares. Production has every key the
 * migrations left live — the PRD 20 tenancy keys (`fk_objects_tenant`, 0418…), the plain-id
 * cross-module references (§3: `proposal_evaluations.job_id`, 0293; the Own Model registry, 1422),
 * and more. Both bootstrap paths append {@link migrationOnlyForeignKeyStatements} after the
 * generated DDL, so a bootstrapped database enforces the same integrity, under the same
 * constraint names, as one the migrations built.
 *
 * The live set is `collectLiveForeignKeys` (lib/migrationDdl.mjs): every `REFERENCES` and
 * `FOREIGN KEY` the tracks declare, minus every later `DROP CONSTRAINT` / `DROP COLUMN` /
 * `DROP TABLE`, with renames applied. A key is added only when the fresh schema can hold it; one it
 * cannot is returned as `skipped` with its reason, never forced (a failed `ADD CONSTRAINT` would
 * abort the whole bootstrap):
 *   - `absent`      its table, a column or the referenced table is not in this schema (retired);
 *   - `type`        the column types are not comparable (`fkTypesCompatible`) — schema drift;
 *   - `not-unique`  the referenced columns carry no primary key, unique constraint or full unique index;
 *   - `name-taken`  the table already has a constraint of that name.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { canonicalSqlType, collectLiveForeignKeys, fkTypesCompatible, splitTopLevelCommas } from './migrationDdl.mjs';
import { migrationFiles } from './migrationFiles.mjs';
import { MIGRATION_TRACKS } from './migrationTracks.mjs';

/**
 * The keys every migration track leaves live. Every track: a fresh database holds every track's
 * tables (one local database serves them all), and a key only ever joins tables of its own track.
 *
 * A table a SIBLING track creates (`run_model_outcomes`, `llm_usage_log`, `site_*`, …) lives in that
 * sibling database in production, so the sibling track's keys are its only keys there. The keys the
 * PRIMARY track gave it before the split (into `tenants`, `projects`, `tasks`…) cannot exist — a
 * foreign key never spans two databases — so a primary-track key with either end on a sibling-created
 * table is not live. The sibling tracks' own keys always are.
 *
 * @param {string} apiRoot the `api/` directory
 */
export function liveMigrationForeignKeys(apiRoot) {
  const tracks = MIGRATION_TRACKS.map((track) => ({ track, live: readTrack(apiRoot, track) })).filter((t) => t.live);
  // `live.tables` is what each sibling's own CREATE TABLE made — never a table it only ALTERs.
  const siblingTables = new Set(tracks.filter((t) => t.track.sibling).flatMap((t) => t.live.tables));
  return primaryKeysOutsideSiblings(tracks, siblingTables);
}

/** One track's live keys, tables and unparsed DDL; null when the track has no directory. */
function readTrack(apiRoot, track) {
  const dir = join(apiRoot, track.dir);
  if (!existsSync(dir)) return null;
  const files = migrationFiles(dir).map((f) => ({ file: `${track.dir}/${f}`, text: readFileSync(join(dir, f), 'utf8') }));
  return collectLiveForeignKeys(files);
}

/**
 * Every track's keys, less the primary-track keys that touch a table a sibling track creates.
 *
 * @param {Array<{ track: { sibling: boolean }, live: { foreignKeys: any[], unparsed: any[] } }>} tracks
 * @param {Set<string>} siblingTables
 */
export function primaryKeysOutsideSiblings(tracks, siblingTables) {
  const foreignKeys = [];
  const unparsed = [];
  for (const { track, live } of tracks) {
    const keep = track.sibling ? live.foreignKeys : live.foreignKeys.filter((fk) => !siblingTables.has(fk.table) && !siblingTables.has(fk.refTable));
    foreignKeys.push(...keep);
    unparsed.push(...live.unparsed);
  }
  return { foreignKeys, unparsed };
}

const unquote = (s) => s.trim().replace(/^"public"\./, '').replace(/"/g, '').toLowerCase();
const columnSet = (list) => list.split(',').map(unquote).sort().join(',');
const identity = (table, columns, refTable) => `${table}|${columns.join(',')}|${refTable}`;

/**
 * What a list of fresh-schema DDL statements (drizzle-kit's, as `bootstrapDdlStatements` returns
 * them) declares: each table's columns with their canonical types, the column sets that are unique
 * (primary key, unique constraint, non-partial unique index), the foreign keys, and the constraint
 * names per table.
 */
export function schemaOfStatements(statements) {
  const tables = new Map(); // table -> Map<column, canonical type>
  const uniqueKeys = new Map(); // table -> Set<sorted column list>
  const foreignKeys = new Set(); // identity
  const constraintNames = new Set(); // `${table}|${name}`
  const addUnique = (table, columns) => {
    if (!uniqueKeys.has(table)) uniqueKeys.set(table, new Set());
    uniqueKeys.get(table).add(columns);
  };

  for (const statement of statements) {
    const create = /^\s*CREATE TABLE (?:IF NOT EXISTS )?("[^"]+"(?:\."[^"]+")?)\s*\(([\s\S]*)\)\s*;?\s*$/i.exec(statement);
    if (create) {
      const table = unquote(create[1]);
      const columns = new Map();
      for (const clause of splitTopLevelCommas(create[2])) {
        const named = /^CONSTRAINT\s+"([^"]+)"\s+(PRIMARY KEY|UNIQUE)(?:\s+NULLS NOT DISTINCT)?\s*\(([^)]*)\)/i.exec(clause);
        if (named) {
          constraintNames.add(`${table}|${named[1].toLowerCase()}`);
          addUnique(table, columnSet(named[3]));
          continue;
        }
        const column = /^"([^"]+)"\s+([\s\S]+)$/.exec(clause);
        if (!column) continue;
        const name = column[1].toLowerCase();
        columns.set(name, canonicalSqlType(column[2]));
        if (/\bPRIMARY KEY\b|\bUNIQUE\b/i.test(column[2])) addUnique(table, name);
      }
      tables.set(table, columns);
      continue;
    }
    const index = /^\s*CREATE UNIQUE INDEX (?:IF NOT EXISTS )?"[^"]+" ON ("[^"]+"(?:\."[^"]+")?)(?: USING \w+)?\s*\(([^()]*)\)\s*;?\s*$/i.exec(statement);
    if (index) {
      // A partial (WHERE) or expression index cannot back a foreign key; neither matches this pattern.
      addUnique(unquote(index[1]), columnSet(index[2].replace(/\s+(ASC|DESC|NULLS (FIRST|LAST)|\w+_ops)\b/gi, '')));
      continue;
    }
    const fk = /^\s*ALTER TABLE ("[^"]+"(?:\."[^"]+")?) ADD CONSTRAINT "([^"]+)" FOREIGN KEY \(([^)]*)\) REFERENCES ("[^"]+"(?:\."[^"]+")?)/i.exec(statement);
    if (fk) {
      const table = unquote(fk[1]);
      constraintNames.add(`${table}|${fk[2].toLowerCase()}`);
      foreignKeys.add(identity(table, fk[3].split(',').map(unquote), unquote(fk[4])));
      continue;
    }
    const other = /^\s*ALTER TABLE ("[^"]+"(?:\."[^"]+")?) ADD CONSTRAINT "([^"]+)"/i.exec(statement);
    if (other) constraintNames.add(`${unquote(other[1])}|${other[2].toLowerCase()}`);
  }
  return { tables, uniqueKeys, foreignKeys, constraintNames };
}

/**
 * The live migration keys the fresh schema in `statements` lacks: `add` (applicable, in a stable
 * order) and `skipped` (with the reason it cannot be applied). A key Drizzle already declares —
 * same table, columns and referenced table, whatever its name — is neither.
 */
export function migrationOnlyForeignKeys(statements, derived) {
  const schema = schemaOfStatements(statements);
  const add = [];
  const skipped = [];
  for (const fk of derived) {
    const table = schema.tables.get(fk.table);
    const ref = schema.tables.get(fk.refTable);
    if (!table || !ref || !fk.columns.every((c) => table.has(c)) || !fk.refColumns.every((c) => ref.has(c))) {
      skipped.push({ fk, reason: 'absent' });
      continue;
    }
    if (schema.foreignKeys.has(identity(fk.table, fk.columns, fk.refTable))) continue;
    if (fk.columns.some((c, i) => !fkTypesCompatible(table.get(c), ref.get(fk.refColumns[i])))) {
      skipped.push({ fk, reason: 'type' });
      continue;
    }
    if (!schema.uniqueKeys.get(fk.refTable)?.has([...fk.refColumns].sort().join(','))) {
      skipped.push({ fk, reason: 'not-unique' });
      continue;
    }
    if (schema.constraintNames.has(`${fk.table}|${fk.name}`)) {
      skipped.push({ fk, reason: 'name-taken' });
      continue;
    }
    schema.constraintNames.add(`${fk.table}|${fk.name}`);
    schema.foreignKeys.add(identity(fk.table, fk.columns, fk.refTable));
    add.push(fk);
  }
  return { add, skipped };
}

/** One key, in the statement form drizzle-kit writes for its own foreign keys. */
export function foreignKeyStatement(fk) {
  const cols = (list) => list.map((c) => `"${c}"`).join(',');
  return `ALTER TABLE "${fk.table}" ADD CONSTRAINT "${fk.name}" FOREIGN KEY (${cols(fk.columns)}) ` +
    `REFERENCES "public"."${fk.refTable}"(${cols(fk.refColumns)}) ON DELETE ${fk.onDelete} ON UPDATE no action;`;
}

/**
 * The statements a fresh schema appends after `statements` (every table exists by then), and the
 * keys it had to skip. Both bootstrap paths call this; neither keeps a list of its own.
 *
 * @param {readonly string[]} statements the generated fresh-schema DDL, in apply order
 * @param {string} apiRoot the `api/` directory
 */
export function migrationOnlyForeignKeyStatements(statements, apiRoot) {
  const { foreignKeys, unparsed } = liveMigrationForeignKeys(apiRoot);
  const { add, skipped } = migrationOnlyForeignKeys(statements, foreignKeys);
  return { statements: add.map(foreignKeyStatement), added: add, skipped, unparsed };
}
