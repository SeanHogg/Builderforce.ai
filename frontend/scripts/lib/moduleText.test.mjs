/** Each form an import can take in server code, and what the server graph makes of it (plain node:test). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closureRule } from './closureRule.mjs';
import { codeText, FILLED } from './codeText.mjs';
import { readModule, serverGraph } from './serverGraph.mjs';

const PAGE = 'frontend/src/app/page.tsx';
const WORLD = 'frontend/src/app/World.tsx';
const DYNAMIC = "import dynamic from 'next/dynamic';\n";
const reachesOf = (source) => readModule(source).reaches.map(({ specifier }) => specifier).filter((one) => one !== 'next/dynamic');
const graphOf = (page, ...files) => serverGraph(new Map([[PAGE, page], [WORLD, "import * as THREE from 'three';"], ...files]));
const guard = (page, ...files) => closureRule.run(new Map([
  [PAGE, page], [WORLD, "import * as THREE from 'three';"], ...files, ['frontend/src/app/layout.tsx', 'export default null;'],
  ['frontend/scripts/.root-closure-baseline.json', '{"files":["app/layout.tsx"]}'],
]), undefined, new Map());

test('regression: an import() in the options of dynamic is in the server\'s bundle', () => {
  const page = `${DYNAMIC}export default dynamic(() => import('./A'), { ssr: false, loading: () => { import('./World'); return null; } });`;
  assert.deepEqual(reachesOf(page), ['./World']);
});

test('regression: ssr: false counts as an option of dynamic alone, not inside another option', () => {
  assert.deepEqual(reachesOf(`${DYNAMIC}export default dynamic(() => import('./A'), { loading: () => draw({ ssr: false }) });`), ['./A']);
  assert.deepEqual(reachesOf(`${DYNAMIC}export default dynamic(() => import('./A')); const other = { ssr: false };`), ['./A']);
});

test('regression: a bracket in a string, a template or a regular expression closes and opens nothing', () => {
  for (const odd of ["say('(')", 'say(")")', 'say(`(${one(")")}`)', 'say(/[(]\\(/)']) {
    const page = `${DYNAMIC}export const A = dynamic(() => { ${odd}; return import('./A'); }, { ssr: false });\nexport const load = () => import('./World');`;
    assert.deepEqual(reachesOf(page), ['./World'], odd);
  }
});

test('regression: a dynamic() that never closes leaves nothing out', () => {
  assert.deepEqual(reachesOf(`${DYNAMIC}export const A = dynamic(() => import('./A'), { ssr: false }`), ['./A']);
});

test('regression: only the default import of next/dynamic is that dynamic, under whatever name', () => {
  const call = (name) => `export const A = ${name}(() => import('./A'), { ssr: false });`;
  assert.deepEqual(reachesOf(`import { dynamic } from './mine';\n${call('dynamic')}`), ['./mine', './A']);
  assert.deepEqual(reachesOf(`function dynamic(load) { return load; }\n${call('dynamic')}`), ['./A']);
  assert.deepEqual(reachesOf(`const dynamic = (load) => load;\n${call('dynamic')}`), ['./A']);
  assert.deepEqual(reachesOf(`${DYNAMIC}${call('mine.dynamic')}`), ['./A']);
  assert.deepEqual(reachesOf(`import lazy from 'next/dynamic';\n${call('lazy')}`), []);
  assert.deepEqual(reachesOf(`import { default as lazy } from 'next/dynamic';\n${call('lazy')}`), []);
});

test('regression: an import() of a template without a hole is read', () => {
  assert.deepEqual(reachesOf('export const load = () => import(`./World`);'), ['./World']);
});

test('regression: an import() inside the hole of a template is read', () => {
  assert.deepEqual(reachesOf("export const a = `x ${{ b: () => import('./World') }} import('./no')`;"), ['./World']);
});

test('regression: require() is read, and a method of that name is not', () => {
  assert.deepEqual(reachesOf("const World = require('./World');\nhost.require('./no');"), ['./World']);
});

test('regression: an import written without spaces is read', () => {
  assert.deepEqual(reachesOf("import{World}from'./World';\nexport{a}from'./a';\nexport*from'./b';\nimport'./c';"), ['./World', './a', './b', './c']);
});

test('regression: an import after another statement on its line is read', () => {
  assert.deepEqual(reachesOf("'use client';import World from './World';import './a'; export { b } from './b';"), ['./World', './b', './a']);
});

test('regression: what a string, a template or a comment says is no import', () => {
  assert.deepEqual(reachesOf("const kit = `\nimport { a } from './a';\n`;\nconst text = \"import('./b')\"; // import('./c')\n/* import('./d') */"), []);
});

test('regression: an apostrophe or a slash between JSX tags hides nothing after it', () => {
  const page = "export const A = () => <p title='it'>Don't, {n}/{m} or `so</p>;\nexport const load = () => import('./World');";
  assert.deepEqual(reachesOf(page), ['./World']);
});

test('codeText keeps every offset, the code and the quotes, and hides what they hold', () => {
  const source = "a('b', `c${d}e`, /f'/g); // g\nh / i / 'j';";
  const text = codeText(source);
  assert.equal(text, `a('${FILLED}', \`${FILLED}\${d}${FILLED}\`, /${FILLED}${FILLED}/g);     \nh / i / '${FILLED}';`);
  assert.equal(text.length, source.length);
});

const kit = (offered) => ['packages/kit/package.json', JSON.stringify({ name: '@x/kit', exports: offered })];
const drawing = ['packages/kit/src/draw/world.ts', "import 'three';"];

test('regression: a package with a pattern in its exports is read from its source', () => {
  const { from, external } = graphOf("import '@x/kit/draw/world';", kit({ './*': './src/*.ts', './draw/hidden': null }), drawing);
  assert.ok(from.has('packages/kit/src/draw/world.ts'));
  assert.deepEqual([...external.keys()], ['three']);
});

test('the longest pattern of a package\'s exports is the one that holds', () => {
  const { from } = graphOf("import '@x/kit/draw/world';", kit({ './*': './src/other/*.ts', './draw/*': './src/draw/*.ts' }), drawing);
  assert.ok(from.has('packages/kit/src/draw/world.ts'));
});

test('regression: nested conditions of an exports entry are followed', () => {
  for (const offered of [
    { '.': { import: { types: './src/types.d.ts', default: './src/draw/world.ts' } } },
    { '.': { types: './src/types.d.ts', require: './no.cjs', default: { import: './src/draw/world.ts' } } },
    { import: { default: './src/draw/world.ts' } },
  ]) assert.ok(graphOf("import '@x/kit';", kit(offered), drawing).from.has('packages/kit/src/draw/world.ts'), JSON.stringify(offered));
});

test('regression: an import of a module that is not there is reported, one of a style or a guard script is not', () => {
  const findings = guard("import './gone';\nimport '@/lib/lost';\nimport './look.css';\nimport '../../scripts/lib/rule.mjs';\nimport 'react';");
  assert.deepEqual(findings.map(({ file }) => file), [PAGE, PAGE]);
  assert.match(findings[0].message, /'\.\/gone'/);
  assert.match(findings[1].message, /'@\/lib\/lost'/);
});

test('regression: a package built on three.js counts as 3D, one that only starts with the same letters does not', () => {
  const drawn = (specifier) => guard(`import '${specifier}';`).length === 1;
  for (const one of ['three', 'three/addons/x.js', 'three-stdlib', 'three-mesh-bvh/src', '@react-three/drei', 'troika-three-text', 'postprocessing']) assert.ok(drawn(one), one);
  for (const one of ['three-dots', 'threeten', 'threads', '@x/three', 'postprocessing-css']) assert.ok(!drawn(one), one);
});
