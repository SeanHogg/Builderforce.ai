/**
 * THE reading of a migration's `-- @schema-drift-rename-*` directives.
 *
 * A migration whose renames are dynamic (0078 renames every `*claw*` table and column from a DO block
 * that loops over information_schema) has no literal `RENAME` for a lexical reader to follow; its
 * directives declare the same transformation:
 *
 *     -- @schema-drift-rename-table   old_name -> new_name
 *     -- @schema-drift-rename-replace old_substr -> new_substr   (every table and column name)
 *
 * `check-schema-drift.mjs`, `check-migrations.mjs` and the live foreign-key reading
 * (`collectLiveForeignKeys`, migrationDdl.mjs) all read them here, so they cannot disagree. Read from
 * the RAW file text: the directives are comments.
 */

const RENAME_TABLE_RE = /--\s*@schema-drift-rename-table\s+([a-z_][a-z_0-9]*)\s*->\s*([a-z_][a-z_0-9]*)/gi;
const RENAME_REPLACE_RE = /--\s*@schema-drift-rename-replace\s+([a-z_][a-z_0-9]*)\s*->\s*([a-z_][a-z_0-9]*)/gi;

const pairs = (raw, re) => [...raw.matchAll(re)].map((m) => ({ from: m[1].toLowerCase(), to: m[2].toLowerCase() }));

/**
 * The directives one migration declares, in file order within each kind. Apply `tables` before
 * `replaces`: an explicit table rename is the special case a substring replace would mangle.
 *
 * @param {string} raw the migration's raw text
 * @returns {{ tables: Array<{ from: string, to: string }>, replaces: Array<{ from: string, to: string }> }}
 */
export function readRenameDirectives(raw) {
  return { tables: pairs(raw, RENAME_TABLE_RE), replaces: pairs(raw, RENAME_REPLACE_RE) };
}
