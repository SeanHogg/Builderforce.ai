// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const navigate = vi.hoisted(() => vi.fn());
const host = vi.hoisted(() => ({ surface: 'web' as 'web' | 'vscode' }));
vi.mock('@/lib/useStageNavigate', () => ({ useStageNavigate: () => navigate }));
vi.mock('@/lib/canvasHost', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/canvasHost')>()), canvasSurface: () => host.surface }));
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const { METHOD_STAGES } = await import('@/lib/methodology');
const { NAV_GROUPS } = await import('@/lib/navGroups');
const { railRows, resolvePlaces } = await import('@/lib/navPlaces');
const { useWorldAreas, WorldAreasProvider, worldStages } = await import('./worldAreas');

let areas: ReturnType<typeof useWorldAreas>;
function Read() { areas = useWorldAreas(); return null; }
afterEach(() => { host.surface = 'web'; navigate.mockClear(); });

describe('the areas in the World\'s header', () => {
  it('are the areas the rail lists, in the method\'s order, with the open one marked', () => {
    const places = resolvePlaces(NAV_GROUPS, true);
    const stages = worldStages(places, 'make', (stage) => stage.toUpperCase());
    expect(stages.map(({ id }) => id)).toEqual(METHOD_STAGES.filter((stage) => railRows(places, stage).length > 0));
    expect(stages.filter(({ current }) => current)).toEqual([{ id: 'make', title: 'MAKE', current: true }]);
    expect(worldStages([], 'make', (stage) => stage)).toEqual([]);
  });

  it('regression: picking one opens the area the way the top bar does', () => {
    render(<WorldAreasProvider><Read /></WorldAreasProvider>);
    expect(areas.stages!.length).toBeGreaterThan(0);
    areas.onStage!(areas.stages![0]!.id);
    expect(navigate).toHaveBeenCalledWith(areas.stages![0]!.id);
    areas.onStage!('nowhere');
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('are not given in the editor, whose World keeps its own strip', () => {
    host.surface = 'vscode';
    render(<WorldAreasProvider><Read /></WorldAreasProvider>);
    expect(areas).toEqual({});
  });
});
