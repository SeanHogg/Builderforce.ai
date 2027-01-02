// @vitest-environment jsdom
/** The questions, Colour, Height and the site's guidance belong to the code city: over the towns they are put away, and the Views menu brings the questions out. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { baseDeclarations } from '../testCss';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { AgentWorldSurface } from './AgentWorldSurface';
import type { AgentWorldRow } from './agentWorldTypes';
import { cameraAtCity, useCodeTools } from './useCodeTools';
import type { WorldModeValue } from './worldMode';
import { townRows, type WorldTown } from './worldTowns';

const read = (file: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), file), 'utf8');
const towns: WorldTown[] = [{ id: 'make', name: 'Make', hue: 'areaMake', places: [
    { id: 'city', name: 'City and HQ', icon: 'globe', ground: 'city', open: vi.fn() }, { id: 'apps', name: 'Apps', icon: 'apps', open: vi.fn() },
] }];
const places = townRows(towns);
const LOOK: WorldModeValue = { mode: 'look', setMode: vi.fn() };
const NEAR = { x: 0, z: 0, width: 58 }, WHOLE = { x: 0, z: 0, width: 400 }, AWAY = { x: 90, z: 0, width: 58 };

afterEach(cleanup);

describe('the camera at the city', () => {
    it('is there over its ground, and not over the whole World or another ground', () => {
        expect(cameraAtCity({ places, rest: NEAR })).toBe(true);
        expect(cameraAtCity({ places, rest: WHOLE })).toBe(false);
        expect(cameraAtCity({ places, rest: AWAY })).toBe(false);
    });

    it('is there once flown to, and unknown while on its way anywhere else', () => {
        expect(cameraAtCity({ places, spot: { town: 'city' } })).toBe(true);
        expect(cameraAtCity({ places, spot: { town: 'apps' } })).toBeNull();
    });
});

describe('regression: the city\'s controls', () => {
    const hook = (rows: readonly AgentWorldRow[] = places) => renderHook(
        (camera: { rest?: typeof NEAR; inCode?: boolean }) => useCodeTools(LOOK, { places: rows, sessions: undefined, inCode: false, ...camera }).code!, { initialProps: { rest: WHOLE } as { rest?: typeof NEAR; inCode?: boolean } });

    it('regression: they are put away over the towns, and on show at the city, inside its code and where nothing else stands', () => {
        const view = hook();
        expect(view.result.current).toMatchObject({ shown: false, atCity: false, offered: true });
        view.rerender({ rest: NEAR });
        expect(view.result.current.shown).toBe(true);
        view.rerender({});
        expect(view.result.current.shown, 'on its way').toBe(true);
        view.rerender({ rest: AWAY });
        expect(view.result.current.shown).toBe(false);
        view.rerender({ rest: AWAY, inCode: true });
        expect(view.result.current.shown).toBe(true);
        expect(hook([]).result.current).toMatchObject({ shown: true, atCity: true, offered: false });
    });

    it('regression: asked for, they stay over any ground until the person comes to the city or leaves it', () => {
        const view = hook();
        act(() => view.result.current.show(true));
        expect(view.result.current).toMatchObject({ shown: true, atCity: false });
        view.rerender({ rest: NEAR });
        view.rerender({ rest: NEAR });
        act(() => view.result.current.show(false));
        expect(view.result.current.shown).toBe(false);
    });

    it('regression: what was asked for is forgotten once the person comes to the city or leaves it, and is not back on the return trip', () => {
        const view = hook();
        act(() => view.result.current.show(true));
        view.rerender({ rest: NEAR });
        view.rerender({ rest: AWAY });
        expect(view.result.current, 'away again').toMatchObject({ shown: false, atCity: false });
        view.rerender({ rest: NEAR });
        act(() => view.result.current.show(false));
        expect(view.result.current.shown).toBe(false);
        view.rerender({ rest: AWAY });
        view.rerender({ rest: NEAR });
        expect(view.result.current, 'at the city again').toMatchObject({ shown: true, atCity: true });
    });

    it('regression: the surface marks the row and the guidance as away, and the Views menu has the switch', () => {
        render(<AgentWorldSurface towns={towns} site={{ status: 'idle', guidance: { title: 'Link a project first', body: 'Then review it.' } }} />);
        const bar = screen.getByTestId('agent-world-topbar');
        expect([bar.dataset.code, bar.dataset.city]).toEqual(['away', 'away']);
        const item = screen.getByTestId('agent-world-code-tools');
        expect(item.textContent).toBe(copy.codeTools);
        act(() => item.click());
        expect([bar.dataset.code, bar.dataset.city]).toEqual([undefined, 'away']);
    });

    it('regression: the sheets put away exactly those, and never a site that went wrong', () => {
        expect(baseDeclarations(read('worldHud.css'), '.aw-topbar[data-code=away] > .aw-hud-slot.hud')).toBe('display:none;');
        expect(baseDeclarations(read('siteSign.css'), ".aw-stage:has(> .aw-topbar[data-city='away']) .aw-sign[data-guidance]:not([data-tone='bad'])")).toBe('display:none;');
    });
});
