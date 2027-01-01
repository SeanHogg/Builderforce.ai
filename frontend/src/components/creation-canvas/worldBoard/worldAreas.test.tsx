// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const navigate = vi.hoisted(() => vi.fn());
const host = vi.hoisted(() => ({ surface: 'web' as 'web' | 'vscode' }));
const visit = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ usePathname: () => '/create/b1', useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: navigate, replace: navigate }) }));
vi.mock('@/lib/canvas/worldTown', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/canvas/worldTown')>()), visitTown: visit }));
vi.mock('@/lib/canvasHost', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/canvasHost')>()), canvasSurface: () => host.surface }));
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { METHOD_STAGES } = await import('@/lib/methodology');
const { NAV_GROUPS } = await import('@/lib/navGroups');
const { railRows, resolvePlaces } = await import('@/lib/navPlaces');
const { useWorldAreas, WorldAreasProvider, worldStages } = await import('./worldAreas');

const readAreas = () => renderHook(useWorldAreas, { wrapper: WorldAreasProvider }).result.current;
afterEach(() => { host.surface = 'web'; navigate.mockClear(); visit.mockClear(); });

describe('the areas in the World\'s header', () => {
  it('are the areas the rail lists, in the method\'s order, with the open one marked', () => {
    const places = resolvePlaces(NAV_GROUPS, true);
    const stages = worldStages(places, 'make', (stage) => stage.toUpperCase());
    expect(stages.map(({ id }) => id)).toEqual(METHOD_STAGES.filter((stage) => railRows(places, stage).length > 0));
    expect(stages.filter(({ current }) => current)).toEqual([{ id: 'make', title: 'MAKE', current: true }]);
    expect(worldStages([], 'make', (stage) => stage)).toEqual([]);
  });

  it('regression: picking one flies to its town, the way the menu does, and opens no page', () => {
    const areas = readAreas();
    expect(areas.stages!.length).toBeGreaterThan(0);
    areas.onStage!(areas.stages![0]!.id);
    expect(visit).toHaveBeenCalledWith(areas.stages![0]!.id, '/create/b1', areas.stages![0]!.id);
    areas.onStage!('nowhere');
    expect(visit).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('are not given in the editor, whose World keeps its own strip', () => {
    host.surface = 'vscode';
    expect(readAreas()).toEqual({});
  });
});
