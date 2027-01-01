// @vitest-environment node
// One realm, as in a browser: under jsdom a cloned buffer is of another one than the loader's.
/** A model file is read in a worker, for no longer than any file may take; the page itself never reads it while there is one. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { triangleGlb } from '../__fixtures__/modelFiles';
import { importModel, readTwinModelInSlices } from '../importModel';
import { readMeshPreview, setModelReaderWorker } from '../mesh/index';
import { READ_MS } from './readInWorker';
import { replyTo } from './readerReply';
import { READERS, type ReaderIn, type ReaderOut, type ReaderWorker } from './readerWorkers';

/** A worker in name only. `answers`: how it takes a file; without it, it begins and is never heard of again. */
class FakeWorker implements ReaderWorker {
  onmessage: ((event: { data: ReaderOut }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  terminate = vi.fn();
  constructor(private readonly answers?: (asked: ReaderIn, worker: FakeWorker) => void) {}
  say(data: ReaderOut): void { this.onmessage?.({ data }); }
  postMessage(asked: ReaderIn): void {
    queueMicrotask(() => { if (this.answers) this.answers(asked, this); else this.say({ type: 'started' }); });
  }
}

/** Does the work and sends the answer as a real one does: a copy, without classes. */
const working = (asked: ReaderIn, worker: FakeWorker): void => replyTo(structuredClone(asked), (message) => worker.say(structuredClone(message)));

let made: FakeWorker[] = [];
const hostWith = (answers?: (asked: ReaderIn, worker: FakeWorker) => void): void => setModelReaderWorker(() => {
  const worker = new FakeWorker(answers);
  made.push(worker);
  return worker;
});

beforeEach(() => { made = []; });
afterEach(() => {
  setModelReaderWorker(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const refused = (code: string) => expect.objectContaining({ name: 'ModelRefused', code }) as Error;

describe('a model file in a host with workers', () => {
  it('regression: is not parsed on the page, whatever it is read for', async () => {
    const texts: string[] = [];
    const parse = JSON.parse;
    let inWorker = false;
    vi.spyOn(JSON, 'parse').mockImplementation((text: string) => { if (!inWorker) texts.push(text); return parse(text) as unknown; });
    hostWith((asked, worker) => { inWorker = true; try { working(asked, worker); } finally { inWorker = false; } });
    // Says so in a place nothing reads, so it never gets into what we write ourselves.
    const data = triangleGlb({ asset: { version: '2.0', generator: 'somebody else' } });
    const { object, report } = await importModel({ data });
    expect(object.getObjectByName('Tower')).toBeDefined();
    expect(report).toMatchObject({ triangles: 1, size: [1, 2, 0.5] });
    expect((await readTwinModelInSlices({ data }, { id: 'm', name: 'Tower' })).model.size).toEqual([1, 2, 0.5]);
    expect(await readMeshPreview(data, 'glb')).toMatchObject({ total: 1 });
    expect(texts.filter((text) => text.includes('somebody else'))).toEqual([]);
    // The same worker is used again.
    expect(made).toHaveLength(1);
  });

  it('regression: is refused with its reason, as if it was read here', async () => {
    hostWith(working);
    await expect(importModel({ data: triangleGlb({ nodes: [{ mesh: 0, children: [0] }] }) })).rejects.toEqual(refused('malformed'));
  });

  it('regression: that takes too long is refused, and its worker ended', async () => {
    vi.useFakeTimers();
    hostWith();
    const importing = expect(importModel({ data: triangleGlb() })).rejects.toEqual(refused('too-complex'));
    await vi.advanceTimersByTimeAsync(READ_MS - 1);
    expect(made[0]!.terminate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await importing;
    expect(made[0]!.terminate).toHaveBeenCalledTimes(1);
  });

  it('regression: nobody wants any more ends its worker at once', async () => {
    hostWith();
    const leaving = new AbortController();
    const importing = importModel({ data: triangleGlb() }, { signal: leaving.signal });
    await vi.waitFor(() => expect(made).toHaveLength(1));
    leaving.abort();
    await expect(importing).rejects.toMatchObject({ name: 'AbortError' });
    expect(made[0]!.terminate).toHaveBeenCalledTimes(1);
  });

  it('regression: that is stuck keeps no other waiting, and no more are read at a time than may', async () => {
    const leaving = new AbortController();
    let stuck = READERS - 1;
    hostWith((asked, worker) => { if (stuck > 0) stuck -= 1; else working(asked, worker); });
    const hanging = Array.from({ length: READERS - 1 }, () => importModel({ data: triangleGlb() }, { signal: leaving.signal }).catch((error: Error) => error.name));
    for (const one of await Promise.all(Array.from({ length: 5 }, () => importModel({ data: triangleGlb() })))) expect(one.report.triangles).toBe(1);
    expect(made).toHaveLength(READERS);
    leaving.abort();
    expect(await Promise.all(hanging)).toEqual(Array.from({ length: READERS - 1 }, () => 'AbortError'));
  });

  it('regression: whose worker ends by itself was more than there is memory for', async () => {
    hostWith((_asked, worker) => { worker.say({ type: 'started' }); worker.onerror?.(new Error('gone')); });
    await expect(importModel({ data: triangleGlb() })).rejects.toEqual(refused('out-of-memory'));
  });
});

describe('a host without a worker that runs', () => {
  it.each<[string, () => ReaderWorker | null]>([
    ['cannot start one', () => { throw new Error('not allowed'); }],
    ['starts one that does not run', () => new FakeWorker((_asked, worker) => worker.onerror?.(new Error('blocked')))],
  ])('regression: that %s reads on the page, and says so once', async (_what, spawn) => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    setModelReaderWorker(spawn);
    for (let time = 0; time < 2; time += 1) expect((await importModel({ data: triangleGlb() })).report.triangles).toBe(1);
    expect(warned).toHaveBeenCalledTimes(1);
  });

  it('regression: reads for no longer than a worker would', async () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += READ_MS / 2));
    await expect(importModel({ data: triangleGlb() })).rejects.toEqual(refused('too-complex'));
  });
});

it('regression: a preview of a large mesh shows evenly picked triangles, and says how many there are', async () => {
  const count = 10_000;
  const text = Array.from({ length: count }, (_, at) => `v ${at} 0 0\nv ${at} 1 0\nv ${at} 0 1\nf -3 -2 -1`).join('\n');
  const { triangles, total } = await readMeshPreview(new TextEncoder().encode(text).buffer as ArrayBuffer, 'obj');
  expect([total, triangles.length]).toEqual([count, 4_000]);
  const places = triangles.map(({ vertices }) => vertices[0]![0]);
  expect(places[0]).toBe(0);
  expect(places.at(-1)).toBeGreaterThan(count * 0.99);
  expect(Math.max(...places.slice(1).map((place, at) => place - places[at]!))).toBeLessThanOrEqual(4);
});
