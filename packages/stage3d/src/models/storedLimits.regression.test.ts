/** A limit that came later holds for new uploads only. That a model is stored is the caller's word, never the file's. */
import { describe, expect, it } from 'vitest';
import { openModel } from './__fixtures__/atOnce';
import { limitTo } from './__fixtures__/limitTo.test-util';
import { dataUri, figureGlb, pngBytes, refusalOf, triangleGlb } from './__fixtures__/modelFiles';
import { importModel, readTwinModelInSlices, withinOnePiece } from './importModel';
import { MODEL_LIMITS, type ModelLimits } from './modelLimits';
import { TWIN_EXTRAS, TWIN_FORMAT, TWIN_VERSION } from './twin/twinFile';

const SIDE = 64;
/** Two pictures, and the triangle three nodes down. */
const painted = (scene: object = {}) => triangleGlb({
  images: Array.from({ length: 2 }, () => ({ uri: dataUri(pngBytes(SIDE, SIDE), 'image/png') })),
  nodes: [{ children: [1] }, { children: [2] }, { mesh: 0 }], scenes: [{ nodes: [0], ...scene }],
});
/** The same, saying that it is an office of ours. */
const marked = painted({ extras: { [TWIN_EXTRAS]: { format: TWIN_FORMAT, version: TWIN_VERSION, models: [] } } });

describe('a model stored before a limit came', () => {
  it.each<[string, () => ArrayBuffer, Partial<ModelLimits>, string]>([
    ['the size of its pictures', painted, { pixels: 2 * SIDE * SIDE - 1 }, 'texture-too-large'],
    ['how deep it is', painted, { depth: 2 }, 'too-deep'],
    ['the joints of its skeleton', figureGlb, { joints: 1 }, 'too-many-joints'],
  ])('regression: still opens, for %s; a new one does not', async (_what, make, limits, code) => {
    const data = make();
    limitTo(limits);
    expect(refusalOf(() => openModel({ data })).code).toBe(code);
    expect(openModel({ data }, { stored: true, asPiece: true }).facts.triangles).toBe(1);
    expect((await readTwinModelInSlices({ data }, { id: 'm', name: 'Model' }, { stored: true, asPiece: true })).report.triangles).toBe(1);
  });

  it('regression: a skeleton that is only refused in a new model is drawn as before', async () => {
    const outside = figureGlb({ scenes: [{ nodes: [0, 1] }] });
    expect(refusalOf(() => openModel({ data: outside })).code).toBe('malformed');
    (await importModel({ data: outside }, { stored: true, asPiece: true })).dispose();
  });

  it('is held to what it was accepted under', () => {
    limitTo({ filePixels: 2 * SIDE * SIDE - 1 });
    expect(refusalOf(() => openModel({ data: painted() }, { stored: true })).code).toBe('texture-too-large');
  });

  it('regression: has a higher limit for its joints, and not none', () => {
    const data = figureGlb();
    limitTo({ joints: 1, storedJoints: 2 });
    expect(openModel({ data }, { stored: true, asPiece: true }).facts.triangles).toBe(1);
    limitTo({ storedJoints: 1 });
    expect(refusalOf(() => openModel({ data }, { stored: true, asPiece: true }))).toEqual({ code: 'too-many-joints', detail: { actual: 2, limit: 1 } });
  });

  it('regression: its pictures are held to the limit there was, and a page has room for one such model', () => {
    expect(MODEL_LIMITS.filePixels).toBe(32 * 4_096 * 4_096);
    expect(MODEL_LIMITS.roomPixels).toBeGreaterThanOrEqual(MODEL_LIMITS.filePixels);
  });
});

describe('a file that says it is an office of ours', () => {
  it.each<[string, Partial<ModelLimits>, string]>([
    ['the size of its pictures', { pixels: 2 * SIDE * SIDE - 1 }, 'texture-too-large'],
    ['the number of its pictures', { images: 1 }, 'too-many-pictures'],
  ])('regression: has no higher limit as one piece, for %s', (_what, limits, code) => {
    limitTo(limits);
    const { facts } = openModel({ data: marked });
    expect(refusalOf(() => withinOnePiece(facts)).code).toBe(code);
    expect(refusalOf(() => openModel({ data: marked }, { asPiece: true })).code).toBe(code);
  });

  it('regression: nor for how deep it is, but for the containers an export puts around it', () => {
    const office = (depth: number) => triangleGlb({
      // Each draws something, so none is only a container.
      nodes: Array.from({ length: depth }, (_, at) => (at === depth - 1 ? { mesh: 0 } : { mesh: 0, children: [at + 1] })),
      scenes: [{ nodes: [0], extras: { [TWIN_EXTRAS]: { format: TWIN_FORMAT, version: TWIN_VERSION, models: [] } } }],
    });
    limitTo({ depth: 20 });
    expect(openModel({ data: office(20) }, { asPiece: true }).facts.triangles).toBe(20);
    expect(refusalOf(() => openModel({ data: office(21) }, { asPiece: true })).code).toBe('too-deep');
    expect(openModel({ data: office(21) }).facts.overAsPiece?.code).toBe('too-deep');
  });
});
