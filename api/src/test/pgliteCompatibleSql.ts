/**
 * THE one PGlite-compatibility rewrite every PGlite test shares: the full-schema harness
 * (`./pgliteSchema`) and the per-migration fixtures (e.g. run-delta) both go through it.
 */

/**
 * Rewrite SQL written for Neon so PGlite (which ships no pgvector) can apply it:
 *
 *  - `CREATE EXTENSION ... vector` becomes a no-op, since PGlite has no such extension to load;
 *  - every pgvector column type becomes `text`: `vector(N)` and `halfvec(N)`, schema-qualified (`public.vector(N)`,
 *    `"public"."vector"(N)`) or not, and the bare dimensionless `vector` / `halfvec` in a type position (followed by the end
 *    of the column: `,`, `;`, `)`, `NOT`, `NULL`, `DEFAULT`, `[]` or the line's end);
 *  - every vector-only index (`USING hnsw` / `USING ivfflat`) is dropped.
 *
 * WHY THAT IS SAFE. Only approximate-nearest-neighbour reads use those columns and
 * indexes, and nothing a PGlite test drives issues one: the bench and the run-delta
 * tests write and read rows by id, and embeddings are null or opaque there. A `text`
 * column still accepts the NULL or the serialised value a writer binds. A test that
 * needs real vector search cannot run on PGlite and must not use this.
 *
 * `tsvector` / `to_tsvector` are untouched: the `\b` before `vector` does not match inside
 * `tsvector`, and neither do operator classes (`vector_cosine_ops`): `_` is a word character.
 * A quoted bare `"vector"` is left alone, as it can only be an identifier there.
 */
const PGVECTOR_SIZED = /(?:"?public"?\.)?"?\b(?:vector|halfvec)\b"?\(\d+\)/gi;
const PGVECTOR_BARE = /(?<=\s)(?:public\.)?\b(?:vector|halfvec)\b(?!\s*\()(?=\s*(?:\[\]|[,;)]|$|NOT\b|NULL\b|DEFAULT\b))/gim;

export function pgliteCompatibleSql(sql: string): string {
  return sql
    .replace(/CREATE\s+EXTENSION\s+(?:IF\s+NOT\s+EXISTS\s+)?"?vector"?[^;]*;?/gi, '')
    .replace(PGVECTOR_SIZED, 'text')
    .replace(PGVECTOR_BARE, 'text')
    .replace(/CREATE\s+(?:UNIQUE\s+)?INDEX[^;]*?USING\s+"?(?:hnsw|ivfflat)"?[^;]*;?/gi, '');
}
