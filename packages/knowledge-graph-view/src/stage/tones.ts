/**
 * The tone table the stage paints with: a tone is an INDEX into {@link TONE_ORDER} (the theme's token order), so paint
 * crosses the worker boundary as a `Uint8Array` and a theme flip rewrites one palette uniform, never an attribute.
 * Worker-safe: no DOM, no three.
 */

import { KG_TOKENS, WORLD_TOKENS, type ThemeTone, type WorldTone } from '../scene/themeTokens';

export const TONE_ORDER: readonly ThemeTone[] = Object.keys(KG_TOKENS) as ThemeTone[];

const INDEX = new Map<ThemeTone, number>(TONE_ORDER.map((t, i) => [t, i]));

/** The palette uniform's length: every tone, with room to grow (the shader declares the same size). */
export const PALETTE_SIZE = 96;

if (TONE_ORDER.length > PALETTE_SIZE) throw new Error(`stage: ${TONE_ORDER.length} tones exceed the palette (${PALETTE_SIZE})`);

export function toneIndex(tone: ThemeTone): number {
    return INDEX.get(tone) ?? INDEX.get('edge')!;
}

export const BG_TONE = toneIndex('bg');

/**
 * The World's own tones (`WORLD_TOKENS`: a site's roof, an agent's colour) never spend a mark-palette slot. A layer that
 * draws them (the floor plates, `planes/RoomLayer`) keeps a second, small uniform in this order, and a plane names one
 * as `PALETTE_SIZE + its index` so one `tone` number still crosses the worker boundary.
 */
export const WORLD_TONE_ORDER: readonly WorldTone[] = Object.keys(WORLD_TOKENS) as WorldTone[];

const WORLD_INDEX = new Map<WorldTone, number>(WORLD_TONE_ORDER.map((t, i) => [t, i]));

/** A World tone as a plane tone: past the mark palette. */
export function worldToneIndex(tone: WorldTone): number {
    return PALETTE_SIZE + WORLD_INDEX.get(tone)!;
}
