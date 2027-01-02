// @vitest-environment jsdom
/** regression: the icons of a town's installed apps are one mesh with one texture, however many apps there are. */
import { act, cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { BufferGeometry } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { townRows, type WorldTown } from '../../../viewSpec/worldTowns';

const painted = vi.hoisted(() => ({ sizes: new Set<string>() }));
vi.mock('../board/canvasTexture', () => ({ useCanvasTexture: (w: number, h: number) => { painted.sizes.add(`${w}x${h}`); return {}; } }));

import { AppFaces } from './AppFace';
import { townStands } from './townStands';

const ICONS = ['calendar', 'mail', 'apps', 'person', 'check'] as const;
const appsOf = (count: number) => {
    const places = Array.from({ length: count }, (_, i) => ({ id: `app:${i}`, name: `App ${i}`, icon: ICONS[i % ICONS.length]!, open: vi.fn() }));
    const towns: WorldTown[] = [{ id: 'reach', name: 'Reach', hue: 'areaMake', places }];
    return townStands(townRows(towns))[0]!.buildings;
};
const meshes = () => document.querySelectorAll('mesh').length;
/** Draws them and waits until their pictures are read. */
const show = async (ui: ReactElement) => { let shown!: ReturnType<typeof render>; await act(async () => { shown = render(ui); }); return shown; };

beforeEach(() => {
    painted.sizes.clear();
    // With no WebGL root the three.js elements are unknown tags to React: its warnings are not under test.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('Image', class { onload: (() => void) | null = null; set src(_: string) { queueMicrotask(() => this.onload?.()); } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('regression: the number of meshes and textures does not grow with the number of apps', async () => {
    for (const count of [1, 4, 8]) {
        painted.sizes.clear();
        const apps = appsOf(count);
        expect(apps).toHaveLength(count);
        await show(<AppFaces apps={apps} color="hue" />);
        expect(meshes()).toBe(1);
        expect(painted.sizes.size).toBe(1);
        cleanup();
    }
});

it('regression: the geometry is freed when the apps change and when they are gone, and the others stay drawn meanwhile', async () => {
    const freed = vi.spyOn(BufferGeometry.prototype, 'dispose');
    const { rerender, unmount } = await show(<AppFaces apps={appsOf(2)} color="hue" />);
    expect(freed).not.toHaveBeenCalled();
    rerender(<AppFaces apps={appsOf(3)} color="hue" />);
    expect(meshes()).toBe(1);
    await act(async () => undefined);
    expect(freed).toHaveBeenCalled();
    const before = freed.mock.calls.length;
    unmount();
    expect(freed.mock.calls.length).toBe(before + 1);
});
