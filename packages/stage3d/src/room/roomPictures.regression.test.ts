/** The pictures of all models a page shows are held to one total: one there is no room for is refused, says why, and waits for room. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
// The cache loads the reader on demand; loading it here keeps that first load out of the time each case waits.
import '../models/index';
import type { ImportedModel } from '../models/index';
import { limitTo } from '../models/__fixtures__/limitTo.test-util';
import { dataUri, pngBytes, triangleGlb } from '../models/__fixtures__/modelFiles';
import { holdModel, type ReadModelFile } from './modelCache';

const SIDE = 8;
const PIXELS = SIDE * SIDE;
/** A model with so many pictures, listed in the file and shown by nothing, so no browser is needed to open it. */
const withPictures = (count: number) => triangleGlb({ images: Array.from({ length: count }, (_, at) => ({ uri: dataUri(pngBytes(SIDE, SIDE).fill(at, 24), 'image/png') })) });
const pictured = withPictures(1);
const fileOf = (name: string) => ({ url: `https://files.example/${name}.glb`, format: 'glb' }) as const;
const outcome = (model: Promise<ImportedModel>) => model.then(() => 'model', (error: { code: string }) => error.code);
const REFUSED = 'room-pictures-too-large';

/** Long enough for a model nobody shows to be let go. */
const aWhile = () => vi.advanceTimersByTimeAsync(60_000);
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(async () => {
  await aWhile();
  vi.useRealTimers();
});

it('regression: one too many is refused, and the models nobody shows any more make room first', async () => {
  limitTo({ roomPixels: 2 * PIXELS });
  const readFile = vi.fn(async () => pictured);
  const hold = (name: string) => holdModel(readFile, fileOf(name));
  const [first, second] = [hold('a'), hold('b')];
  const kept = await first.model;
  await second.model;
  const third = hold('c');
  await expect(third.model).rejects.toMatchObject({ code: REFUSED, detail: { actual: 3 * PIXELS, limit: 2 * PIXELS } });
  // The same model on another piece adds nothing.
  const again = hold('a');
  expect(await again.model).toBe(kept);

  first.release();
  again.release();
  third.release();
  const fourth = hold('d');
  await expect(fourth.model).resolves.toBeDefined();
  // The first was let go for it, so it is read anew, and finds no room now.
  const back = hold('a');
  await expect(back.model).rejects.toMatchObject({ code: REFUSED });
  expect(readFile).toHaveBeenCalledTimes(5);
  for (const one of [second, fourth, back]) one.release();
});

it('regression: one that waits is read again once there is room, and everyone who holds it is told', async () => {
  limitTo({ roomPixels: PIXELS });
  const readFile = vi.fn(async () => pictured);
  const shown = holdModel(readFile, fileOf('shown'));
  const retried = [vi.fn(), vi.fn()];
  const waiting = retried.map((hear) => holdModel(readFile, fileOf('waiting'), hear));
  expect(await Promise.all([shown, ...waiting].map(({ model }) => outcome(model)))).toEqual(['model', REFUSED, REFUSED]);

  shown.release();
  await aWhile();
  const [[tried]] = retried[0]!.mock.calls as [[Promise<ImportedModel>]];
  expect(await outcome(tried)).toBe('model');
  expect(retried.map((hear) => hear.mock.calls)).toEqual([[[tried]], [[tried]]]);
  // Another piece that shows it gets the model, not the refusal from before.
  const later = holdModel(readFile, fileOf('waiting'));
  expect(later.model).toBe(tried);
  for (const one of [...waiting, later]) one.release();
});

it.each(['a', 'b', 'c'])('regression: which ones find room is settled by the order of the pieces, also when the file of %s comes last', async (slow) => {
  limitTo({ roomPixels: 2 * PIXELS });
  let arrive = (): void => undefined;
  const late = new Promise<void>((resolve) => { arrive = resolve; });
  const readFile: ReadModelFile = async (url) => {
    if (url === fileOf(slow).url) await late;
    return pictured;
  };
  const held = ['a', 'b', 'c'].map((name) => holdModel(readFile, fileOf(name)));
  const outcomes = Promise.all(held.map(({ model }) => outcome(model)));
  // One without pictures waits for nobody.
  const plain = holdModel(async () => triangleGlb(), fileOf('plain'));
  expect(await outcome(plain.model)).toBe('model');
  arrive();
  expect(await outcomes).toEqual(['model', 'model', REFUSED]);
  for (const one of [...held, plain]) one.release();
});

it('regression: one whose file never came holds no place, and the next ones are let in', async () => {
  limitTo({ roomPixels: PIXELS });
  const lost = holdModel(async () => { throw new Error('HTTP 404'); }, fileOf('lost'));
  const next = holdModel(async () => pictured, fileOf('next'));
  await Promise.all([expect(lost.model).rejects.toThrow('HTTP 404'), expect(next.model).resolves.toBeDefined()]);
  for (const one of [lost, next]) one.release();
});

it('regression: one whose file does not come holds the others up for a while only, and is judged like any other when it does', async () => {
  limitTo({ roomPixels: PIXELS });
  let arrive = (): void => undefined;
  const late = new Promise<ArrayBuffer>((resolve) => { arrive = () => resolve(pictured); });
  const slow = holdModel(() => late, fileOf('slow'));
  const next = holdModel(async () => pictured, fileOf('behind'));
  const settled = vi.fn();
  const following = outcome(next.model).then((found) => { settled(found); return found; });
  await vi.advanceTimersByTimeAsync(9_000);
  expect(settled).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(await following).toBe('model');
  arrive();
  expect(await outcome(slow.model)).toBe(REFUSED);
  for (const one of [slow, next]) one.release();
});

it('regression: a model nobody shows is not let go when that would not make enough room', async () => {
  limitTo({ roomPixels: 3 * PIXELS });
  const readFile = vi.fn<ReadModelFile>(async (url) => (url === fileOf('big').url ? withPictures(3) : pictured));
  const [shown, idle] = [holdModel(readFile, fileOf('shown')), holdModel(readFile, fileOf('idle'))];
  const kept = await idle.model;
  idle.release();
  const big = holdModel(readFile, fileOf('big'));
  expect(await outcome(big.model)).toBe(REFUSED);
  const back = holdModel(readFile, fileOf('idle'));
  expect(await back.model).toBe(kept);
  for (const one of [shown, big, back]) one.release();
});

it('regression: a stored model with more pictures than the room has is shown while no other has any', async () => {
  limitTo({ roomPixels: PIXELS });
  const alone = holdModel(async () => withPictures(2), fileOf('alone'));
  const plain = holdModel(async () => triangleGlb(), fileOf('plain'));
  expect(await Promise.all([outcome(alone.model), outcome(plain.model)])).toEqual(['model', 'model']);
  for (const one of [alone, plain]) one.release();
});
