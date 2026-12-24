/**
 * The foreign keys the migrations leave live (`collectLiveForeignKeys`, migrationDdl.mjs) and the ones a fresh
 * schema appends because Drizzle lacks them (`migrationOnlyForeignKeys.mjs`). Plain node:test, registered in
 * checks.manifest.mjs.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { collectLiveForeignKeys, defaultForeignKeyName, readColumnReference, splitTopLevelCommas } from './migrationDdl.mjs';
import { foreignKeyStatement, liveMigrationForeignKeys, migrationOnlyForeignKeys, schemaOfStatements } from './migrationOnlyForeignKeys.mjs';

const live = (...texts) => collectLiveForeignKeys(texts.map((text, i) => ({ file: `000${i}_x.sql`, text }))).foreignKeys;
const names = (fks) => fks.map((fk) => `${fk.table}.${fk.name}`).sort();

test('inline, table-level and ALTER … ADD keys are all read, with their delete rule and default or declared name', () => {
  const fks = live(
    'CREATE TABLE a (id serial PRIMARY KEY);',
    `CREATE TABLE b (
       id serial PRIMARY KEY,
       a_id integer NOT NULL REFERENCES a(id) ON DELETE CASCADE,
       other_id integer,
       CONSTRAINT fk_b_other FOREIGN KEY (other_id) REFERENCES a(id) ON DELETE SET NULL
     );`,
    'ALTER TABLE b ADD COLUMN IF NOT EXISTS late_id integer REFERENCES a(id);',
    'ALTER TABLE b ADD CONSTRAINT fk_b_late2 FOREIGN KEY (late_id) REFERENCES a (id);',
  );
  assert.deepEqual(names(fks), ['b.b_a_id_fkey', 'b.b_late_id_fkey', 'b.fk_b_other']);
  const byName = Object.fromEntries(fks.map((fk) => [fk.name, fk]));
  assert.equal(byName.b_a_id_fkey.onDelete, 'cascade');
  assert.equal(byName.fk_b_other.onDelete, 'set null');
  assert.equal(byName.b_late_id_fkey.onDelete, 'no action');
});

test('regression: a key a later migration drops is excluded — DROP CONSTRAINT, DROP COLUMN, DROP TABLE', () => {
  const fks = live(
    'CREATE TABLE a (id serial PRIMARY KEY); CREATE TABLE gone (id serial PRIMARY KEY);',
    'CREATE TABLE b (id serial PRIMARY KEY, x integer REFERENCES a(id), y integer REFERENCES a(id), z integer REFERENCES gone(id), w integer REFERENCES a(id));',
    'ALTER TABLE b DROP CONSTRAINT IF EXISTS b_x_fkey;',
    'ALTER TABLE b DROP COLUMN y;',
    'DROP TABLE IF EXISTS gone CASCADE;',
  );
  assert.deepEqual(names(fks), ['b.b_w_fkey']);
});

test('regression: a DROP CONSTRAINT IF EXISTS before re-adding the same key (the 0418 pattern) leaves it live', () => {
  const fks = live(
    'CREATE TABLE tenants (id serial PRIMARY KEY); CREATE TABLE objects (id uuid PRIMARY KEY, tenant_id integer);',
    'ALTER TABLE objects DROP CONSTRAINT IF EXISTS fk_objects_tenant;\nALTER TABLE objects ADD CONSTRAINT fk_objects_tenant\n  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;',
  );
  assert.deepEqual(names(fks), ['objects.fk_objects_tenant']);
});

test('renames move a key to the new table or column name, keeping its constraint name', () => {
  const fks = live(
    'CREATE TABLE a (id serial PRIMARY KEY); CREATE TABLE b (id serial PRIMARY KEY, a_id integer REFERENCES a(id));',
    'ALTER TABLE b RENAME COLUMN a_id TO parent_id;',
    'ALTER TABLE b RENAME TO bee;',
    'ALTER TABLE a RENAME TO ay;',
  );
  assert.equal(fks.length, 1);
  assert.deepEqual({ table: fks[0].table, columns: fks[0].columns, refTable: fks[0].refTable, name: fks[0].name },
    { table: 'bee', columns: ['parent_id'], refTable: 'ay', name: 'b_a_id_fkey' });
});

test('a CREATE TABLE IF NOT EXISTS of an existing table and an ADD COLUMN IF NOT EXISTS of a known column add nothing', () => {
  const fks = live(
    'CREATE TABLE a (id serial PRIMARY KEY); CREATE TABLE b (id serial PRIMARY KEY, a_id integer);',
    'CREATE TABLE IF NOT EXISTS b (id serial PRIMARY KEY, a_id integer REFERENCES a(id));',
    'ALTER TABLE b ADD COLUMN IF NOT EXISTS a_id integer REFERENCES a(id);',
  );
  assert.deepEqual(fks, []);
});

test('DDL inside a DO block is reported as unparsed, never guessed', () => {
  const { foreignKeys, unparsed } = collectLiveForeignKeys([{ file: '0001_do.sql', text: "DO $$ BEGIN EXECUTE 'ALTER TABLE b ADD FOREIGN KEY (a_id) REFERENCES a(id)'; END $$;" }]);
  assert.deepEqual(foreignKeys, []);
  assert.deepEqual(unparsed.map((u) => u.file), ['0001_do.sql']);
});

test('the default name is Postgres\'s, shortened to 63 characters the way makeObjectName shortens it', () => {
  assert.equal(defaultForeignKeyName('tenant_models', ['project_id']), 'tenant_models_project_id_fkey');
  const long = defaultForeignKeyName('a'.repeat(50), ['b'.repeat(30)]);
  assert.equal(long.length, 63);
  assert.ok(long.endsWith('_fkey'));
});

test('the shared clause helpers split on top-level commas and read a column\'s REFERENCES', () => {
  assert.deepEqual(splitTopLevelCommas('a numeric(10,2), b int, PRIMARY KEY (a, b)'), ['a numeric(10,2)', 'b int', 'PRIMARY KEY (a, b)']);
  assert.deepEqual(readColumnReference('owner_id integer REFERENCES users(id)'), { column: 'owner_id', refTable: 'users', refColumn: 'id' });
  assert.equal(readColumnReference('owner_id integer'), null);
});

const generated = [
  'CREATE TABLE "tenants" (\n\t"id" serial PRIMARY KEY NOT NULL\n);',
  'CREATE TABLE "projects" (\n\t"id" bigserial PRIMARY KEY NOT NULL,\n\t"tenant_id" integer NOT NULL\n);',
  'CREATE TABLE "keys" (\n\t"tenant_id" integer NOT NULL,\n\t"provider" text NOT NULL,\n\tCONSTRAINT "keys_pk" PRIMARY KEY("tenant_id","provider")\n);',
  'CREATE TABLE "child" (\n\t"id" uuid PRIMARY KEY NOT NULL,\n\t"tenant_id" integer,\n\t"project_id" bigint,\n\t"label" text,\n\t"provider" text\n);',
  'ALTER TABLE "projects" ADD CONSTRAINT "projects_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;',
];
const fk = (over) => ({ name: 'x_fkey', table: 'child', columns: ['tenant_id'], refTable: 'tenants', refColumns: ['id'], onDelete: 'cascade', file: '0001.sql', ...over });

test('the generated DDL is read for tables, column types, unique keys and the keys Drizzle declares', () => {
  const schema = schemaOfStatements(generated);
  assert.equal(schema.tables.get('child').get('project_id'), 'bigint');
  assert.ok(schema.uniqueKeys.get('tenants').has('id'));
  assert.ok(schema.uniqueKeys.get('keys').has('provider,tenant_id'));
  assert.ok(schema.foreignKeys.has('projects|tenant_id|tenants'));
});

test('regression: a key Drizzle lacks is added; one it declares (under any name) is not; one this schema cannot hold is skipped with its reason', () => {
  const { add, skipped } = migrationOnlyForeignKeys(generated, [
    fk({ name: 'fk_child_tenant' }),
    fk({ name: 'child_project_id_fkey', columns: ['project_id'], refTable: 'projects' }),
    fk({ name: 'projects_tenant_id_fkey', table: 'projects' }), // Drizzle declares it
    fk({ name: 'fk_child_label', columns: ['label'], refTable: 'projects' }), // text → bigint
    fk({ name: 'fk_child_keys', columns: ['provider'], refTable: 'keys', refColumns: ['provider'] }), // not unique alone
    fk({ name: 'fk_retired', table: 'retired' }),
  ]);
  assert.deepEqual(add.map((k) => k.name), ['fk_child_tenant', 'child_project_id_fkey']);
  assert.deepEqual(skipped.map((s) => `${s.fk.name}:${s.reason}`), ['fk_child_label:type', 'fk_child_keys:not-unique', 'fk_retired:absent']);
});

test('a key becomes the statement form drizzle-kit writes for its own keys', () => {
  assert.equal(
    foreignKeyStatement(fk({ name: 'fk_child_tenant' })),
    'ALTER TABLE "child" ADD CONSTRAINT "fk_child_tenant" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;',
  );
});

test('regression: the real migrations leave the plain-id references live, under the names production has', () => {
  const apiRoot = fileURLToPath(new URL('../../', import.meta.url));
  const { foreignKeys } = liveMigrationForeignKeys(apiRoot);
  const byName = new Map(foreignKeys.map((k) => [`${k.table}.${k.name}`, k]));
  const expected = [
    ['proposal_evaluations.proposal_evaluations_job_id_fkey', 'job_postings', 'set null'],
    ['objects.fk_objects_tenant', 'tenants', 'cascade'],
    ['tenant_models.tenant_models_persona_id_fkey', 'marketplace_personas', 'set null'],
    ['tenant_models.tenant_models_project_id_fkey', 'projects', 'cascade'],
    ['model_artifacts.model_artifacts_source_job_id_fkey', 'ide_training_jobs', 'set null'],
    ['model_artifacts.model_artifacts_source_dataset_id_fkey', 'ide_datasets', 'set null'],
    ['model_evals.model_evals_dataset_id_fkey', 'ide_datasets', 'set null'],
    ['ide_training_jobs.ide_training_jobs_base_artifact_id_fkey', 'model_artifacts', 'set null'],
    ['ide_training_jobs.ide_training_jobs_output_artifact_id_fkey', 'model_artifacts', 'set null'],
    ['ide_agents.ide_agents_tenant_model_id_fkey', 'tenant_models', 'set null'],
    ['model_artifact_uploads.model_artifact_uploads_job_id_fkey', 'ide_training_jobs', 'cascade'],
  ];
  for (const [key, refTable, onDelete] of expected) {
    const found = byName.get(key);
    assert.ok(found, `${key} is live`);
    assert.equal(found.refTable, refTable, key);
    assert.equal(found.onDelete, onDelete, key);
  }
});
