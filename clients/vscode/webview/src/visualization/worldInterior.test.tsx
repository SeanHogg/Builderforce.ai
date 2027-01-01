// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InteriorSource } from '@builderforce/knowledge-graph-view';
import type { InitData } from '../bridge/vscodeBridge';
import { act, cleanup, renderHook } from './reactHarness.test-util';
import { useWorldPlaces, type WorldPlacePorts } from './useWorldPlaces';

vi.mock('../bridge/vscodeBridge', () => ({ post: vi.fn(), onIntent: () => () => {} }));
vi.mock('../bridge/bridgeTransport', () => ({ onHostMessage: () => () => {} }));
vi.mock('./ProjectBoardPlace', () => ({ ProjectBoardPlace: () => null }));
vi.mock('../screens/Project360Screen', () => ({ Project360Screen: () => null }));
vi.mock('../screens/ProjectPageScreen', () => ({ ProjectPageScreen: () => null }));

const init = { labels: {}, session: { id: 's1' } } as unknown as InitData;
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const mail = { id: 'canvas:mail', title: 'Spring mail', kind: 'emailCampaign' };

afterEach(cleanup);

describe('going inside an object of the session', () => {
  it('regression: the World is given the board its places were read from', async () => {
    const graph = { nodes: [], edges: [] }, source = { locale: 'en' } as unknown as InteriorSource;
    const useInterior = vi.fn((_graph: unknown, _init: InitData) => source);
    const ports: WorldPlacePorts = { loadObjects: async () => ({ objects: [mail], graph }), useInterior };
    const focus = vi.fn();
    const { result } = renderHook(() => useWorldPlaces(init, focus, ports));
    await settle();
    expect(useInterior).toHaveBeenLastCalledWith(graph, init);
    expect(result.current.interior).toBe(source);
    expect(result.current.places).toContainEqual(expect.objectContaining({ id: 'canvas:mail', title: 'Spring mail' }));
  });

  it('a host that registers no inside keeps objects that only open', async () => {
    const ports: WorldPlacePorts = { loadObjects: async () => ({ objects: [mail] }) };
    const focus = vi.fn();
    const { result } = renderHook(() => useWorldPlaces(init, focus, ports));
    await settle();
    expect(result.current.interior).toBeUndefined();
    act(() => result.current.onPlace('canvas:mail'));
    expect(result.current.objectView?.title).toBe('Spring mail');
  });
});
