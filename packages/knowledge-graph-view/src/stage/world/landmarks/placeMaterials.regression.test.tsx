// @vitest-environment jsdom
/**
 * The World's built places take the mockup's place materials (`--stage-place-*`, the same greys in both themes), read from
 * the design system's `tokens.css` through the ONE token table (`WORLD_TOKENS`), and re-read when the theme flips. Before
 * this, a post, a plinth, a dish and a depot wall were mapped onto the ground / plaza / wall roles, so in the dark theme
 * the whole set sank into the near-black ground (the "World is too dark" report) and in the light theme it turned to paper.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { KG_TOKENS, WORLD_TOKENS, useThemeColors, useWorldColors, type ThemeColors, type WorldColors } from '../../../scene/themeColors';
import { kioskTones, landmarkTones, type LandmarkTones } from './landmarkTones';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOKENS_CSS = readFileSync(path.resolve(HERE, '../../../../../design-system/src/tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function rule(selector: string): Map<string, string> {
    const start = TOKENS_CSS.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`tokens.css has no \`${selector}\` rule`);
    const open = TOKENS_CSS.indexOf('{', start);
    const body = TOKENS_CSS.slice(open + 1, TOKENS_CSS.indexOf('}', open));
    return new Map([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

/** Every `var(--x[, fallback])` in a theme followed to its literal, as the browser's cascade would. */
function resolve(theme: Map<string, string>): Map<string, string> {
    const follow = (value: string, depth = 0): string => {
        const ref = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(value);
        if (!ref || depth > 8) return value;
        const next = theme.get(ref[1]!) ?? ref[2];
        return next === undefined ? value : follow(next.trim(), depth + 1);
    };
    return new Map([...theme].map(([name, value]) => [name, follow(value)]));
}

const DARK = resolve(rule(':root'));
const LIGHT_OWN = rule("html[data-theme='light']");
/** A theme's cascade: the light block over the dark defaults it inherits. */
const LIGHT = resolve(new Map([...rule(':root'), ...LIGHT_OWN]));
const THEMES = { dark: DARK, light: LIGHT } as const;

/** The mockup's place greys (agent-world.src.html: SITE_BUILDERS, buildExtras, the sources mast, the kiosks). */
const MOCKUP = {
    trim: '#59636f', plinth: '#666666', slate: '#3d4654', dark: '#1f2937', cabinet: '#2b3138', body: '#6b7686',
    steel: '#8b95a3', tank: '#7f8fa6', pale: '#cfd8e3', white: '#f2f4f7',
} as const satisfies Partial<Record<keyof LandmarkTones, string>>;

/** The near-black ground roles the places used to borrow, per theme (never a place material). */
const GROUND_ROLES = ['--stage-ground', '--stage-ground-ring', '--stage-plaza', '--stage-district', '--stage-road', '--stage-bg', '--stage-fog'];

/** Puts a theme's literal token values on `el` (jsdom does not cascade a stylesheet's custom properties). */
function paint(el: HTMLElement, theme: Map<string, string>): void {
    for (const [name, value] of theme) if (/^#[0-9a-f]{3,8}$/i.test(value)) el.style.setProperty(name, value);
}

/** One theme's token reading, resolved straight from the parsed `tokens.css` (the stylesheet cascade, without a DOM). */
function reading<T extends Record<string, readonly [string, string]>>(table: T, theme: Map<string, string>): Record<keyof T, string> {
    return Object.fromEntries(Object.entries(table).map(([tone, [own, fallback]]) => [tone, theme.get(own) ?? theme.get(fallback) ?? `unset:${own}`])) as Record<keyof T, string>;
}

afterEach(() => {
    document.documentElement.removeAttribute('data-theme');
    document.body.innerHTML = '';
});

describe('the places\u2019 materials', () => {
    for (const [name, theme] of Object.entries(THEMES)) {
        it(`regression: in the ${name} theme every built place reads the mockup's place greys from --stage-place-*`, () => {
            const tones = landmarkTones(reading(KG_TOKENS, theme) as ThemeColors, reading(WORLD_TOKENS, theme) as WorldColors);
            for (const [tone, hex] of Object.entries(MOCKUP)) expect(tones[tone as keyof LandmarkTones], tone).toBe(hex);
        });

        it(`regression: in the ${name} theme no post, plinth, wall or steel takes a ground role's colour`, () => {
            const tones = landmarkTones(reading(KG_TOKENS, theme) as ThemeColors, reading(WORLD_TOKENS, theme) as WorldColors);
            const ground = new Set(GROUND_ROLES.map((role) => theme.get(role)));
            // `pale` (the tank lid, the mast dish) is excluded: the mockup's #cfd8e3 equals its own light plaza too, and the
            // lid and dish sit raised above the ground, so they never lie on it. It must still never be the ground itself.
            for (const tone of (Object.keys(MOCKUP) as (keyof LandmarkTones)[]).filter((t) => t !== 'pale')) {
                expect(ground.has(tones[tone]), `${tone} = ${tones[tone]}`).toBe(false);
            }
            expect(tones.pale).not.toBe(theme.get('--stage-ground'));
        });
    }

    it('regression: dark walls and posts are no longer the old near-black role values', () => {
        const tones = landmarkTones(reading(KG_TOKENS, DARK) as ThemeColors, reading(WORLD_TOKENS, DARK) as WorldColors);
        // trim was `--stage-wall`, pale was `--stage-plaza`, body was the envelope: all darker than the mockup's greys.
        expect(tones.trim).not.toBe(DARK.get('--stage-wall'));
        expect(tones.pale).not.toBe(DARK.get('--stage-plaza'));
        expect(tones.body).not.toBe(DARK.get('--stage-envelope'));
    });

    it('the place greys are the same in both themes (as the mockup\u2019s are); a pad on the ground follows the plaza', () => {
        const placeTokens = [...DARK.keys()].filter((t) => t.startsWith('--stage-place-'));
        expect(placeTokens.length).toBeGreaterThan(0);
        for (const token of placeTokens) {
            expect(LIGHT_OWN.has(token), `${token} is not redefined in light`).toBe(false);
        }
        const dark = landmarkTones(reading(KG_TOKENS, DARK) as ThemeColors, reading(WORLD_TOKENS, DARK) as WorldColors);
        const light = landmarkTones(reading(KG_TOKENS, LIGHT) as ThemeColors, reading(WORLD_TOKENS, LIGHT) as WorldColors);
        expect(dark.pad).toBe(DARK.get('--stage-plaza'));
        expect(light.pad).toBe(LIGHT.get('--stage-plaza'));
        expect(light.pad).not.toBe(dark.pad);
    });

    it('regression: the data tank\u2019s body is the mockup\u2019s tank steel (#7f8fa6), not the gantry steel', () => {
        const tones = landmarkTones(reading(KG_TOKENS, DARK) as ThemeColors, reading(WORLD_TOKENS, DARK) as WorldColors);
        expect(tones.tank).toBe('#7f8fa6');
        expect(tones.tank).not.toBe(tones.steel);
        const source = readFileSync(path.join(HERE, 'DataTank.tsx'), 'utf8');
        expect(source).toMatch(/\['cyl', 2, 2, 3\.2, 32\]\} color=\{t\.tank\}/);
    });

    it('every world tone a place reads is defined by tokens.css', () => {
        for (const [tone, [own]] of Object.entries(WORLD_TOKENS)) {
            if (tone.startsWith('place') || tone.startsWith('paper')) expect(DARK.has(own), own).toBe(true);
        }
    });
});

describe('the kiosks', () => {
    it('regression: a kiosk body is the envelope (the mockup\u2019s kiosk role) on the grey post, never the wall or a translucent shade', () => {
        const colors = reading(KG_TOKENS, DARK) as ThemeColors;
        const world = reading(WORLD_TOKENS, DARK) as WorldColors;
        expect(kioskTones(colors, world)).toEqual({ body: DARK.get('--stage-world-envelope'), post: '#555555' });
        expect(kioskTones(colors, world).body).not.toBe(DARK.get('--stage-wall'));
    });

    it('takes the body colour for the post until the world tones are read', () => {
        expect(kioskTones({ envelope: 'env' }, null)).toEqual({ body: 'env', post: 'env' });
    });
});

describe('a theme flip re-applies the place colours', () => {
    it('regression: the readings move with the theme and the landmark palette follows them', async () => {
        const el = document.createElement('div');
        document.body.appendChild(el);
        paint(el, DARK);
        const { result } = renderHook(() => {
            const colors = useThemeColors(el);
            const world = useWorldColors(el);
            return colors && world ? landmarkTones(colors, world) : null;
        });
        await waitFor(() => expect(result.current?.pad).toBe(DARK.get('--stage-plaza')));
        expect(result.current?.trim).toBe(MOCKUP.trim);
        // The host flips the theme: the light values land and the attribute change announces them.
        act(() => { paint(el, LIGHT); document.documentElement.setAttribute('data-theme', 'light'); });
        await waitFor(() => expect(result.current?.pad).toBe(LIGHT.get('--stage-plaza')));
        expect(result.current?.trim).toBe(MOCKUP.trim);
        expect(result.current?.white).toBe(MOCKUP.white);
    });
});
