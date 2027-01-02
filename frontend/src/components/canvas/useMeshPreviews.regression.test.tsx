/** Which files a 3D view reads for its cards, when each card gets its picture, and what ends when a card or the view has gone. */
import { StrictMode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useMeshPreviews } from './useMeshPreviews';

type Triangles = readonly { file: string }[];
const reads = vi.hoisted(() => [] as { url: string; format: string; signal: AbortSignal; finish: (triangles: Triangles) => void }[]);
vi.mock('@/lib/meshPreviewCache', () => ({
  loadMeshTriangles: (url: string, format: string, signal: AbortSignal) =>
    new Promise<Triangles>((finish) => { reads.push({ url, format, signal, finish }); }),
  meshProjectionUrl: ([first]: Triangles, yaw: number, pitch: number) => `${first!.file}@${yaw}/${pitch}`,
}));

const card = (id: string, url?: string, format?: string) => ({ id, geometry: url ? { url, format } : undefined });
type Cards = ReturnType<typeof card>[];
const FRONT = { yaw: 30, pitch: 20 };
const open = (cards: Cards) => renderHook(({ shown, angle }) => useMeshPreviews(shown, angle), { initialProps: { shown: cards, angle: FRONT } });
/** The file the nth read was for arrives, and is readable. */
const arrive = (n: number) => act(async () => { reads[n]!.finish([{ file: reads[n]!.url }]); });

beforeEach(() => { reads.length = 0; });

it('regression: a card shows its model as soon as its own file is read, whatever the others take', async () => {
  const { result } = open([card('slow', 'a.glb'), card('quick', 'b.glb'), card('plain')]);
  await arrive(1);
  expect(result.current).toEqual({ quick: 'b.glb@30/-20' });
  await arrive(0);
  expect(result.current).toEqual({ slow: 'a.glb@30/-20', quick: 'b.glb@30/-20' });
});

it('regression: closing the view ends what it still reads', () => {
  const { unmount } = open([card('a', 'a.glb')]);
  expect(reads[0]!.signal.aborted).toBe(false);
  unmount();
  expect(reads[0]!.signal.aborted).toBe(true);
});

it('regression: a card that goes ends its own read and no other', async () => {
  const { result, rerender } = open([card('a', 'a.glb'), card('b', 'b.glb')]);
  rerender({ shown: [card('b', 'b.glb')], angle: FRONT });
  expect(reads.map(({ signal }) => signal.aborted)).toEqual([true, false]);
  await arrive(0);
  await arrive(1);
  expect(result.current).toEqual({ b: 'b.glb@30/-20' });
  rerender({ shown: [], angle: FRONT });
  expect(result.current).toEqual({});
});

it('a turned camera draws the same mesh again and reads nothing, and a moved card changes nothing', async () => {
  const { result, rerender } = open([card('a', 'a.glb')]);
  await arrive(0);
  const before = result.current;
  rerender({ shown: [card('a', 'a.glb')], angle: FRONT });
  expect(result.current).toBe(before);
  rerender({ shown: [card('a', 'a.glb')], angle: { yaw: 90, pitch: 0 } });
  expect(result.current.a).toMatch(/^a\.glb@90\//);
  expect(reads).toHaveLength(1);
});

it('regression: the same address in another format is read as another file', () => {
  const { rerender } = open([card('a', 'a', 'obj')]);
  rerender({ shown: [card('a', 'a', 'stl')], angle: FRONT });
  expect(reads.map(({ format }) => format)).toEqual(['obj', 'stl']);
});

it('regression: a file that cannot be read leaves the card its own picture', async () => {
  const { result } = open([card('a', 'a.glb')]);
  await act(async () => { reads[0]!.finish([]); });
  expect(result.current).toEqual({});
});

it('regression: a view that is put up twice, as in development, still reads its files', async () => {
  const { result } = renderHook(() => useMeshPreviews([card('a', 'a.glb')], FRONT), { wrapper: StrictMode });
  const last = reads.length - 1;
  expect(reads[last]!.signal.aborted).toBe(false);
  await arrive(last);
  expect(result.current).toEqual({ a: 'a.glb@30/-20' });
});
