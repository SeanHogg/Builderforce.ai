// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { StrictMode, type ReactNode } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { InstancedMesh, Mesh, Skeleton } from 'three';
import type { CanvasRoomDesign, RoomFurniture } from '@builderforce/creation-canvas-contract';

// Outside a scene drei's DOM overlay cannot mount: its words are drawn in place.
vi.mock('@react-three/drei', () => ({ Html: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

// The room loads the reader on demand; loading it here keeps that first load out of the time each case waits.
import '../models/index';
import { limitTo } from '../models/__fixtures__/limitTo.test-util';
import { dataUri, figureGlb, pngBytes, triangleGlb } from '../models/__fixtures__/modelFiles';
import { holdModel, type ReadModelFile } from './modelCache';
import { RoomFurnitureLayer } from './RoomFurnitureLayer';
import { ROOM_TOKENS, composeRoomPalette, type RoomColorRole } from './roomSeating';
import { uploadedModelRenderer } from './UploadedModel';

const palette = composeRoomPalette(Object.fromEntries(Object.keys(ROOM_TOKENS).map((role) => [role, '#808080'])) as Record<RoomColorRole, string>, 'dark');
const words = { loading: 'Loading model', failed: 'Model not readable' };
const url = 'https://files.example/tower.glb';
const model = { url, format: 'glb' } as const;
const piece = (id: string, extra: Partial<RoomFurniture> = {}): RoomFurniture => ({ id, kind: 'model', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...extra });
const room = (furniture: RoomFurniture[], extra: Partial<CanvasRoomDesign> = {}): CanvasRoomDesign =>
  ({ schemaVersion: 1, layout: 'custom', floor: { width: 12, depth: 10 }, wall: { height: 3 }, furniture, ...extra });

const draw = (design: CanvasRoomDesign, readFile: ReadModelFile) =>
  render(<RoomFurnitureLayer design={design} palette={palette} renderModel={uploadedModelRenderer(readFile, words)} />);
/** With no WebGL root the three.js elements land in jsdom as plain tags. */
const all = (container: HTMLElement, tag: string, attribute: string) => [...container.querySelectorAll(tag.toLowerCase())].map((element) => element.getAttribute(attribute));

let errors: MockInstance<typeof console.error>;
beforeEach(() => { errors = vi.spyOn(console, 'error').mockImplementation(() => undefined); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('an uploaded model in the room', () => {
  it('regression: is drawn from its own file at its own size, not as a box', async () => {
    const { container } = draw(room([piece('tower', { model })]), async () => triangleGlb());
    expect(screen.getByTestId('uploaded-model-loading').textContent).toBe(words.loading);
    await waitFor(() => expect(container.querySelector('primitive')).not.toBeNull());
    expect(screen.queryByTestId('uploaded-model-loading')).toBeNull();
    // The only box left is the unseen one a pointer hits, as big as the model really is.
    expect(all(container, 'boxGeometry', 'args')).toEqual(['1,2,0.5']);
  });

  it('says that a file cannot be drawn, keeps the box to pick it by, and reports why', async () => {
    const { container } = draw(room([piece('broken', { model: { url: 'https://files.example/broken.glb', format: 'glb' } })]), async () => { throw new Error('HTTP 404'); });
    expect((await screen.findByTestId('uploaded-model-failed')).textContent).toBe(words.failed);
    expect(container.querySelector('primitive')).toBeNull();
    expect(container.querySelectorAll('boxgeometry').length).toBeGreaterThan(0);
    expect(errors.mock.calls.some((call: unknown[]) => call.some((part) => part instanceof Error && part.message === 'HTTP 404'))).toBe(true);
  });

  it('regression: a room saved with a model that is over the limit now still opens: that piece is a box that says so, the rest is drawn', async () => {
    const nodes = Array.from({ length: 5_001 }, () => ({ mesh: 0 }));
    const large = triangleGlb({ nodes, scenes: [{ nodes: nodes.map((_, index) => index) }] });
    const largeUrl = 'https://files.example/large.glb';
    const { container } = draw(
      room([piece('large', { model: { url: largeUrl, format: 'glb' } }), piece('tower', { model, position: [3, 0, 0] })]),
      async (at) => (at === largeUrl ? large : triangleGlb()),
    );
    expect((await screen.findByTestId('uploaded-model-failed')).textContent).toBe(words.failed);
    await waitFor(() => expect(container.querySelectorAll('primitive')).toHaveLength(1));
    // The box that stands in for the one, and the unseen one to pick the other by.
    expect(container.querySelectorAll('boxgeometry').length).toBeGreaterThan(1);
    expect(errors.mock.calls.some((call: unknown[]) => call.some((part) => (part as { code?: string } | null)?.code === 'too-many-nodes'))).toBe(true);
  });

  it('regression: one over a limit that only holds for new uploads is drawn as before', async () => {
    limitTo({ joints: 1 });
    const { container } = draw(room([piece('figure', { model: { url: 'https://files.example/figure.glb', format: 'glb' } })]), async () => figureGlb());
    await waitFor(() => expect(container.querySelector('primitive')).not.toBeNull());
    expect(screen.queryByTestId('uploaded-model-failed')).toBeNull();
  });

  it('regression: one there was no room for turns from a box into the model once there is, also on a second piece', async () => {
    limitTo({ roomPixels: 64 });
    const pictured = triangleGlb({ images: [{ uri: dataUri(pngBytes(8, 8), 'image/png') }] });
    const modelAt = (name: string) => ({ model: { url: `https://files.example/${name}.glb`, format: 'glb' as const } });
    const readFile = async () => pictured;
    const renderModel = uploadedModelRenderer(readFile, words);
    const layer = (...pieces: RoomFurniture[]) => <RoomFurnitureLayer design={room(pieces)} palette={palette} renderModel={renderModel} />;
    const [first, second, third] = [piece('first', modelAt('crane')), piece('second', modelAt('mast')), piece('third', modelAt('mast'))];
    const { container, rerender } = render(layer(first, second));
    expect((await screen.findByTestId('uploaded-model-failed')).textContent).toBe(words.failed);
    await waitFor(() => expect(container.querySelectorAll('primitive')).toHaveLength(1));

    vi.useFakeTimers();
    rerender(layer(second, third));
    await vi.advanceTimersByTimeAsync(60_000);
    vi.useRealTimers();
    await waitFor(() => expect(container.querySelectorAll('primitive')).toHaveLength(2));
    expect(screen.queryByTestId('uploaded-model-failed')).toBeNull();
  });

  it('regression: a piece that is taken down gives back the joints and copies that were its own, and is drawn again in strict mode', async () => {
    const list = { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' };
    const fence = triangleGlb({
      accessors: [list, list], nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 1 } } } }], extensionsUsed: ['EXT_mesh_gpu_instancing'],
    });
    const modelAt = (name: string) => ({ model: { url: `https://files.example/${name}.glb`, format: 'glb' as const } });
    const readFile: ReadModelFile = async (at) => (at.includes('walker') ? figureGlb() : fence);
    const renderModel = uploadedModelRenderer(readFile, words);
    const design = room([piece('walker', modelAt('walker')), piece('fence', modelAt('fence'))]);
    const scene = () => <StrictMode><RoomFurnitureLayer design={design} palette={palette} renderModel={renderModel} /></StrictMode>;
    const { container, rerender, unmount } = render(scene());
    await waitFor(() => expect(container.querySelectorAll('primitive')).toHaveLength(2));
    // Strict mode takes each piece down once as it comes: drawing again waits until that is over.
    rerender(scene());
    const freed = [vi.spyOn(Skeleton.prototype, 'dispose'), vi.spyOn(InstancedMesh.prototype, 'dispose')];
    unmount();
    // The shared model's own are kept a while longer.
    for (const one of freed) expect(one).toHaveBeenCalledTimes(1);
  });

  it('reads a file once for every piece that shows it', async () => {
    const readFile = vi.fn(async () => triangleGlb());
    const { container } = draw(room([piece('a', { model }), piece('b', { model, position: [2, 0, 0] })]), readFile);
    await waitFor(() => expect(container.querySelectorAll('primitive')).toHaveLength(2));
    expect(readFile).toHaveBeenCalledTimes(1);
  });
});

describe('the shared models', () => {
  it('frees the geometry a while after the last piece is gone, and not before', async () => {
    const readFile = vi.fn(async () => triangleGlb());
    const first = holdModel(readFile, model);
    const second = holdModel(readFile, model);
    const loaded = await first.model;
    expect(await second.model).toBe(loaded);
    const freed = vi.fn();
    loaded.object.traverse((object) => { if (object instanceof Mesh) object.geometry.addEventListener('dispose', freed); });

    vi.useFakeTimers();
    first.release();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(freed).not.toHaveBeenCalled();
    second.release();
    await vi.advanceTimersByTimeAsync(1_000);
    // A piece dropped and put back at once keeps the same model.
    const again = holdModel(readFile, model);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(freed).not.toHaveBeenCalled();
    again.release();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(freed).toHaveBeenCalledTimes(1);
    expect(readFile).toHaveBeenCalledTimes(1);
  });

  it('never hands one account\'s model to another account\'s reader', () => {
    const [mine, theirs] = [vi.fn(async () => triangleGlb()), vi.fn(async () => triangleGlb())];
    const held = [holdModel(mine, model), holdModel(theirs, model)];
    expect(held[0]!.model).not.toBe(held[1]!.model);
    held.forEach(({ release }) => release());
  });
});

it('draws a nested piece where it really stands, and nothing of a hidden layer', () => {
  const { container } = draw(room([
    piece('desk', { kind: 'rug', levelId: 'up', position: [1, 0, 1] }),
    piece('lamp', { kind: 'rug', parentId: 'desk', position: [0, 1, 0] }),
    piece('cable', { kind: 'rug', layerId: 'net', position: [3, 0, 3] }),
  ], {
    schemaVersion: 3, levels: [{ id: 'up', name: 'Upstairs', elevation: 4, height: 3 }], layers: [{ id: 'net', name: 'Network', visible: false, locked: false }],
  }), async () => triangleGlb());
  expect(all(container, 'group', 'position')).toEqual(['1,4,1', '1,5,1']);
});
