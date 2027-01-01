/** How a glTF document is built is checked once, before anything reads it: its lists have a length, and what is read is what it should be. */
import { describe, expect, it, vi } from 'vitest';
import { openModel } from '../__fixtures__/atOnce';
import { limitTo } from '../__fixtures__/limitTo.test-util';
import { refusalOf, triangleDocument, triangleGlb } from '../__fixtures__/modelFiles';
import { MODEL_LIMITS } from '../modelLimits';
import type { GltfObject } from './gltfDocument';
import { gltfJsonSteps } from './gltfStructure';
import { parseGlb } from './index';
import { STEP_ITEMS } from './steps';

const triangle = { attributes: { POSITION: 0 } };
const many = <T>(count: number, make: (index: number) => T): T[] => Array.from({ length: count }, (_, index) => make(index));
const STORED = { stored: true, asPiece: true };

describe('what a document holds', () => {
  /** More than the document of one triangle has different names. */
  const MOST = 60;

  it.each<[string, (count: number) => GltfObject]>([
    ['nodes that nothing shows', (count) => ({ nodes: many(count, () => ({ mesh: 0 })) })],
    ['the shapes of all its meshes together', (count) => ({ meshes: [{ primitives: many(count - 1, () => triangle) }, { primitives: [triangle] }] })],
    ['the lists of one shape', (count) => ({ meshes: [{ primitives: [{ attributes: { POSITION: 0, ...Object.fromEntries(many(count - 1, (at) => [`_${at}`, 0])) } }] }] })],
    ['the morph targets of one shape', (count) => ({ meshes: [{ primitives: [{ ...triangle, targets: many(count, () => ({})) }] }] })],
    ['the children of one node', (count) => ({ nodes: [{ mesh: 0, children: many(count, () => 0) }] })],
    ['the joints of a skeleton nothing hangs on', (count) => ({ skins: [{ joints: many(count, () => 0) }] })],
    ['materials', (count) => ({ materials: many(count, () => ({})) })],
    ['samplers', (count) => ({ samplers: many(count, () => ({})) })],
    ['animations', (count) => ({ animations: many(count, () => ({})) })],
  ])('regression: has a limit for %s, also in a stored model', (_what, holding) => {
    limitTo({ listed: MOST });
    const data = triangleGlb(holding(MOST + 1));
    for (const as of [{}, STORED]) expect(refusalOf(() => openModel({ data }, as))).toMatchObject({ code: 'too-many-entries', detail: { limit: MOST } });
    expect(() => parseGlb(data)).not.toThrow();
  });

  it('opens when it has as many as it may', () => {
    limitTo({ listed: MOST });
    expect(openModel({ data: triangleGlb({ materials: many(MOST, () => ({})), samplers: many(MOST, () => ({})) }) }).facts.triangles).toBe(1);
  });

  it('regression: is counted before it is parsed, as parsing goes in one go', () => {
    const noted = (extras: unknown) => triangleGlb({ extras });
    limitTo({ values: 200, nesting: 20 });
    const [long, deep] = [noted(many(300, () => 0)), noted(JSON.parse(`${'['.repeat(20)}${']'.repeat(20)}`) as unknown)];
    const parse = vi.spyOn(JSON, 'parse');
    expect(refusalOf(() => openModel({ data: long }))).toMatchObject({ code: 'too-many-entries', detail: { limit: 200 } });
    expect(refusalOf(() => openModel({ data: deep })).code).toBe('malformed');
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
    // What is written in a text is not counted.
    expect(openModel({ data: noted({ text: `\\"${'[,{:'.repeat(300)}"` }) }).facts.triangles).toBe(1);
  });

  it('regression: a long one is looked through in parts', () => {
    const steps = gltfJsonSteps(JSON.stringify(triangleDocument({ accessors: many(4 * STEP_ITEMS, () => ({ count: 0 })) })));
    let stops = 0;
    while (!steps.next().done) stops += 1;
    expect(stops).toBeGreaterThan(4);
  });

  it('may be as much as the largest file written here', () => {
    // Five lists for each mesh, and a part of the file for each of them and for each picture.
    expect(MODEL_LIMITS.listed).toBeGreaterThanOrEqual(5 * MODEL_LIMITS.fileNodes + MODEL_LIMITS.fileImages);
  });
});

describe('what is read from a document', () => {
  it.each<[string, GltfObject]>([
    ['a list where a child belongs', { nodes: [{ mesh: 0, children: [[0]] }] }],
    ['a list where a mesh belongs', { nodes: [{ mesh: [0] }] }],
    ['a list where a shape belongs', { meshes: [{ primitives: [[triangle]] }] }],
    ['a list where a position belongs', { meshes: [{ primitives: [{ attributes: { POSITION: [0] } }] }] }],
    ['a number where shapes belong', { meshes: [{ primitives: 1 }] }],
    ['a text where a joint belongs', { skins: [{ joints: ['0'] }] }],
    ['a list where a texture belongs', { materials: [{ normalTexture: { index: [0] } }] }],
    ['nothing where a node belongs', { nodes: [{ mesh: 0 }, null] }],
    ['a block where a list belongs', { nodes: { 0: { mesh: 0 } } }],
  ])('regression: is refused for %s, also in a stored model', (_what, extra) => {
    for (const as of [{}, STORED]) expect(refusalOf(() => openModel({ data: triangleGlb(extra) }, as)).code).toBe('malformed');
  });

  it("is not asked of an author's own notes", () => {
    const note = [[{ children: [['any']] }]];
    expect(openModel({ data: triangleGlb({ extras: { nodes: note }, nodes: [{ mesh: 0, extras: note }] }) }).facts.triangles).toBe(1);
  });
});
