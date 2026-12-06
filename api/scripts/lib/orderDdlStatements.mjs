/**
 * The order `bootstrap-db.mjs` applies drizzle-kit's DDL in.
 *
 * drizzle-kit emits every foreign key before any index. A foreign key may reference a
 * column that only a unique INDEX covers (agent_assignments.agent_handle), and Postgres
 * refuses the constraint until that index exists — so foreign keys are moved after
 * everything else. Relative order within each group is kept.
 */
const FOREIGN_KEY = /^\s*ALTER TABLE\s+\S+\s+ADD CONSTRAINT\s+\S+\s+FOREIGN KEY/i;

export function orderDdlStatements(statements) {
  return [...statements.filter((s) => !FOREIGN_KEY.test(s)), ...statements.filter((s) => FOREIGN_KEY.test(s))];
}
