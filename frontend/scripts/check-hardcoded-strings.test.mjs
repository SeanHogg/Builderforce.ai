import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findHardcodedStrings, isGuardedPath } from './check-hardcoded-strings.mjs';

const kinds = (src) => findHardcodedStrings(src).map((f) => `${f.kind}:${f.text}`);

test('flags a literal JSX text node', () => {
  assert.deepEqual(kinds('<button>Save changes</button>'), ['jsx-text:Save changes']);
});

test('flags a human-facing attribute literal', () => {
  assert.deepEqual(kinds('<input placeholder="Search projects" />'), ['placeholder:Search projects']);
  assert.deepEqual(kinds('<img alt="Company logo" />'), ['alt:Company logo']);
});

test('regression: a translated node is not flagged', () => {
  assert.deepEqual(kinds('<button>{t("save")}</button>'), []);
  assert.deepEqual(kinds('<input placeholder={t("search")} />'), []);
});

test('regression: the tail of an arrow is not a JSX text node', () => {
  assert.deepEqual(kinds("const x = list.find((s) => s.kind === 'hero')?.cta && <button className=\"a\" />;"), []);
});

test('regression: generic type arguments and type declarations are not JSX', () => {
  assert.deepEqual(kinds('const p: Promise<void> = run();'), []);
  assert.deepEqual(kinds('interface Props {\n  rows: Record<string, Row>;\n}'), []);
});

test('ignores code-like, single-token and comment lines', () => {
  assert.deepEqual(kinds('<div className="flex">flex</div>'), []);
  assert.deepEqual(kinds('// <b>Not shipped</b>'), []);
});

test('guarded paths: UI source only, never i18n, tests or declarations', () => {
  assert.equal(isGuardedPath('frontend/src/components/Foo.tsx'), true);
  assert.equal(isGuardedPath('frontend/src/i18n/Foo.tsx'), false);
  assert.equal(isGuardedPath('frontend/src/components/Foo.test.tsx'), false);
  assert.equal(isGuardedPath('frontend/src/components/foo.ts'), false);
  assert.equal(isGuardedPath('frontend/src/types.d.ts'), false);
});
