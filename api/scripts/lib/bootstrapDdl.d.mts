/** Types for the shared fresh-schema DDL preparation (`bootstrapDdl.mjs`). */
export const STATEMENT_BREAKPOINT: string;
export function demoteDoublePrimaryKeys(generated: string): { ddl: string; demoted: string[] };
export function bootstrapDdlStatements(generated: string): { statements: string[]; demoted: string[] };
