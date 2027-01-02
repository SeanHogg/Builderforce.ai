// @vitest-environment jsdom
/** regression: a kiosk is a finished body with lit edges, round its two live screens, and shines brighter while an agent is there. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KG_TOKENS, WORLD_TOKENS, type ThemeColors, type WorldColors } from '../../../scene/themeColors';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { WorldActivityContext, type WorldActivity } from '../../../viewSpec/worldActivity';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../hq/siteContext';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';

const drawn = vi.hoisted(() => ({ kiosks: [] as { busy: boolean; parts: unknown }[] }));
const PARTS = vi.hoisted(() => ({}));
vi.mock('./Kiosk', () => ({ useKioskParts: () => PARTS, Kiosk: (props: never) => { drawn.kiosks.push(props); return null; } }));

import { KIOSK } from './kioskLayout';
import { KioskLayer } from './KioskLayer';
import { KIOSK_BODY, KIOSK_GLOW, KIOSK_LIGHTS } from './kioskSolids';

const colors = Object.fromEntries(Object.keys(KG_TOKENS).map((tone) => [tone, tone])) as ThemeColors;
const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, tone])) as WorldColors;
const rows: AgentWorldRow[] = [{ id: 'canvas:terminal', title: 'Terminal', landmark: 'terminal' }, { id: 'object:app1', title: 'Phone line', landmark: 'app' }];

beforeEach(() => {
    drawn.kiosks.length = 0;
    // With no WebGL root the three.js elements are unknown tags to React: its warnings are not under test.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('a kiosk', () => {
    it('regression: stands on the ground, no wider than its place, its name clear above it', () => {
        for (const { x, y, w, h, d } of [...KIOSK_BODY, ...KIOSK_LIGHTS]) {
            expect(y).toBeGreaterThanOrEqual(0);
            expect(Math.min(w, h, d)).toBeGreaterThan(0);
            expect(Math.abs(x) + w / 2).toBeLessThanOrEqual(KIOSK.width / 2);
            expect(y + h).toBeLessThan(KIOSK.captionY);
        }
    });

    it('regression: nothing of it lies over its screens', () => {
        const left = KIOSK.screenWidth / 2, low = KIOSK.bodyY - KIOSK.screenHeight / 2, high = KIOSK.bodyY + KIOSK.screenHeight / 2, near = 1e-6;
        for (const { x, y, z, w, h, d } of [...KIOSK_BODY, ...KIOSK_LIGHTS]) {
            if (Math.abs(z) + d / 2 <= KIOSK.depth / 2 + 0.01) continue;
            const over = x - w / 2 < left - near && x + w / 2 > -left + near && y < high - near && y + h > low + near;
            expect(over, `${x} ${y} ${z}`).toBe(false);
        }
    });

    it('regression: shines brighter while an agent is at it, and no other kiosk does; all draw with the same parts', () => {
        expect(KIOSK_GLOW.busy).toBeGreaterThan(KIOSK_GLOW.idle);
        const site = { places: rows, openPlace: vi.fn(), pickPlace: vi.fn() } as unknown as WorkspaceSiteValue;
        const activity = { agents: [{ id: 'b', role: 'Builder', focus: 'canvas:terminal' }], hiddenChats: new Set<string>(), copy: AGENT_WORLD_COPY_EN } as unknown as WorldActivity;
        render(<WorkspaceSiteContext.Provider value={site}><WorldActivityContext.Provider value={activity}>
            <KioskLayer {...{ colors, world, reducedMotion: true } as unknown as Parameters<typeof KioskLayer>[0]} />
        </WorldActivityContext.Provider></WorkspaceSiteContext.Provider>);
        expect(drawn.kiosks.map(({ busy }) => busy)).toEqual([true, false]);
        expect(new Set(drawn.kiosks.map(({ parts }) => parts))).toEqual(new Set([PARTS]));
    });
});
