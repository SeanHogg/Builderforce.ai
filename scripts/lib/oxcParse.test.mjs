/**
 * The oxc parse helper and the ESTree shapes the guard scripts read (plain node:test).
 *
 * The api guards (`check-unvalidated-bodies`, `check-dispatch-budget`, `check-prompt-tool-names`,
 * `check-canvas-tool-contract`) are top-level scripts with no export to call, so the node shapes each one
 * depends on are pinned here against a tiny fixture string instead: if oxc changes a shape, this fails
 * before a guard silently stops seeing its findings.
 */
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseModuleSpecifiers } from './moduleImports.mjs';
import { lineResolver, loadParser, moduleReaches, parseFailure, walk } from './oxcParse.mjs';
import { findSilentCatches } from './silentCatchRules.mjs';

const parse = loadParser(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));

const reaches = (text, file = 'a.ts') => moduleReaches(parse(file, text));
const specifiers = (text, file) => reaches(text, file).map((r) => r.specifier);
const silent = (text, path = 'src/a.ts') => findSilentCatches(parse('a.ts', text), path).map((v) => `${v.rule}:${v.line}`);

test('regression: imports, re-exports, dynamic import and require are all seen', () => {
  const found = reaches([
    "import a, { b as c } from 'static';",
    "export { d } from 'reexport';",
    "export * from 'star';",
    "import e = require('equals');",
    "const f = await import('dynamic');",
    "const g = require('cjs');",
    "type T = import('type-pos').X;",
  ].join('\n'));
  assert.deepEqual(found.map((r) => r.specifier), ['static', 'reexport', 'star', 'equals', 'dynamic', 'cjs', 'type-pos']);
  assert.deepEqual(found.map((r) => r.dynamic), [false, false, false, false, true, true, true]);
});

test('regression: type-only imports and exports are marked typeOnly, value ones are not', () => {
  const found = reaches("import type { A } from 'x';\nimport { B } from 'y';\nexport type { C } from 'z';\nexport { D } from 'w';\n");
  assert.deepEqual(found.map((r) => [r.specifier, r.typeOnly]), [['x', true], ['y', false], ['z', true], ['w', false]]);
});

test('regression: a type-position import("x") is a reach that is dynamic AND typeOnly, so value-edge guards skip it', () => {
  // check-one-execution and importGraph filter on `!typeOnly` (and importGraph on `!dynamic`): the erased type reach must be
  // reported (not silently dropped, which is what a changed oxc node key did) and must carry both flags.
  const [reach] = reaches("type T = import('type-pos').X;\n");
  assert.equal(reach.specifier, 'type-pos');
  assert.equal(reach.dynamic, true);
  assert.equal(reach.typeOnly, true);
  assert.equal(reach.names, null);
});

test('regression: a specifier inside a string or template is not an import', () => {
  assert.deepEqual(specifiers("const s = \"import x from 'nope'\";\nconst t = `import y from 'nope2'`;\n// import z from 'nope3'\n"), []);
});

test('regression: names taken from a module (named, default, namespace, destructured require/import)', () => {
  const [named, ns, destructured, whole, rest] = reaches([
    "import d, { a, b as c } from 'm1';",
    "import * as ns from 'm2';",
    "const { x, y: z } = await import('m3');",
    "const all = require('m4');",
    "const { ...everything } = require('m5');",
  ].join('\n'));
  assert.deepEqual(named.names, ['default', 'a', 'b']);
  assert.equal(ns.names, null);
  assert.deepEqual(destructured.names, ['x', 'y']);
  assert.equal(whole.names, null);
  assert.equal(rest.names, null);
});

test('regression: tsx and jsx files parse with the JSX grammar', () => {
  assert.deepEqual(specifiers("import { A } from 'a';\nexport const x = <A prop=\"1\">{[1].map((n) => <b key={n} />)}</A>;\n", 'a.tsx'), ['a']);
});

test('regression: parseModuleSpecifiers reports a position whose line is the import line', () => {
  const text = "import a from 'one';\n\nimport b from 'two';\n";
  const lineOf = lineResolver(text);
  const [one, two] = parseModuleSpecifiers(parse, 'a.ts', text);
  assert.equal(lineOf(one.pos), 1);
  assert.equal(lineOf(two.pos), 3);
});

test('regression: an unparseable file THROWS, naming the file and the first error, instead of yielding an empty tree', () => {
  // oxc never throws: a fatal error returns an empty program, which every guard would walk and report clean.
  assert.throws(() => parse('styles.ts', '.x { color: red; }\n'), (error) => {
    assert.match(error.message, /oxc could not parse styles\.ts: Unexpected token \(line 1\)/);
    return true;
  });
  // Valid statements before the fatal one are not recovered either: still an empty program, still a throw.
  assert.throws(() => parse('b.ts', 'const a = 1;\nconst = ;\n'), /oxc could not parse b\.ts: .* \(line 2\)/);
  // JSX in a `.ts` file is the classic wrong-grammar case.
  assert.throws(() => parse('c.ts', 'const x = <div/>;\n'), /oxc could not parse c\.ts/);
});

test('regression: a RECOVERED parse returns its tree with the errors listed; a clean or empty file has none', () => {
  const partial = parse('a.ts', 'const a = 1;\nreturn 5;\n');
  assert.equal(partial.program.body.length, 2);
  assert.equal(partial.errors.length, 1);
  assert.equal(partial.errors[0].line, 2);
  assert.match(partial.errors[0].message, /return/);
  assert.deepEqual(parse('a.ts', 'const a = 1;\n').errors, []);
  // Empty and comment-only files have an empty body and NO errors: they parse, they do not throw.
  assert.deepEqual(parse('a.ts', '').errors, []);
  assert.deepEqual(parse('a.ts', '// only a comment\n').errors, []);
});

test('parseFailure is null when the body is non-empty or there are no errors', () => {
  assert.equal(parseFailure('a.ts', { program: { body: [{}] } }, [{ message: 'x', line: 1 }]), null);
  assert.equal(parseFailure('a.ts', { program: { body: [] } }, []), null);
  assert.match(
    parseFailure('a.ts', { program: { body: [] } }, [{ message: 'bad', line: 3 }, { message: 'worse', line: 4 }]).message,
    /^oxc could not parse a\.ts: bad \(line 3\) and 1 more error\(s\)$/,
  );
});

test('regression: lineResolver is 1-indexed and counts every newline, CRLF included', () => {
  const lineOf = lineResolver('a\r\nb\nc');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(lineOf), [1, 1, 1, 2, 2, 3]);
});

test('regression: walk reports each node with its ancestors, root first, and honours false to skip children', () => {
  const parsed = parse('a.ts', 'function f() { try { g(); } catch (e) { h(); } }');
  const seen = [];
  walk(parsed.program, (node, ancestors) => {
    if (node.type === 'CatchClause') seen.push(ancestors.map((a) => a.type));
  });
  assert.deepEqual(seen, [['Program', 'FunctionDeclaration', 'BlockStatement', 'TryStatement']]);
  const skipped = [];
  walk(parsed.program, (node) => {
    skipped.push(node.type);
    return node.type !== 'FunctionDeclaration';
  });
  assert.deepEqual(skipped, ['Program', 'FunctionDeclaration']);
});

test('regression: try/catch is detected, including the empty body and the line of the catch', () => {
  const parsed = parse('a.ts', 'try {\n  a();\n} catch {\n}\ntry { b(); } catch (e) { report(e); }\n');
  const lines = [];
  walk(parsed.program, (node) => {
    if (node.type === 'CatchClause') lines.push([parsed.lineOf(node.start), node.body.body.length]);
  });
  assert.deepEqual(lines, [[3, 0], [5, 1]]);
});

test('regression: silent-catch rules see an empty catch and the promise forms with correct lines', () => {
  assert.deepEqual(silent('try { a(); } catch (e) {}\n'), ['empty-catch:1']);
  assert.deepEqual(silent('x();\nfetch().catch(() => {});\n'), ['empty-promise-catch:2']);
  assert.deepEqual(silent('p.catch(() => null);\np.catch(() => [] as Row[]);\np.catch(() => ({}));\np.catch(() => void 0);\np.catch(() => -1);\n'), [
    'literal-promise-catch:1', 'literal-promise-catch:2', 'literal-promise-catch:3', 'literal-promise-catch:4', 'literal-promise-catch:5',
  ]);
  assert.deepEqual(silent('p.catch((e) => handle(e));\np.catch(() => { log(); });\np.catch(() => value);\n'), []);
});

test('regression: console-only is reported inside a catch clause or a .catch callback, and only there', () => {
  assert.deepEqual(silent("try { a(); } catch (e) {\n  console.error(e);\n}\n"), ['console-only:2']);
  assert.deepEqual(silent("p.catch((e) => {\n  console.warn(e);\n});\n"), ['console-only:2']);
  assert.deepEqual(silent("console.error('not in a catch');\nconst f = () => console.error('nor here');\n"), []);
});

test('regression: durable-object-direct-report is scoped to *DO.ts and exemptions are honoured', () => {
  assert.deepEqual(silent('reportCaughtError(e);\n', 'src/RoomDO.ts'), ['durable-object-direct-report:1']);
  assert.deepEqual(silent('reportCaughtError(e);\n', 'src/room.ts'), []);
  const exempt = findSilentCatches(parse('a.ts', 'try {} catch {}\n'), 'src/a.ts', (rule) => rule === 'empty-catch');
  assert.deepEqual(exempt, []);
});

test('regression: the node shapes the api guards read are the ones oxc produces', () => {
  // check-unvalidated-bodies: `c.req.json()` is a call on a non-computed member of a member, and `parseBody(...)` an identifier call.
  const body = parse('a.ts', 'const a = parseBody(c.req.json(), schema);\nconst b = c.req.json<T>();\n');
  const raw = [];
  walk(body.program, (node, ancestors) => {
    const isJson = node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed
      && node.callee.property.name === 'json' && node.callee.object.property?.name === 'req';
    if (isJson && !ancestors.some((a) => a.type === 'CallExpression' && a.callee.name === 'parseBody')) raw.push(body.lineOf(node.start));
  });
  assert.deepEqual(raw, [2]);

  // check-dispatch-budget: `&&` is a LogicalExpression, `if` has test/consequent/alternate, methods are MethodDefinition / method Property.
  const dispatch = parse('a.ts', 'class K { run() { if (!budget) return; go(); } }\nconst o = { run() {} };\nok && go();\nswitch (x) { case 1: go(); }\n');
  const types = new Set();
  walk(dispatch.program, (node) => {
    types.add(node.type);
    if (node.type === 'MethodDefinition') assert.equal(node.kind, 'method');
    if (node.type === 'Property') assert.equal(node.method, true);
    if (node.type === 'IfStatement') assert.ok(node.test && node.consequent && node.alternate === null);
    if (node.type === 'SwitchCase') assert.ok(Array.isArray(node.consequent));
  });
  for (const type of ['LogicalExpression', 'MethodDefinition', 'IfStatement', 'SwitchCase', 'ReturnStatement']) assert.ok(types.has(type), type);

  // check-prompt-tool-names / check-canvas-tool-contract: strings are Literal, templates carry quasis/expressions, the ternary is
  // test/consequent/alternate, and a string Literal's offsets span its quotes.
  const text = "const a = 'kanban.signoff';\nconst p = `use ${TOOL} now`;\nconst q = persistence === 'server' ? 'canvas_x' : 'y';\n";
  const prompt = parse('a.ts', text);
  const found = [];
  walk(prompt.program, (node) => {
    if (node.type === 'Literal' && typeof node.value === 'string') found.push(text.slice(node.start, node.end));
    if (node.type === 'TemplateLiteral') {
      assert.equal(node.quasis.length, 2);
      assert.equal(node.expressions[0].name, 'TOOL');
      assert.equal(node.quasis[1].value.cooked, ' now');
    }
    if (node.type === 'ConditionalExpression') {
      assert.equal(text.slice(node.test.start, node.test.end), "persistence === 'server'");
      assert.equal(text.slice(node.consequent.start, node.consequent.end), "'canvas_x'");
    }
  });
  assert.deepEqual(found, ["'kanban.signoff'", "'server'", "'canvas_x'", "'y'"]);
});
