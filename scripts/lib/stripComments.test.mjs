/** The shared comment stripper (plain node:test; registered in api/scripts/checks.manifest.mjs). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stripComments } from './stripComments.mjs';

test('blanks a block comment whole, across lines, keeping every newline and offset', () => {
  const source = 'a /* x\ny */ b';
  const out = stripComments(source);
  assert.equal(out.length, source.length);
  assert.equal(out.split('\n').length, 2);
  assert.equal(out.replace(/\s+/g, ''), 'ab');
});

test('blanks a line comment, same width', () => {
  const source = 'const a = 1;\n  // note\nconst b = 2;';
  const out = stripComments(source);
  assert.equal(out.length, source.length);
  assert.equal(out.split('\n')[1].trim(), '');
});

test('a // inside a URL string is left alone', () => {
  assert.equal(stripComments("const u = 'https://example.com';"), "const u = 'https://example.com';");
});

test('regression: doAccept old behaviour - a line-start // comment is blanked and a block comment keeps its lines', () => {
  const source = 'class A {\n  // ws.accept() was here\n  /* ws.accept() */\n  go() {}\n}';
  const out = stripComments(source);
  assert.equal(out.includes('accept'), false);
  assert.equal(out.split('\n').length, source.split('\n').length);
  assert.equal(stripComments('a // x\n/* y\nz */b').split('\n').length, 3);
});

test('regression: tableAdoption old behaviour - a table named only in a comment is gone, one in code is kept', () => {
  const out = stripComments('/* FROM ghost_table */\nconst q = `FROM real_table`; // FROM other_table\n// UPDATE more_table');
  assert.equal(/ghost_table|other_table|more_table/.test(out), false);
  assert.equal(out.includes('FROM real_table'), true);
});

test('regression: contract-mirror old behaviour - a doc-comment rewrite leaves the members identical after whitespace collapse', () => {
  const squash = (text) => stripComments(text).replace(/\s+/g, ' ').trim();
  const before = 'interface A {\n  /** old doc */\n  id: string; // the id\n  n: number;\n}';
  const after = 'interface A {\n  /** a completely different doc\n   * over two lines */\n  id: string; // renamed note\n  n: number;\n}';
  assert.equal(squash(before), squash(after));
  assert.equal(squash("const u = 'http://x.test';"), "const u = 'http://x.test';");
});

test('known limit: a string literal holding " //" is not parsed, so the rest of its line is blanked', () => {
  assert.equal(stripComments("const s = ' // x'; go();").trimEnd(), "const s = '");
});

test('regression: collection-surfaces old behaviour - a trailing // after ; { or } is blanked, code before it kept', () => {
  assert.equal(stripComments('a(); // tail').trimEnd(), 'a();');
  assert.equal(stripComments('if (x) { // tail\n}').split('\n')[0].trimEnd(), 'if (x) {');
  assert.equal(stripComments('{ b }// tail').trimEnd(), '{ b }');
  const jsx = '<A href="http://x.test/y" /> // note';
  assert.equal(stripComments(jsx).trimEnd(), '<A href="http://x.test/y" />');
});
