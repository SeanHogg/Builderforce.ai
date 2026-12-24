/**
 * The foreign keys the migrations leave live (`collectLiveForeignKeys`, migrationDdl.mjs) and the ones a fresh
 * schema appends because Drizzle lacks them (`migrationOnlyForeignKeys.mjs`). Plain node:test, registered in
 * checks.manifest.mjs.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { collectLiveForeignKeys, defaultForeignKeyName, readColumnReference, splitTopLevelCommas } from './migrationDdl.mjs';
import { constantExecuteSql, doBlockBody, doBlockTableStatements } from './migrationDoBlocks.mjs';
import { foreignKeyStatement, liveMigrationForeignKeys, migrationOnlyForeignKeys, primaryKeysOutsideSiblings, schemaOfStatements } from './migrationOnlyForeignKeys.mjs';
import { readRenameDirectives } from './schemaDriftRenames.mjs';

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
  const { foreignKeys, unparsed } = collectLiveForeignKeys([{ file: '0001_do.sql', text: "DO $$ BEGIN EXECUTE format('ALTER TABLE %I ADD FOREIGN KEY (a_id) REFERENCES a(id)', 'b'); END $$;" }]);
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

// ── DO blocks and rename directives ─────────────────────────────────────────────────────────────

test('a DO block\'s body is read from its dollar quotes, whatever the tag or LANGUAGE clause', () => {
  assert.equal(doBlockBody('DO $$ BEGIN NULL; END $$'), ' BEGIN NULL; END ');
  assert.equal(doBlockBody('DO LANGUAGE plpgsql $body$ BEGIN NULL; END $body$;'), ' BEGIN NULL; END ');
  assert.equal(doBlockBody("DO 'BEGIN NULL; END'"), null);
  assert.equal(doBlockBody('ALTER TABLE a ADD COLUMN b int'), null);
});

test('the static table DDL of a DO body is taken from behind its guards, in body order', () => {
  const { statements, dynamic, unrecognised } = doBlockTableStatements(`
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_b_a'
                     AND contype = 'f' AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY%') THEN
        ALTER TABLE b ADD CONSTRAINT fk_b_a FOREIGN KEY (a_id) REFERENCES a(id) ON DELETE CASCADE;
      END IF;
      BEGIN
        ALTER TABLE c ADD COLUMN a_id integer REFERENCES a(id);
      EXCEPTION WHEN duplicate_column THEN NULL;
      END;
      ALTER TYPE spec_status RENAME TO spec_status_old;
      INSERT INTO settings (feature) SELECT 'x' FROM user_brain_preferences p;
      UPDATE b SET a_id = NULL;
    END`);
  assert.deepEqual(statements, [
    'ALTER TABLE b ADD CONSTRAINT fk_b_a FOREIGN KEY (a_id) REFERENCES a(id) ON DELETE CASCADE',
    'ALTER TABLE c ADD COLUMN a_id integer REFERENCES a(id)',
  ]);
  // A catalog lookup's 'FOREIGN KEY' literal, a type rename and `…preferences p` are not key DDL.
  assert.deepEqual(dynamic, []);
  assert.deepEqual(unrecognised, []);
});

test('an EXECUTE of one constant literal is static SQL; one built with format or || is dynamic', () => {
  assert.equal(constantExecuteSql("EXECUTE 'DROP TABLE t'"), 'DROP TABLE t');
  assert.equal(constantExecuteSql("THEN EXECUTE 'ALTER TABLE t ADD COLUMN n text DEFAULT ''x'''"), "ALTER TABLE t ADD COLUMN n text DEFAULT 'x'");
  assert.equal(constantExecuteSql('EXECUTE $q$ALTER TABLE t RENAME TO u$q$'), 'ALTER TABLE t RENAME TO u');
  assert.equal(constantExecuteSql("EXECUTE format('DROP TABLE %I', t)"), null);
  assert.equal(constantExecuteSql("EXECUTE 'DROP TABLE ' || t"), null);

  const { statements, dynamic } = doBlockTableStatements(`BEGIN
    EXECUTE 'DROP TABLE gone';
    FOR r IN SELECT 1 LOOP EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', r.t, r.c); END LOOP;
    FOR r IN SELECT 1 LOOP EXECUTE format('ALTER TABLE %I RENAME COLUMN %I TO %I', r.t, r.c, r.n); END LOOP;
  END`);
  assert.deepEqual(statements, ['DROP TABLE gone']);
  assert.deepEqual(dynamic.map((d) => d.renameOnly), [false, true]);
});

test('the rename directives are read from the raw file, table renames and substring replaces apart', () => {
  assert.deepEqual(
    readRenameDirectives('-- @schema-drift-rename-table coderclaw_instances -> agent_hosts\n--   @schema-drift-rename-replace CLAW -> agent_host\nSELECT 1;'),
    { tables: [{ from: 'coderclaw_instances', to: 'agent_hosts' }], replaces: [{ from: 'claw', to: 'agent_host' }] },
  );
  assert.deepEqual(readRenameDirectives('SELECT 1;'), { tables: [], replaces: [] });
});

test('regression: a foreign key a DO block adds behind an IF NOT EXISTS guard is live', () => {
  const fks = live(
    'CREATE TABLE a (id serial PRIMARY KEY); CREATE TABLE b (id serial PRIMARY KEY, a_id integer);',
    `DO $$ BEGIN
       IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_b_a') THEN
         ALTER TABLE b ADD CONSTRAINT fk_b_a FOREIGN KEY (a_id) REFERENCES a(id) ON DELETE SET NULL;
       END IF;
     END $$;`,
  );
  assert.deepEqual(fks.map((k) => [k.table, k.name, k.onDelete]), [['b', 'fk_b_a', 'set null']]);
});

test('regression: a DO block that drops a key and re-adds it with ON DELETE CASCADE leaves the cascade (the 1334 pattern)', () => {
  const fks = live(
    'CREATE TABLE tenants (id serial PRIMARY KEY); CREATE TABLE salts (id serial PRIMARY KEY, tenant_id integer NOT NULL REFERENCES tenants(id));',
    `DO $$ BEGIN
       ALTER TABLE salts DROP CONSTRAINT IF EXISTS salts_tenant_id_fkey;
       ALTER TABLE salts ADD CONSTRAINT salts_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
     END $$;`,
  );
  assert.deepEqual(fks.map((k) => [k.name, k.onDelete]), [['salts_tenant_id_fkey', 'cascade']]);
});

test('regression: a guarded ALTER of a table that does not exist yet does not turn its later CREATE TABLE IF NOT EXISTS into a no-op (0056 → 0123)', () => {
  const fks = live(
    'CREATE TABLE tenants (id serial PRIMARY KEY); CREATE TABLE segments (id uuid PRIMARY KEY);',
    "DO $$ BEGIN IF to_regclass('public.agents') IS NOT NULL THEN ALTER TABLE agents ADD COLUMN IF NOT EXISTS segment_id uuid REFERENCES segments(id); END IF; END $$;",
    'CREATE TABLE IF NOT EXISTS agents (id serial PRIMARY KEY, tenant_id integer REFERENCES tenants(id) ON DELETE CASCADE);',
  );
  assert.ok(names(fks).includes('agents.agents_tenant_id_fkey'));
});

test('regression: a guarded DO-block ADD COLUMN … REFERENCES on a table that does not exist yet adds no key, even once a later CREATE TABLE IF NOT EXISTS makes the column', () => {
  const fks = live(
    'CREATE TABLE s (id serial PRIMARY KEY); CREATE TABLE segments (id serial PRIMARY KEY);',
    "DO $$ BEGIN IF to_regclass('public.agents') IS NOT NULL THEN ALTER TABLE agents ADD COLUMN x int REFERENCES s(id); END IF; END $$;",
    'CREATE TABLE IF NOT EXISTS agents (id serial PRIMARY KEY, x int, segment_id int);',
  );
  assert.deepEqual(fks.filter((k) => k.table === 'agents'), []);
});

test('regression (L-2): a guarded DO-block ADD CONSTRAINT … FOREIGN KEY on a table that does not exist yet adds no key', () => {
  const fks = live(
    'CREATE TABLE s (id serial PRIMARY KEY);',
    "DO $$ BEGIN IF to_regclass('public.agents') IS NOT NULL THEN ALTER TABLE agents ADD CONSTRAINT agents_x_fk FOREIGN KEY (x) REFERENCES s(id); END IF; END $$;",
    'CREATE TABLE IF NOT EXISTS agents (id serial PRIMARY KEY, x int);',
  );
  assert.deepEqual(fks.filter((k) => k.table === 'agents'), []);
  // The same statement on a table that DOES exist is read.
  const known = live(
    'CREATE TABLE s (id serial PRIMARY KEY); CREATE TABLE agents (id serial PRIMARY KEY, x int);',
    "DO $$ BEGIN IF to_regclass('public.agents') IS NOT NULL THEN ALTER TABLE agents ADD CONSTRAINT agents_x_fk FOREIGN KEY (x) REFERENCES s(id); END IF; END $$;",
  );
  assert.deepEqual(names(known), ['agents.agents_x_fk']);
});

test('regression (L-3): `tables` names only what the track\'s CREATE TABLE made — an ALTER of another track\'s table never counts', () => {
  const read = (...texts) => collectLiveForeignKeys(texts.map((text, i) => ({ file: `000${i}_x.sql`, text }))).tables;
  assert.deepEqual(read(
    'CREATE TABLE site_pages (id serial PRIMARY KEY);',
    'ALTER TABLE tenants ADD COLUMN site_count integer;',
  ), ['site_pages']);
  // Renamed and dropped tables follow their CREATE.
  assert.deepEqual(read(
    'CREATE TABLE a (id serial PRIMARY KEY); CREATE TABLE b (id serial PRIMARY KEY);',
    'ALTER TABLE a RENAME TO a2; DROP TABLE b;',
  ), ['a2']);
  // So a primary-track key into `tenants` survives a sibling that merely ALTERs `tenants`.
  const key = (table, refTable) => fk({ name: `${table}_${refTable}_fkey`, table, refTable });
  const sibling = read('CREATE TABLE site_pages (id serial PRIMARY KEY);', 'ALTER TABLE tenants ADD COLUMN site_count integer;');
  const { foreignKeys } = primaryKeysOutsideSiblings([
    { track: { sibling: false }, live: { foreignKeys: [key('projects', 'tenants')], unparsed: [] } },
  ], new Set(sibling));
  assert.deepEqual(foreignKeys.map((k) => `${k.table}->${k.refTable}`), ['projects->tenants']);
});

test('regression: ALTER TABLE … RENAME CONSTRAINT renames the live key, so a later DROP of the new name drops it', () => {
  const renamed = live(
    'CREATE TABLE a (id serial PRIMARY KEY); CREATE TABLE b (id serial PRIMARY KEY, a_id integer REFERENCES a(id));',
    'ALTER TABLE b RENAME CONSTRAINT b_a_id_fkey TO fk_b_a;',
  );
  assert.deepEqual(names(renamed), ['b.fk_b_a']);
  const dropped = live(
    'CREATE TABLE a (id serial PRIMARY KEY); CREATE TABLE b (id serial PRIMARY KEY, a_id integer REFERENCES a(id));',
    'ALTER TABLE b RENAME CONSTRAINT "b_a_id_fkey" TO "fk_b_a";',
    'ALTER TABLE b DROP CONSTRAINT IF EXISTS fk_b_a;',
  );
  assert.deepEqual(dropped, []);
});

test('regression: two keys of the same identity are tracked by name — dropping one leaves the other live', () => {
  const fks = live(
    'CREATE TABLE a (id serial PRIMARY KEY); CREATE TABLE b (id serial PRIMARY KEY, a_id integer REFERENCES a(id));',
    'ALTER TABLE b ADD CONSTRAINT fk_b_a FOREIGN KEY (a_id) REFERENCES a(id) ON DELETE CASCADE;',
    'ALTER TABLE b DROP CONSTRAINT b_a_id_fkey;',
  );
  assert.deepEqual(fks.map((k) => [k.table, k.name, k.onDelete]), [['b', 'fk_b_a', 'cascade']]);
  // While both are live the result still holds one key per identity: the first.
  const both = live(
    'CREATE TABLE a (id serial PRIMARY KEY); CREATE TABLE b (id serial PRIMARY KEY, a_id integer REFERENCES a(id));',
    'ALTER TABLE b ADD CONSTRAINT fk_b_a FOREIGN KEY (a_id) REFERENCES a(id);',
  );
  assert.deepEqual(names(both), ['b.b_a_id_fkey']);
});

test('regression: a primary-track key on (or into) a table a sibling track creates is not live; the sibling\'s own keys are', () => {
  const key = (table, refTable) => fk({ name: `${table}_${refTable}_fkey`, table, refTable });
  const { foreignKeys } = primaryKeysOutsideSiblings([
    { track: { sibling: false }, live: { foreignKeys: [key('child', 'tenants'), key('outcomes', 'tenants'), key('child', 'outcomes')], unparsed: [] } },
    { track: { sibling: true }, live: { foreignKeys: [key('outcomes', 'runs')], unparsed: [] } },
  ], new Set(['outcomes', 'runs']));
  assert.deepEqual(foreignKeys.map((k) => `${k.table}->${k.refTable}`), ['child->tenants', 'outcomes->runs']);
});

test('regression: the real run_model_outcomes (a transactional-track table) gets no tenants / projects / tasks key from its primary-era DDL', () => {
  const apiRoot = fileURLToPath(new URL('../../', import.meta.url));
  const { foreignKeys } = liveMigrationForeignKeys(apiRoot);
  const outcomes = foreignKeys.filter((k) => k.table === 'run_model_outcomes').map((k) => k.refTable);
  for (const parent of ['tenants', 'projects', 'tasks']) assert.ok(!outcomes.includes(parent), `run_model_outcomes → ${parent} is not live`);
});

test('regression: a file\'s rename directives move the keys its dynamic DO block renamed, and its dynamic renames are not unparsed', () => {
  const { foreignKeys, unparsed } = collectLiveForeignKeys([
    { file: '0001.sql', text: 'CREATE TABLE coderclaw_instances (id serial PRIMARY KEY); CREATE TABLE tasks (id serial PRIMARY KEY, assigned_claw_id integer REFERENCES coderclaw_instances(id));' },
    {
      file: '0002.sql',
      text: `-- @schema-drift-rename-table coderclaw_instances -> agent_hosts
-- @schema-drift-rename-replace claw -> agent_host
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT table_name, column_name FROM information_schema.columns WHERE column_name LIKE '%claw%' LOOP
    EXECUTE format('ALTER TABLE %I RENAME COLUMN %I TO %I', r.table_name, r.column_name, replace(r.column_name, 'claw', 'agent_host'));
  END LOOP;
END $$;`,
    },
  ]);
  assert.deepEqual(foreignKeys.map((k) => [k.table, k.columns.join(','), k.refTable, k.name]),
    [['tasks', 'assigned_agent_host_id', 'agent_hosts', 'tasks_assigned_claw_id_fkey']]);
  assert.deepEqual(unparsed, []);
});

test('regression: a function body\'s DDL is reported with its file and reason, never read', () => {
  const { foreignKeys, unparsed } = collectLiveForeignKeys([{
    file: '0001_fn.sql',
    text: 'CREATE OR REPLACE FUNCTION f() RETURNS void AS $$ BEGIN ALTER TABLE b ADD FOREIGN KEY (a_id) REFERENCES a(id); END $$ LANGUAGE plpgsql;',
  }]);
  assert.deepEqual(foreignKeys, []);
  assert.equal(unparsed.length, 1);
  assert.equal(unparsed[0].file, '0001_fn.sql');
  assert.match(unparsed[0].reason, /function body/);
});

test('regression: the real migrations\' DO-block keys are live, and only the EXECUTE-built DDL stays unparsed', () => {
  const apiRoot = fileURLToPath(new URL('../../', import.meta.url));
  const { foreignKeys, unparsed } = liveMigrationForeignKeys(apiRoot);
  const byName = new Map(foreignKeys.map((k) => [`${k.table}.${k.name}`, k]));
  const expected = [
    ['task_file_changes.fk_task_file_changes_execution', 'executions', 'cascade'], // 0441
    ['job_applications.fk_job_applications_posting', 'job_postings', 'set null'], // 0983
    ['brain_chat_messages.brain_chat_messages_author_user_id_fkey', 'users', 'set null'], // 1296
    ['hiring_ref_salts.hiring_ref_salts_tenant_id_fkey', 'tenants', 'cascade'], // 1334: dropped and re-added with CASCADE
    ['tenants.tenants_default_claw_fk', 'agent_hosts', 'set null'], // 0009, moved by 0078's directives
  ];
  for (const [key, refTable, onDelete] of expected) {
    const found = byName.get(key);
    assert.ok(found, `${key} is live`);
    assert.equal(found.refTable, refTable, key);
    assert.equal(found.onDelete, onDelete, key);
  }
  // Both drop every key INTO a table, found at run time from pg_constraint: `EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', …)`.
  assert.deepEqual(unparsed.map((u) => u.file).sort(), [
    'migrations/1085_lane_agents_onto_agent_assignments.sql',
    'migrations/1265_project_agents_into_agent_assignments.sql',
  ]);
  for (const u of unparsed) assert.match(u.reason, /EXECUTE/);
});
