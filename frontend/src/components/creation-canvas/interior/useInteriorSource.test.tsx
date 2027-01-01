import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasGraph } from '@/lib/objectAnatomy';
import { useInteriorSource, type InteriorPlaces } from './useInteriorSource';

const live = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/objectAnatomy', async (original) => ({ ...(await original<typeof import('@/lib/objectAnatomy')>()), loadAnatomyLive: live.load }));

const graph = {
  nodes: [
    { id: 'mail', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'emailCampaign', title: 'Spring mail', subject: 'Hello' } },
    { id: 'memo', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: '', text: 'Buy milk' } },
  ],
  edges: [],
} as unknown as CanvasGraph;
const places: InteriorPlaces = { objectOf: (place) => (place.startsWith('object:') ? place.slice(7) : null), placeOf: (id) => `object:${id}` };

const source = () => renderHook(() => useInteriorSource({ graph, places, projectId: 7 })).result.current;

beforeEach(() => live.load.mockReset());

describe('the board, as the World goes inside it', () => {
  it('regression: every kind of board object has an inside, named as the board names it', () => {
    const inside = source();
    expect(inside.can('object:mail')).toBe(true);
    expect(inside.read('object:mail')).toMatchObject({ name: 'Spring mail' });
    expect(inside.read('object:memo')!.name).toBeTruthy();
    expect(inside.read('object:memo')!.anatomy.parts.length).toBeGreaterThan(0);
    expect(inside.can('canvas:app')).toBe(false);
    expect(inside.read('object:gone')).toBeNull();
    expect(inside.placeOf('gone')).toBeNull();
  });

  it('a word is read from whichever catalog the anatomy names', () => {
    const { translate } = source();
    expect(translate('objectAnatomy.flow.notMeasured')).not.toContain('objectAnatomy');
    expect(translate('creationCanvas.node.socialStatus.pending')).not.toContain('creationCanvas');
    expect(translate('nowhere.at.all')).toBe('nowhere.at.all');
  });

  it('regression: a server half waits for the host\'s account, and is not asked for when nobody is signed in', async () => {
    let ready!: () => void;
    const account = () => new Promise<void>((resolve) => { ready = resolve; });
    const waiting = renderHook(() => useInteriorSource({ graph, places, projectId: 7, account })).result.current.load!('object:mail');
    expect(live.load).not.toHaveBeenCalled();
    live.load.mockResolvedValueOnce(null);
    ready();
    await waiting;
    expect(live.load).toHaveBeenCalledOnce();
    expect(renderHook(() => useInteriorSource({ graph, places, projectId: 7, account: null })).result.current.load!('object:mail')).toBeNull();
  });

  it('regression: only a kind with a server half is loaded, and a failed read stays a failure', async () => {
    const inside = source();
    expect(inside.load!('object:memo')).toBeNull();
    live.load.mockResolvedValueOnce(null);
    await expect(inside.load!('object:mail')).resolves.toBeNull();
    expect(live.load).toHaveBeenCalledWith(graph.nodes[0], { projectId: 7 });
    live.load.mockRejectedValueOnce(new Error('down'));
    await expect(inside.load!('object:mail')).rejects.toThrow('down');
  });
});
