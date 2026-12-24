/** Types for the migration-only foreign keys a fresh schema appends (`migrationOnlyForeignKeys.mjs`). */
export interface LiveForeignKey {
  name: string;
  table: string;
  columns: string[];
  refTable: string;
  refColumns: string[];
  onDelete: string;
  file: string;
}
export type SkipReason = 'absent' | 'type' | 'not-unique' | 'name-taken';
export interface SkippedForeignKey {
  fk: LiveForeignKey;
  reason: SkipReason;
}
export interface UnparsedDdl {
  file: string;
  reason: string;
}
export function liveMigrationForeignKeys(apiRoot: string): { foreignKeys: LiveForeignKey[]; unparsed: UnparsedDdl[] };
export function primaryKeysOutsideSiblings(
  tracks: ReadonlyArray<{ track: { sibling: boolean }; live: { foreignKeys: LiveForeignKey[]; unparsed: UnparsedDdl[] } }>,
  siblingTables: ReadonlySet<string>,
): { foreignKeys: LiveForeignKey[]; unparsed: UnparsedDdl[] };
export function schemaOfStatements(statements: readonly string[]): {
  tables: Map<string, Map<string, string>>;
  uniqueKeys: Map<string, Set<string>>;
  foreignKeys: Set<string>;
  constraintNames: Set<string>;
};
export function migrationOnlyForeignKeys(
  statements: readonly string[],
  derived: readonly LiveForeignKey[],
): { add: LiveForeignKey[]; skipped: SkippedForeignKey[] };
export function foreignKeyStatement(fk: LiveForeignKey): string;
export function migrationOnlyForeignKeyStatements(
  statements: readonly string[],
  apiRoot: string,
): { statements: string[]; added: LiveForeignKey[]; skipped: SkippedForeignKey[]; unparsed: UnparsedDdl[] };
