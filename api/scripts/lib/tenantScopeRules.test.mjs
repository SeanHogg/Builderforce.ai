/**
 * The tenant-scope rules: global tables and the `// tenant-scope:` pragma (plain node:test).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GLOBAL_TABLES, tenantOwnedTables, violationsIn } from './tenantScopeRules.mjs';

const TABLES = new Set(['tasks', 'marketplacePersonas', 'deviceAuthorizations']);
const lines = (source) => violationsIn(source, TABLES).map((v) => `${v.line}${v.badPragma ? ':bad' : ''}`);

test('tenantOwnedTables finds tables with a tenantId column', () => {
  const schema = "export const tasks = pgTable('tasks', { id: serial('id'), tenantId: integer('tenant_id') });\n"
    + "export const plain = pgTable('plain', { id: serial('id') });";
  assert.deepEqual([...tenantOwnedTables(schema)], ['tasks']);
});

test('regression: a statement on a GLOBAL_TABLES table is not a violation', () => {
  assert.ok(GLOBAL_TABLES.has('marketplacePersonas'));
  assert.deepEqual(lines('const r = await db.select().from(marketplacePersonas).where(eq(marketplacePersonas.visibility, "public"));'), []);
  assert.deepEqual(lines('const r = await db.select().from(deviceAuthorizations).where(eq(deviceAuthorizations.userCode, c));'), []);
  assert.deepEqual(lines('const r = await db.select().from(tasks).where(eq(tasks.id, 1));'), ['1']);
});

test('regression: GLOBAL_TABLES exempts reads only — an unscoped update/delete of a global table needs a pragma', () => {
  assert.deepEqual(lines('await db.update(marketplacePersonas).set({ installCount: 1 }).where(eq(marketplacePersonas.slug, s));'), ['1']);
  assert.deepEqual(lines('await db.delete(deviceAuthorizations).where(eq(deviceAuthorizations.userCode, c));'), ['1']);
  const pragma = [
    '// tenant-scope: credential-keyed — the device code is the credential',
    'await db.update(deviceAuthorizations).set({ status: "approved" }).where(eq(deviceAuthorizations.userCode, c));',
  ].join('\n');
  assert.deepEqual(lines(pragma), []);
  // regression: a pragma in a CRLF file is recognised (the trailing `\r` used to defeat it).
  assert.deepEqual(lines(pragma.replace(/\n/g, '\r\n')), []);
  assert.deepEqual(lines('await db.update(marketplacePersonas).set({ name: n }).where(and(eq(marketplacePersonas.id, id), eq(marketplacePersonas.tenantId, tenantId)));'), []);
});

test('regression: a pragma with kind and reason on the line above exempts the statement', () => {
  const src = [
    '// tenant-scope: credential-keyed — the token is the credential',
    'const r = await db.select().from(tasks).where(eq(tasks.id, 1));',
  ].join('\n');
  assert.deepEqual(lines(src), []);
});

test('regression: a pragma on a line inside the statement exempts it', () => {
  const src = [
    'const r = await db.select()',
    '  .from(tasks) // tenant-scope: system-sweep — sweeps every tenant',
    '  .where(eq(tasks.id, 1));',
  ].join('\n');
  assert.deepEqual(lines(src), []);
});

test('regression: a pragma without a reason, or with an unknown kind, is itself a violation', () => {
  assert.deepEqual(lines('// tenant-scope: parent-verified\nconst r = await db.select().from(tasks).where(eq(tasks.id, 1));'), ['2:bad']);
  assert.deepEqual(lines('// tenant-scope: parent-verified —   \nconst r = await db.select().from(tasks).where(eq(tasks.id, 1));'), ['2:bad']);
  assert.deepEqual(lines('// tenant-scope: because — a reason\nconst r = await db.select().from(tasks).where(eq(tasks.id, 1));'), ['2:bad']);
});

test('regression: an existing DELIBERATELY UNSCOPED doc comment on the function exempts its statement', () => {
  const src = [
    '/**',
    ' * DELIBERATELY UNSCOPED: the token IS the credential.',
    ' */',
    'export async function find(db, h) {',
    '  return db.select().from(tasks).where(eq(tasks.hash, h));',
    '}',
    '',
    'export async function other(db, h) {',
    '  return db.select().from(tasks).where(eq(tasks.hash, h));',
    '}',
  ].join('\n');
  assert.deepEqual(lines(src), ['9']);
});

test('regression: a trailing comment of the PREVIOUS statement is not a pragma for the next one', () => {
  const src = [
    'const a = 1; // tenant-scope: system-sweep — about the line it trails',
    'const r = await db.select().from(tasks).where(eq(tasks.id, 1));',
  ].join('\n');
  assert.deepEqual(lines(src), ['2']);
  // a comment on a line of its own directly above still counts
  assert.deepEqual(lines(`// tenant-scope: system-sweep — own line\n${src.split('\n')[1]}`), []);
});

test('regression: a pragma or DELIBERATELY UNSCOPED phrase inside a string literal declares nothing', () => {
  const pragmaString = [
    "const note = '// tenant-scope: system-sweep — not a comment';",
    'const r = await db.select()',
    "  .from(tasks).where(eq(tasks.id, '/* tenant-scope: system-sweep — x */'));",
  ].join('\n');
  assert.deepEqual(lines(pragmaString), ['2']);
  const phraseString = [
    "const label = 'DELIBERATELY UNSCOPED';",
    'const r = await db.select().from(tasks).where(eq(tasks.id, 1));',
  ].join('\n');
  assert.deepEqual(lines(phraseString), ['2']);
});

test('regression: a DELIBERATELY UNSCOPED doc comment does not leak past a closing brace, another doc comment or another query', () => {
  const doc = ['/**', ' * DELIBERATELY UNSCOPED: the token IS the credential.', ' */'];
  const indentedNeighbour = [
    ...doc,
    'export class Repo {',
    '  async find(db, h) {',
    '    return db.select().from(tasks).where(eq(tasks.hash, h));',
    '  }',
    '',
    '  async other(db, h) {',
    '    return db.select().from(tasks).where(eq(tasks.hash, h));',
    '  }',
    '}',
  ].join('\n');
  // The comment documents the CLASS here (signature = class header + first method); the second method is past a `}`.
  assert.deepEqual(lines(indentedNeighbour), ['10']);

  const otherDoc = [...doc, '/** An unrelated helper. */', 'export async function other(db, h) {', '  return db.select().from(tasks).where(eq(tasks.hash, h));', '}'].join('\n');
  assert.deepEqual(lines(otherDoc), ['6']);

  const secondQuery = [
    ...doc, 'export async function find(db, h) {',
    '  const a = await db.select().from(tasks).where(eq(tasks.hash, h));',
    '  const b = await db.select().from(tasks).where(eq(tasks.id, 2));',
    '  return [a, b];', '}',
  ].join('\n');
  assert.deepEqual(lines(secondQuery), ['6']);

  const otherStatement = [...doc, 'const unrelated = 1;', 'const r = await db.select().from(tasks).where(eq(tasks.id, 1));'].join('\n');
  assert.deepEqual(lines(otherStatement), ['5']);
});

test('regression: a DELIBERATELY UNSCOPED doc comment still exempts a signature with destructured params and a prelude', () => {
  const src = [
    '/**', ' * DELIBERATELY UNSCOPED: the address is the key.', ' */',
    'export async function findPending({ db, email }: Ctx): Promise<Row[]> {',
    '  const where = and(eq(tasks.email, email), isPending());',
    '  return db.select().from(tasks).where(where);',
    '}',
  ].join('\n');
  assert.deepEqual(lines(src), []);
});

test('regression: a scoped statement is still not a violation and an unscoped one still is', () => {
  assert.deepEqual(lines('await db.select().from(tasks).where(eq(tasks.tenantId, t));'), []);
  assert.deepEqual(lines('await db.select().from(tasks).where(eq(tasks.id, 1));'), ['1']);
});
