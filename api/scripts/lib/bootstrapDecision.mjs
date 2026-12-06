/**
 * What `bootstrap-db.mjs` does given how many tables `public` already has.
 *
 *   'run'    — build the schema (empty database, or --force over an existing one)
 *   'skip'   — database already populated and --if-empty was given: nothing to do, exit 0
 *   'refuse' — database already populated and no flag: refuse, exit 1
 *
 * --force wins over --if-empty: it is the explicit "rebuild it" request.
 */
export function bootstrapDecision(existingTables, { force = false, ifEmpty = false } = {}) {
  if (existingTables <= 0) return 'run';
  if (force) return 'run';
  return ifEmpty ? 'skip' : 'refuse';
}
