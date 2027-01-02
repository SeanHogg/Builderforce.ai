import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closureRule } from './closureRule.mjs';
import { readModule, serverGraph, wayTo } from './serverGraph.mjs';

const PAGE = 'frontend/src/app/create/page.tsx';
const WORLD = 'frontend/src/World.tsx';
const VIEW = 'packages/view/';
const view = (sideEffects) => [`${VIEW}package.json`, JSON.stringify({ name: '@x/view', exports: { '.': './src/index.ts', './words': './src/words.ts' }, sideEffects })];
const tree = (...files) => new Map([[PAGE, "import { Lazy } from '@/lazy';\nexport default Lazy;"], [WORLD, "import * as THREE from 'three';\nexport const World = THREE;"], ...files]);
const reached = (texts) => [...serverGraph(texts).from.keys()].sort();

test('regression: an import() written inside dynamic with ssr: false is not in the server\'s bundle', () => {
  const texts = tree(['frontend/src/lazy.ts', "import dynamic from 'next/dynamic';\nexport const Lazy = wrap(() => dynamic(\n  () => import('./World').then((m) => m.World),\n  { ssr: false },\n));"]);
  assert.deepEqual(reached(texts), [PAGE, 'frontend/src/lazy.ts']);
});

test('regression: an import() the loader only calls by name is in it, and so is one that renders on the server', () => {
  for (const lazy of [
    "export const load = () => import('./World');\nexport const Lazy = dynamic(() => load().then((m) => m.World), { ssr: false });",
    "export const Lazy = dynamic(() => import('./World').then((m) => m.World));",
    "export const Lazy = () => { void import('./World'); };",
  ]) {
    const { from, external } = serverGraph(tree(['frontend/src/lazy.ts', lazy]));
    assert.deepEqual(wayTo(from, WORLD), [PAGE, 'frontend/src/lazy.ts', WORLD], lazy);
    assert.deepEqual([...external.get('three')], [WORLD]);
  }
});

test('regression: an import() outside dynamic is in it, whatever condition stands before it', () => {
  for (const lazy of [
    "export const Lazy = (): Promise<unknown> => (\n  typeof window === 'undefined' ? Promise.resolve() : import('./World')\n);",
    "export const Lazy = () => { if (typeof window !== 'undefined') void import('./World'); };",
    "export const Lazy = () => typeof window !== 'undefined' && import('./World');",
  ]) assert.ok(reached(tree(['frontend/src/lazy.ts', lazy])).includes(WORLD), lazy);
});

test('regression: a loader kept by name while it is written inside dynamic is not in it', () => {
  const texts = tree(['frontend/src/lazy.ts', "let loader;\nexport const Lazy = dynamic(\n  loader = () => import('./World').then((m) => m.World),\n  { ssr: false },\n);\nexport const early = async () => loader?.();"]);
  assert.deepEqual(reached(texts), [PAGE, 'frontend/src/lazy.ts']);
});

test('types, and an import() in a comment, are not read as modules', () => {
  const { reaches } = readModule("import type { A } from './a';\nimport { type B } from './b';\n// import('./c')\nimport d, { type E, f as g } from './d';\nimport './e';\nexport * from './h';");
  assert.deepEqual(reaches.map(({ specifier, names }) => [specifier, names]), [['./d', [['f', 'g'], ['default', 'd']]], ['./h', null], ['./e', null]]);
});

test('a package free of side effects is followed name by name through its barrels, any other is taken whole', () => {
  const files = [
    ['frontend/src/lazy.ts', "import { words, type Shape } from '@x/view';\nexport const Lazy = words;"],
    [`${VIEW}src/index.ts`, "export * from './words.js';\nexport { World } from './world.js';"],
    [`${VIEW}src/words.ts`, "export const words = 'hello';\nexport interface Shape { a: 1 }"],
    [`${VIEW}src/world.ts`, "import { Canvas } from '@react-three/fiber';\nexport const World = Canvas;"],
  ];
  assert.deepEqual(reached(tree(view(['*.css']), ...files)), [PAGE, 'frontend/src/lazy.ts', `${VIEW}src/words.ts`]);
  assert.ok(serverGraph(tree(view(undefined), ...files)).external.has('@react-three/fiber'));
});

test('regression: a module offers what it lists, its default and the names it unpacks', () => {
  const ownOf = (source) => Object.fromEntries(readModule(source).own);
  assert.deepEqual(ownOf('const a = 1;\nconst b = 2;\nexport { a, b as c };'), { a: true, c: true });
  assert.deepEqual(ownOf('const a = 1;\nexport default a;'), { default: true });
  assert.deepEqual(ownOf('export default function Foo() {}'), { Foo: true, default: true });
  assert.deepEqual(ownOf("export const { a, b: c = { z: 1 }, d: { e }, ...f } = kit(), g = 1;"), { a: true, c: true, e: true, f: true });
  assert.deepEqual(ownOf('export const [a, , [b]] = kit();'), { a: true, b: true });
});

test('a type is known as one, however it is offered, and a name that is a value too is a value', () => {
  const ownOf = (source) => Object.fromEntries(readModule(source).own);
  assert.deepEqual(ownOf("import type { T } from './t';\ninterface A {}\nconst b = 1;\nexport { A, T, b, type C };\nexport type { D };"), { A: false, T: false, b: true, C: false, D: false });
  assert.deepEqual(ownOf("export { type E, f } from './e';\nexport type { G as H } from './g';"), { E: false, H: false });
  assert.deepEqual(ownOf('export const Tone = {};\nexport type Tone = string;'), { Tone: true });
});

/** What the page takes when it imports `name` from a package free of side effects whose `world.ts` is `world`. */
const viaPackage = (name, world, barrel = "export * from './world.js';") => serverGraph(tree(
  view(['*.css']), ['frontend/src/lazy.ts', `import { ${name} } from '@x/view';\nexport const Lazy = ${name};`],
  [`${VIEW}src/index.ts`, barrel], [`${VIEW}src/world.ts`, `import { Canvas } from '@react-three/fiber';\n${world}`],
  [`${VIEW}src/types.ts`, 'export interface Shape { a: 1 }'],
)).external.has('@react-three/fiber');

test('regression: a name listed, unpacked, offered as the default or not made out takes its module along; a type does not', () => {
  assert.ok(viaPackage('World', 'const World = Canvas;\nexport { World };'));
  assert.ok(viaPackage('World', 'const Inner = Canvas;\nexport { Inner as World };'));
  assert.ok(viaPackage('World', 'export const { World } = { World: Canvas };'));
  assert.ok(viaPackage('World', 'const World = Canvas;\nexport default World;', "export { default as World } from './world.js';"));
  assert.ok(viaPackage('World', 'export const one = 1, World = Canvas;'), 'not made out');
  assert.ok(viaPackage('World', '', "export * as World from './world.js';"));
  assert.ok(viaPackage('World', '', "export { Canvas as World } from '@react-three/fiber';"));
  assert.ok(!viaPackage('Shape', 'interface Shape { a: 1 }\nexport { Shape };'));
  assert.ok(!viaPackage('Shape', '', "export type * from './types.js';\nexport * from './world.js';"));
});

const guard = (lazy, ...files) => closureRule.run(new Map([
  ...tree(['frontend/src/lazy.ts', lazy], ...files), ['frontend/src/app/layout.tsx', 'export default null;'],
  ['frontend/scripts/.root-closure-baseline.json', '{"files":["app/layout.tsx"]}'],
]), undefined, new Map());

test('regression: every module that takes the same 3D package is reported, not the first alone', () => {
  const other = 'frontend/src/Other.tsx';
  const findings = guard("export const Lazy = () => [import('./World'), import('./Other')];", [other, "import * as THREE from 'three';\nexport const Other = THREE;"]);
  assert.deepEqual(findings.map(({ file }) => file), [other, WORLD]);
});

test('regression: the guard fails on a 3D module behind a condition', () => {
  const findings = guard("export const Lazy = () => (typeof window === 'undefined' ? null : import('./World'));");
  assert.deepEqual(findings.map(({ file }) => file), [WORLD]);
});

test('regression: the root-closure guard names the way from a server render to a 3D package', () => {
  const check = (lazy) => guard(lazy);
  const [finding, ...more] = check("export const Lazy = () => import('./World');");
  assert.deepEqual([finding.file, more], [WORLD, []]);
  assert.ok(finding.message.includes(`${PAGE} > frontend/src/lazy.ts > ${WORLD}`));
  assert.deepEqual(check("export const Lazy = dynamic(() => import('./World'), { ssr: false });"), []);
});
