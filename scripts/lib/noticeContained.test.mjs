/** What the tables say is inside particular packages, as the notices carry it. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACCEPTED, CONTAINED, SUPPLIED, VENDORED } from './noticeChoices.mjs';
import { containedNotices, renderNotices } from './packageNotices.mjs';
import { UNDECIDED, UNMAPPED } from './unmappedPackages.mjs';

/** The notices of what one version carries; every text must be the pinned one. */
function inside(name, version) {
  const { notices, problems } = containedNotices([{ name, version }]);
  assert.deepEqual(problems, []);
  return notices;
}
const names = (notices) => notices.map(({ name }) => name);
const text = (notices) => renderNotices('Intro', notices);

test('regression: no text is linked on a branch, whose file moves', () => {
  const urls = [...SUPPLIED, ...CONTAINED, ...VENDORED].flatMap(({ texts }) => texts.map(({ url }) => url));
  assert.deepEqual(urls.filter((url) => /\/blob\/(main|master)\//.test(url)), []);
});

test('regression: the React code inside KaTeX comes with the whole Apache text', () => {
  for (const version of ['0.18.10', '0.18.11']) {
    const react = inside('katex', version);
    assert.deepEqual(names(react), ['React']);
    assert.match(react[0].texts[0], /APPENDIX: How to apply the Apache License/, version);
  }
});

test('regression: three brings the notices of Geometric Tools, ltc_code, Filament and glTF-Sample-Viewer', () => {
  const notices = inside('three', '0.185.1');
  for (const name of ['Geometric Tools', 'ltc_code', 'Filament', 'glTF-Sample-Viewer']) assert.ok(names(notices).includes(name), name);
  const rendered = text(notices);
  assert.match(rendered, /David Eberly[^\n]*Copyright \(c\) 1998-2018/);
  assert.match(rendered, /Boost Software License - Version 1\.0/);
  assert.match(rendered, /Linearly Transformed Cosines[^\n]*SIGGRAPH 2016/);
});

test('accepting Boost and the LTC licence for three accepts them for no other package', () => {
  assert.deepEqual(ACCEPTED.filter((name) => /BSL|Boost|LTC/i.test(name)), []);
});

test('regression: Ericson stays undecided for both functions of three, and Geometric Tools no longer is', () => {
  const parts = UNDECIDED.filter((entry) => entry.package === 'three 0.185.1').map(({ part }) => part);
  assert.equal(parts.length, 1);
  assert.match(parts[0], /Triangle\.closestPointToPoint and Line3\.distanceSqToLine3/);
  assert.match(parts[0], /OBB\.clampPoint, OBB\.intersectsOBB and OBB\.intersectsPlane in examples\/jsm\/math\/OBB\.js/);
  assert.doesNotMatch(parts[0], /GeometricTools|Geometric Tools/);
});

test('regression: ansi-styles brings the licence of color-convert in both versions', () => {
  for (const version of ['6.2.3', '7.0.0']) assert.match(text(inside('ansi-styles', version)), /Heather Arthur/, version);
});

test('regression: khroma brings the licence of dart-sass', () => {
  assert.match(text(inside('khroma', '2.1.0')), /Copyright \(c\) 2016, Google Inc\./);
});

test('regression: drei brings the licences of the two grids its Grid is based on', () => {
  const rendered = text(inside('@react-three/drei', '10.7.9'));
  assert.match(rendered, /Copyright \(c\) 2019 Fyrestar/);
  assert.match(rendered, /Copyright \(c\) 2022 Grischa Erbe/);
});

test('regression: uuid carries both browser hash notices and the required MD5 attribution', () => {
  const rendered = text(inside('uuid', '11.1.1'));
  assert.match(rendered, /Copyright \(c\) 2014 Chris Veness/);
  assert.match(rendered, /Sebastian Tschan/);
  assert.match(rendered, /Paul Johnston 1999 - 2009\. Other contributors: Greg Holt, Andrew Kepert, Ydnar, Lostinet/);
  assert.match(rendered, /derived from the RSA Data Security, Inc\. MD5 Message-Digest Algorithm, and is based on code by Paul Johnston/);
  assert.match(rendered, /Copyright \(c\) 1998 - 2009, Paul Johnston & Contributors/);
  assert.match(rendered, /License to copy and use this software is granted/);
  assert.equal(UNDECIDED.some((entry) => entry.package === 'uuid 11.1.1'), false);
  assert.deepEqual(ACCEPTED.filter((name) => /RSA/i.test(name)), []);
});

test('regression: esbuild-wasm, unpdf and FormatJS bring the texts of what is built into them', () => {
  assert.match(text(inside('esbuild-wasm', '0.24.2')), /Copyright \(c\) 2009 The Go Authors/);
  const pdf = text(inside('unpdf', '1.9.1'));
  assert.match(pdf, /^pdfjs-dist 6\.4\.299: /m);
  assert.match(pdf, /Apache License/);
  for (const [version, cldr] of [['3.5.16', '48.2.0'], ['3.5.23', '49.0.0']]) {
    const rendered = text(inside('@formatjs/icu-messageformat-parser', version));
    assert.match(rendered, /^@formatjs_generated\/cldr\.core, @formatjs_generated\/unicode$/m, version);
    assert.ok(rendered.includes(`cldr-core ${cldr}, Unicode 17.0.0`), version);
    assert.match(rendered, /UNICODE LICENSE V3/, version);
  }
});

test("regression: mermaid's parser brings both versions of lodash-es, in both of its own", () => {
  for (const version of ['1.2.0', '1.2.1']) {
    const rendered = text(inside('@mermaid-js/parser', version));
    for (const lodash of ['4.17.23', '4.18.1']) assert.ok(rendered.includes(`lodash-es ${lodash}: https://unpkg.com/lodash-es@${lodash}/LICENSE`), `${version} ${lodash}`);
    assert.match(rendered, /Copyright OpenJS Foundation/, version);
  }
});

test('regression: mermaid brings the js-yaml of each version', () => {
  for (const [version, yaml] of [['11.16.1', '4.1.1'], ['11.17.2', '4.3.0']]) {
    const rendered = text(inside('mermaid', version));
    assert.ok(rendered.includes(`js-yaml ${yaml}: `), version);
    assert.match(rendered, /Vitaly Puzrin/, version);
  }
});

test('regression: each package read by hand says what was read, for those versions only', () => {
  const record = (name) => UNMAPPED.find(({ packages }) => packages.includes(name))?.contains ?? '';
  const read = [
    [['esbuild-wasm 0.24.2'], /headers of its browser Go runtime/],
    [['@formatjs/icu-messageformat-parser 3.5.16', '@formatjs/icu-messageformat-parser 3.5.23'], /four source maps of each version/],
    [['@mermaid-js/parser 1.2.0', '@mermaid-js/parser 1.2.1'], /96 source maps.*licence headers/],
    [['mermaid 11.16.1', 'mermaid 11.17.2'], /276 source maps.*credits/],
    [['unpdf 1.9.1'], /pdfjs\.rolldown\.config\.ts/],
  ];
  for (const [packages, evidence] of read) for (const name of packages) assert.match(record(name), evidence, name);
  for (const name of ['esbuild-wasm 0.24.3', 'mermaid 11.17.3', 'unpdf 1.9.2']) assert.equal(record(name), '', name);
});

test('regression: each package with a newly found part keeps its own record of having been read', () => {
  const read = UNMAPPED.flatMap(({ packages }) => packages);
  for (const name of ['ansi-styles 6.2.3', 'ansi-styles 7.0.0', 'khroma 2.1.0', '@react-three/drei 10.7.9', 'uuid 11.1.1', 'three 0.185.1']) assert.ok(read.includes(name), name);
});
