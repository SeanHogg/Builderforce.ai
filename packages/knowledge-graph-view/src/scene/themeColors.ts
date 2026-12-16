/**
 * The view's colours are TOKENS, never literals: `--kg-*`, each falling back to an
 * existing shared token (`--bf-*`, the brain-ui palette every host already defines — the
 * web app, the VS Code webview and Rovr). DOM chrome reads them with `cssVar()` (a
 * `var()` chain the browser resolves); the WebGL scene cannot, so `readThemeColors`
 * resolves each one through `getComputedStyle` to concrete RGB, and `useThemeColors`
 * re-reads them whenever the theme changes (a class/attribute flip on `<html>`/`<body>`
 * or the OS colour scheme). The reader itself is the design system's ONE token reader
 * (`@builderforce/design-system/tokens`); this module only supplies the view's table.
 */

import { readTokenColors, sameTokenColors, tokenVar } from '@builderforce/design-system/tokens';
import { useStageTokens } from '@builderforce/stage3d/stage';
import { KG_TOKENS, WORLD_TOKENS, type ThemeColors, type ThemeTone, type WorldColors, type WorldTone } from './themeTokens';

// The tokens themselves are pure data in `themeTokens.ts` (the worker imports them without React).
export { KG_TOKENS, WORLD_TOKENS, type ThemeColors, type ThemeTone, type WorldColors, type WorldTone };

/** `var(--kg-x, var(--bf-y, currentColor))` — the DOM resolves it, so both themes read. */
export function cssVar(tone: ThemeTone): string {
    return tokenVar(KG_TOKENS[tone]);
}

/** Resolves every tone against `el`'s computed style. Missing tokens fall back to the text colour. */
export function readThemeColors(el: Element): ThemeColors {
    return readTokenColors(el, KG_TOKENS);
}

/** True when every tone resolves to the same colour in both readings. */
export function sameThemeColors(a: ThemeColors | null, b: ThemeColors | null): boolean {
    return sameTokenColors(KG_TOKENS, a, b);
}

/** Theme colours for `el`, re-read when the theme flips. Null until the element mounts. */
export function useThemeColors(el: Element | null): ThemeColors | null {
    return useStageTokens(el, KG_TOKENS);
}

/** `var(--stage-x, var(--bf-y, currentColor))` for a World tone (DOM chrome: a lane, a swatch, a plate border). */
export function worldCssVar(tone: WorldTone): string {
    return tokenVar(WORLD_TOKENS[tone]);
}

/** Resolves every World tone against `el` (its own table: it never spends a mark-palette slot). */
export function readWorldColors(el: Element): WorldColors {
    return readTokenColors(el, WORLD_TOKENS);
}

/** World colours for `el`, re-read when the theme flips. Null until the element mounts. */
export function useWorldColors(el: Element | null): WorldColors | null {
    return useStageTokens(el, WORLD_TOKENS);
}
