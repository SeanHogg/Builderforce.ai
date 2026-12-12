/**
 * Types for the shared SQL statement splitter (`splitSqlStatements.mjs`), so a typechecked
 * test can import it without an `any`. Splits on top-level semicolons; quote-, comment- and
 * dollar-quote-aware.
 */
export function splitSqlStatements(input: string): string[];
