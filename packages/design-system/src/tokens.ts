/**
 * The colour TOKEN reader — the ONE way any 3D surface turns theme custom properties into colours. A surface
 * declares a table `name → [own token, fallback token]` (the knowledge graph's is `--kg-*` → `--bf-*`; the stage's own,
 * below, is `--stage-*` → `--bf-*`). DOM chrome reads a token with {@link tokenVar} (a `var()` chain the browser
 * resolves); WebGL cannot, so {@link readTokenColors} resolves every entry through `getComputedStyle` to concrete
 * `rgb()`, and `useStageTokens` re-reads them when the theme flips. No literal colour lives in a surface.
 *
 * Framework-free: no React, and no DOM access at module scope.
 */

export type TokenPair = readonly [own: string, fallback: string];
export type TokenTable = Readonly<Record<string, TokenPair>>;
export type TokenColors<T extends TokenTable> = { [K in keyof T]: string };
export type StageColors = Readonly<Record<string, string>>;

/** The stage's own palette: what a surface with no table of its own (a model viewport, a room) paints with. */
export const STAGE_TOKENS = {
    bg: ['--stage-bg', '--bf-surface'],
    accent: ['--stage-accent', '--bf-accent'],
    grid: ['--stage-grid', '--bf-border'],
    gridSection: ['--stage-grid-section', '--bf-border-strong'],
    envelope: ['--stage-envelope', '--bf-text-secondary'],
} as const satisfies TokenTable;

/** `var(--own, var(--fallback, currentColor))` — the DOM resolves it, so both themes read. */
export function tokenVar([own, fallback]: TokenPair): string {
    return `var(${own}, var(${fallback}, currentColor))`;
}

/** Any CSS colour → `rgb(r, g, b)` via a 1×1 canvas, so three.js never sees oklch()/color-mix(). */
function toRgb(color: string, ctx: CanvasRenderingContext2D | null): string {
    // Some hosts/tests hand back a partial 2D context; an incomplete one cannot convert, so pass the colour through.
    if (!ctx || !color || typeof ctx.clearRect !== 'function' || typeof ctx.fillRect !== 'function' || typeof ctx.getImageData !== 'function') return color;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
    return `rgb(${r}, ${g}, ${b})`;
}

/**
 * A colour as this reader returns it (`rgb(r, g, b)`), or a hex one, as the `#rrggbb` an `<input type="color">` takes (it
 * shows black for anything else). An absent or unreadable colour is that input's own default, black.
 */
export function hexColor(color: string | undefined): string {
    const value = color?.trim().toLowerCase() ?? '';
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value)?.[1];
    if (hex) return `#${hex.length === 3 ? hex.replace(/./g, '$&$&') : hex}`;
    const channels = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(value)?.slice(1);
    return channels ? `#${channels.map((c) => Math.min(255, Number(c)).toString(16).padStart(2, '0')).join('')}` : '#000000';
}

/** Resolves every entry of `table` against `el`'s computed style. Missing tokens fall back to the text colour. */
export function readTokenColors<T extends TokenTable>(el: Element, table: T): TokenColors<T> {
    const style = getComputedStyle(el);
    const text = style.color;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        ctx = canvas.getContext('2d', { willReadFrequently: true });
    } catch (error) {
        // A host with no canvas cannot convert: the raw token value is used as is (and the cause stays visible).
        console.warn('Design tokens: no 2D context to normalise colours', error);
        ctx = null;
    }
    const out = {} as TokenColors<T>;
    for (const name of Object.keys(table) as (keyof T & string)[]) {
        const [own, fallback] = table[name]!;
        const raw = style.getPropertyValue(own).trim() || style.getPropertyValue(fallback).trim() || text;
        out[name] = toRgb(raw, ctx);
    }
    return out;
}

/** True when every entry resolves to the same colour in both readings. */
export function sameTokenColors<T extends TokenTable>(table: T, a: TokenColors<T> | null, b: TokenColors<T> | null): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    return (Object.keys(table) as (keyof T & string)[]).every((name) => a[name] === b[name]);
}
