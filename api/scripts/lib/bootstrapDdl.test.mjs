/** The one fresh-schema DDL preparation (`bootstrapDdl.mjs`): plain node:test, registered in checks.manifest.mjs. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bootstrapDdlStatements, demoteDoublePrimaryKeys, STATEMENT_BREAKPOINT } from './bootstrapDdl.mjs';

const doubleKey = [
  'CREATE TABLE "pairs" (',
  '\t"id" serial PRIMARY KEY NOT NULL,',
  '\t"a" integer NOT NULL,',
  '\t"b" integer NOT NULL,',
  '\tCONSTRAINT "pairs_a_b_pk" PRIMARY KEY("a","b")',
  ');',
].join('\n');
const singleKey = ['CREATE TABLE "solo" (', '\t"a" integer NOT NULL,', '\tCONSTRAINT "solo_pk" PRIMARY KEY("a")', ');'].join('\n');
const fk = 'ALTER TABLE "pairs" ADD CONSTRAINT "pairs_fk" FOREIGN KEY ("a") REFERENCES "public"."solo"("a");';
const index = 'CREATE UNIQUE INDEX "uq_solo_a" ON "solo" USING btree ("a");';

test('regression: a table with a column key AND a composite key keeps the column key and demotes the composite to UNIQUE', () => {
  const { ddl, demoted } = demoteDoublePrimaryKeys(doubleKey);
  assert.deepEqual(demoted, ['pairs']);
  assert.match(ddl, /CONSTRAINT "pairs_a_b_pk" UNIQUE\("a","b"\)/);
  assert.match(ddl, /"id" serial PRIMARY KEY NOT NULL/);
});

test('a table with only a composite key is left as written', () => {
  const { ddl, demoted } = demoteDoublePrimaryKeys(singleKey);
  assert.deepEqual(demoted, []);
  assert.equal(ddl, singleKey);
});

test('regression: drizzle-kit output becomes split statements with every foreign key after the indexes (same order bootstrap-db applied)', () => {
  const generated = [doubleKey, fk, singleKey, index].join(`\n${STATEMENT_BREAKPOINT}\n`);
  const { statements, demoted } = bootstrapDdlStatements(generated);
  assert.deepEqual(demoted, ['pairs']);
  assert.equal(statements.length, 4);
  assert.ok(statements.every((s) => !s.includes(STATEMENT_BREAKPOINT)));
  assert.match(statements[0], /CREATE TABLE "pairs"/);
  assert.match(statements[1], /CREATE TABLE "solo"/);
  assert.match(statements[2], /CREATE UNIQUE INDEX "uq_solo_a"/);
  assert.match(statements[3], /FOREIGN KEY/);
});
