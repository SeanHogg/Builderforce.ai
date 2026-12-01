/**
 * The code pane in the stage host (PRD 43 Part C1): docked on the left of a wide box, a Code | Picture switch of the same
 * location in a narrow one (360 px), and a hide control whose Show tab brings it back.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { LENSES } from '../../lenses';
import { surfaceFixture } from '../../testing';
import { CAMERAS } from '../../surface/cameras';
import type { SceneProps } from '../../surface/registry';
import { useSurface } from '../../surface/useSurface';
import { createNoopStage } from '../renderer';
import { StageFactoryContext } from './StageFactoryContext';
import StageHost, { type StageCodeProps } from './StageHost';

const box = vi.hoisted(() => ({ width: 960 }));
vi.mock('../../environment', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../environment')>();
    return { ...actual, useContainerSize: () => ({ width: box.width, height: 600 }) };
});

const graph = surfaceFixture();
const LIST = CAMERAS.find((c) => c.fallback)!.component!;

function mount(width: number, extra: StageCodeProps = {}) {
    box.width = width;
    function Harness() {
        const surface = useSurface(graph, null);
        const p: SceneProps = {
            mode: 'transit', graph, drawn: { nodes: graph.nodes, edges: graph.edges }, lens: LENSES.structure, labels: L, rootTitle: 'sys', selected: null, focus: [],
            reducedMotion: true, surface, onSelect: vi.fn(), onShow: vi.fn(),
        };
        return <StageHost camera="map" fallback={LIST} {...p} {...extra} />;
    }
    return render(
        <StageFactoryContext.Provider value={() => createNoopStage()}>
            <Harness />
        </StageFactoryContext.Provider>,
    );
}
const sc = L.surface.code;

describe('the code pane in the host', () => {
    it('is docked on the left of a wide box with the outline of the level, and no switch', async () => {
        const { container } = mount(1000);
        expect(await screen.findByRole('complementary', { name: sc.dockAria })).toBeTruthy();
        expect(container.querySelector('[data-code-split] [data-level-outline]')).not.toBeNull();
        expect(container.querySelector('[data-pane-switch]')).toBeNull();
    });

    it('resizes the code pane and the map together from the keyboard', async () => {
        const { container } = mount(1000);
        const divider = await screen.findByRole('separator', { name: sc.dockAria });
        const picture = container.querySelector<HTMLElement>('[data-map-pane]')!;
        // 4c46f86b6 (2026-11-28, 'Code'): the pane is the design's `minmax(280px, min(28%, 440px))`: 28% of 1000 = 280 (was 36%).
        expect(divider.getAttribute('aria-valuenow')).toBe('280');
        fireEvent.keyDown(divider, { key: 'ArrowRight' });
        expect(divider.getAttribute('aria-valuenow')).toBe('304');
        expect(picture.style.width).toBe('696px');
        fireEvent.keyDown(divider, { key: 'End' });
        expect(picture.style.width).toBe('360px');
        fireEvent.keyDown(divider, { key: 'Home' });
        expect(divider.getAttribute('aria-valuenow')).toBe('280'); // MIN_CODE_PANE_WIDTH (was 240)
        expect(picture.style.width).toBe('720px');
    });

    it('uses the same dock for routes and code and restores the outline from the Code tab', async () => {
        const { container } = mount(1000, { lines: <div data-testid="routes" /> });
        const dock = await screen.findByRole('complementary', { name: sc.dockAria });
        fireEvent.click(screen.getByRole('button', { name: L.surface.linesButton }));
        expect(dock.contains(screen.getByTestId('routes'))).toBe(true);
        expect(container.querySelector('[data-code-tree]')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: sc.paneCode }));
        expect(dock.querySelector('[data-code-tree]')).not.toBeNull();
    });

    it('in a 360 px box shows ONE of the two, chosen by the viewer\'s code slot (the header\'s Code | Picture switch)', async () => {
        const code = mount(360);
        expect(await screen.findByRole('complementary', { name: sc.dockAria })).toBeTruthy();
        expect(code.container.querySelector('[data-code-split]')).toBeNull();
        expect(screen.queryByRole('separator', { name: sc.dockAria })).toBeNull();
        expect(code.container.querySelector('[data-code-narrow] [data-level-outline]')).not.toBeNull();
        expect((code.container.querySelector('[data-map-pane]') as HTMLElement).style.visibility).toBe('hidden');
        code.unmount();
        const picture = mount(360, { codeShown: false });
        expect(picture.container.querySelector('[data-code-narrow]')).toBeNull();
        expect((picture.container.querySelector('[data-map-pane]') as HTMLElement).style.visibility).toBe('');
    });

    it('hidden, it leaves a Show tab and no pane or switch; the tab and the pane\'s own Hide both go through onToggleCode', async () => {
        const onToggleCode = vi.fn();
        const hidden = mount(1000, { codeShown: false, onToggleCode });
        expect(hidden.container.querySelector('[data-code-split]')).toBeNull();
        fireEvent.click(await screen.findByRole('button', { name: sc.dockShow }));
        expect(onToggleCode).toHaveBeenCalledTimes(1);
        hidden.unmount();

        const shown = mount(1000, { onToggleCode });
        fireEvent.click(await screen.findByRole('button', { name: sc.dockHide }));
        expect(onToggleCode).toHaveBeenCalledTimes(2);
        shown.unmount();
    });
});
