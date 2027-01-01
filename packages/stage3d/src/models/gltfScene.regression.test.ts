/** The nodes of a model are built one after another, with turns for the page between them, and no further once that is cancelled. */
import { afterEach, expect, it, vi } from 'vitest';
import { yieldToEventLoop } from '@builderforce/code/schedule';
import { triangleGlb } from './__fixtures__/modelFiles';
import { loadPackedGlb } from './gltfScene';
import type { GltfObject } from './mesh/gltfDocument';

afterEach(() => { vi.restoreAllMocks(); });

/** A clock whose every look finds the slice spent. `looked` hears how often that was. */
function spentClock(looked: (looks: number) => void = () => undefined): void {
  let looks = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => {
    looks += 1;
    looked(looks);
    return looks * 1_000;
  });
}
const flat = (count: number) => triangleGlb({ nodes: Array.from({ length: count }, () => ({ mesh: 0 })), scenes: [{ nodes: Array.from({ length: count }, (_, at) => at) }] });
const tree = (nodes: GltfObject[], roots: number[]) => triangleGlb({ nodes, scenes: [{ nodes: roots }] });

it('regression: the page gets a turn between nodes', async () => {
  let turns = 0;
  let loading = true;
  const page = (async () => {
    while (loading) {
      await yieldToEventLoop();
      turns += 1;
    }
  })();
  spentClock();
  const scene = await loadPackedGlb(flat(100));
  loading = false;
  await page;
  expect(scene.children).toHaveLength(100);
  expect(turns).toBeGreaterThanOrEqual(90);
});

it('regression: a node that waits for its children does not hold them up', async () => {
  spentClock();
  const scene = await loadPackedGlb(tree([{ name: 'Leaf', mesh: 0 }, { name: 'Twig', mesh: 0 }, { name: 'Branch', children: [0, 1] }, { name: 'Root', children: [2] }], [3]));
  const [root] = scene.children;
  expect(root!.name).toBe('Root');
  expect(root!.children.map(({ name }) => name)).toEqual(['Branch']);
  expect(root!.children[0]!.children.map(({ name }) => name)).toEqual(['Leaf', 'Twig']);
});

it('regression: of two nodes with one name the one nearer the root keeps it', async () => {
  const scene = await loadPackedGlb(tree([{ name: 'Frame', children: [2] }, { name: 'Part' }, { name: 'Part' }], [0, 1]));
  expect(scene.children.map(({ name }) => name)).toEqual(['Frame', 'Part']);
  expect(scene.children[0]!.children[0]!.name).toBe('Part_1');
});

it('regression: once it is cancelled no further node is built, and the reason is told', async () => {
  const stopping = new AbortController();
  let seen = 0;
  spentClock((looks) => {
    seen = looks;
    if (looks === 20) stopping.abort();
  });
  await expect(loadPackedGlb(flat(500), stopping.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(seen).toBeLessThan(40);
});

it('regression: once one cannot be built no further node is, and the file is refused', async () => {
  let seen = 0;
  spentClock((looks) => { seen = looks; });
  const broken = triangleGlb({
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }, { primitives: [{ attributes: { POSITION: 9 } }] }],
    nodes: Array.from({ length: 500 }, (_, at) => ({ mesh: at === 5 ? 1 : 0 })), scenes: [{ nodes: Array.from({ length: 500 }, (_, at) => at) }],
  });
  await expect(loadPackedGlb(broken)).rejects.toMatchObject({ code: 'malformed' });
  // The parser ends with the first failure; the line behind it would go on by itself.
  for (let lap = 0; lap < 50; lap += 1) await yieldToEventLoop();
  expect(seen).toBeLessThan(40);
});
