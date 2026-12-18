/**
 * The silent-catch rules: the `error-logging:` justification marker and the checked-response fallbacks (plain node:test).
 */
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadParser } from './oxcParse.mjs';
import { findSilentCatches, hasJustification, MIN_REASON_LENGTH } from './silentCatchRules.mjs';

const parse = loadParser(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));
const rules = (text) => findSilentCatches(parse('a.ts', text), 'src/a.ts').map((v) => v.rule);

test('hasJustification needs the marker and a non-empty reason', () => {
  assert.equal(hasJustification('// error-logging: best effort'), true);
  assert.equal(hasJustification('/* error-logging: best effort */'), true);
  assert.equal(hasJustification('// error-logging:'), false);
  assert.equal(hasJustification('// error-logging:   '), false);
  assert.equal(hasJustification('// ignore'), false);
});

test('regression: the marker needs a REAL reason — at least MIN_REASON_LENGTH characters and not a placeholder', () => {
  assert.equal(MIN_REASON_LENGTH, 10);
  for (const placeholder of ['x', 'todo', 'TBD', 'n/a', '-', '...', 'xxxxxxxxxxxx', '- - - - - - -', 'fixme', 'short']) {
    assert.equal(hasJustification(`// error-logging: ${placeholder}`), false, placeholder);
    assert.equal(hasJustification(`/* error-logging: ${placeholder} */`), false, placeholder);
  }
  // A TODO with text after it is a promise to report, not a reason swallowing is correct.
  assert.equal(hasJustification('// error-logging: TODO report this properly'), false);
  assert.equal(hasJustification('// error-logging: tbd once the sink exists'), false);
  // Ten characters is enough; a block comment's closer and its `*` gutters are not part of the reason.
  assert.equal(hasJustification('// error-logging: 0123456789'), true);
  assert.equal(hasJustification('/* error-logging: 012345678 */'), false);
  assert.equal(hasJustification('/*\n * error-logging: the probe\n * is optional\n */'), true);
  // Real reasons that merely start with x / ignore are reasons.
  assert.equal(hasJustification('// error-logging: x-ray probe is optional'), true);
  assert.equal(hasJustification('// error-logging: ignored, the cache is rebuilt on miss'), true);
});

test('regression: a catch whose marker reason is a placeholder is still a silent catch', () => {
  assert.deepEqual(rules('try { a(); } catch { // error-logging: x\n}'), ['empty-catch']);
  assert.deepEqual(rules('try { a(); } catch { // error-logging: todo\n}'), ['empty-catch']);
  assert.deepEqual(rules('p.catch(() => null /* error-logging: n/a */);'), ['literal-promise-catch']);
  assert.deepEqual(rules('try { a(); } catch (e) { // error-logging: -\n console.error(e); }'), ['console-only']);
});

test('regression: an empty catch with an error-logging: reason is justified', () => {
  assert.deepEqual(rules('try { a(); } catch { // error-logging: the probe is optional\n}'), []);
  assert.deepEqual(rules('try { a(); } catch { /* error-logging: the probe is optional */ }'), []);
});

test('regression: a bare comment or an empty reason is still a silent catch', () => {
  assert.deepEqual(rules('try { a(); } catch { // ignore\n}'), ['empty-catch']);
  assert.deepEqual(rules('try { a(); } catch { // error-logging:\n}'), ['empty-catch']);
});

test('regression: a promise .catch handler with the marker is justified', () => {
  assert.deepEqual(rules('p.catch(() => { /* error-logging: fire and forget */ });'), []);
  assert.deepEqual(rules('p.catch(() => null /* error-logging: absence is the answer */);'), []);
  assert.deepEqual(rules('p.catch(() => {});'), ['empty-promise-catch']);
  assert.deepEqual(rules('p.catch(() => null);'), ['literal-promise-catch']);
});

test('regression: a console-only catch with the marker is justified', () => {
  assert.deepEqual(rules('try { a(); } catch (e) { // error-logging: the console is the sink here\n console.error(e); }'), []);
  assert.deepEqual(rules('try { a(); } catch (e) { console.error(e); }'), ['console-only']);
});

test('regression: res.json().catch(() => ({})) is exempt when the function tests res.ok', () => {
  assert.deepEqual(rules('async function f(res) { if (!res.ok) return; return res.json().catch(() => ({})); }'), []);
  assert.deepEqual(rules('async function f(res) { const b = await res.text().catch(() => \'\'); return res?.ok ? b : null; }'), []);
  assert.deepEqual(rules('async function f(res) { return res.json().catch(() => ({})); }'), ['literal-promise-catch']);
});

test('regression: const res = await fetch().catch(() => null) is exempt when res is tested', () => {
  assert.deepEqual(rules('async function f() { const res = await fetch(u).catch(() => null); if (!res) return 1; return res; }'), []);
  assert.deepEqual(rules('async function f() { const res = await fetch(u).catch(() => null); if (!res.ok) return 1; return res; }'), []);
  assert.deepEqual(rules('async function f() { const res = await fetch(u).catch(() => null); return res; }'), ['literal-promise-catch']);
});

test('regression: a marker inside a NESTED catch does not justify the outer console-only catch', () => {
  assert.deepEqual(
    rules('try { a(); } catch (e) { console.error(e); try { b(); } catch { // error-logging: inner only\n } }'),
    ['console-only'],
  );
  assert.deepEqual(
    rules('try { a(); } catch (e) { console.error(e); b().catch(() => { /* error-logging: inner only */ }); }'),
    ['console-only'],
  );
  assert.deepEqual(
    rules('try { a(); } catch { try { b(); } catch { // error-logging: inner only\n } }'),
    [],
  );
});

test('regression: a nested promise .catch marker does not justify the outer promise catch', () => {
  assert.deepEqual(
    rules('p.catch(() => { q.catch(() => { /* error-logging: inner only */ }); console.error(1); });'),
    ['console-only'],
  );
});

test('regression: an error-logging: marker inside a string literal is not a comment', () => {
  assert.deepEqual(rules('try { a(); } catch { const s = "// error-logging: fake"; }'), []);
  assert.deepEqual(rules('try { a(); } catch (e) { console.error("// error-logging: fake", e); }'), ['console-only']);
  assert.deepEqual(rules('p.catch(() => "// error-logging: fake");'), ['literal-promise-catch']);
  assert.deepEqual(rules('try { a(); } catch { /* "x" */ }'), ['empty-catch']);
});

test('regression: json().catch with only truthiness of the response is not checked', () => {
  assert.deepEqual(rules('async function f(res) { if (!res) return; return res.json().catch(() => ({})); }'), ['literal-promise-catch']);
  assert.deepEqual(rules('async function f(res) { if (res) return res.json().catch(() => ({})); }'), ['literal-promise-catch']);
  assert.deepEqual(rules('async function f(res) { if (!res.ok) return; return res.json().catch(() => ({})); }'), []);
});

test('regression: a test in a NESTED function does not exempt the fallback', () => {
  assert.deepEqual(
    rules('async function f(res) { const h = () => !res.ok; return res.json().catch(() => ({})); }'),
    ['literal-promise-catch'],
  );
  assert.deepEqual(
    rules('async function f() { const res = await fetch(u).catch(() => null); const h = () => !res; return res; }'),
    ['literal-promise-catch'],
  );
});

test('regression: a test inside a block that SHADOWS the variable does not exempt the fallback', () => {
  assert.deepEqual(
    rules('async function f() { const res = await fetch(u).catch(() => null); { const res = 1; if (!res) return 0; } return res; }'),
    ['literal-promise-catch'],
  );
  assert.deepEqual(
    rules('async function f(res) { for (const res of xs) { if (!res.ok) break; } return res.json().catch(() => ({})); }'),
    ['literal-promise-catch'],
  );
});

test('regression: a test BEFORE the declaration does not exempt the fallback', () => {
  assert.deepEqual(
    rules('async function f() { if (!res) return 0; const res = await fetch(u).catch(() => null); return res; }'),
    ['literal-promise-catch'],
  );
  assert.deepEqual(
    rules('async function f() { if (!res.ok) return 0; const res = await fetch(u).catch(() => null); return res; }'),
    ['literal-promise-catch'],
  );
});

test('regression: at top level only statements after the declaration count, and an undeclared name never exempts', () => {
  assert.deepEqual(rules('if (!res) {}\nconst res = await fetch(u).catch(() => null);'), ['literal-promise-catch']);
  assert.deepEqual(rules('const res = await fetch(u).catch(() => null);\nif (!res) {}'), []);
  assert.deepEqual(rules('async function f() { if (!res.ok) return; return res.json().catch(() => ({})); }'), ['literal-promise-catch']);
});

test('regression: a variable tested in ANOTHER function does not exempt the fallback', () => {
  assert.deepEqual(
    rules('async function f() { const res = await fetch(u).catch(() => null); return res; } function g(res) { return !res; }'),
    ['literal-promise-catch'],
  );
});
