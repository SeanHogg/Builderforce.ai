/**
 * The board's painted faces (M:1616-1625, M:1700): a card lying flat (a band in its own colour, its title, its lines, a
 * frame), and the HQ table's diorama of the board (one block per card, in each card's colour). Pure painters over a 2D
 * context; the colours are resolved theme tokens the caller passes, never literals.
 */

import { agentColour, type AgentTone, type WorldColors } from '../../../scene/themeTokens';
import type { ThemeColors } from '../../../scene/themeTokens';
import { fitText, type Paint2D } from './canvasTexture';

/** The card texture's size (the design's 512 × 340). */
export const CARD_TEXTURE = { width: 512, height: 340 } as const;
/** The diorama texture's size (the design's 256 × 160). */
export const DIORAMA_TEXTURE = { width: 256, height: 160 } as const;

const FONT = 'system-ui, sans-serif';
const PAD = 20;
const BAND = 56;
const LINE = 34;
const MAX_LINES = 5;

/** The tones a card is painted in: its face, ink, secondary ink, frame, its band and the band's ink. */
export interface CardTones {
    face: string;
    ink: string;
    muted: string;
    frame: string;
    band: string;
    onBand: string;
}

/** A card's band colour: the `index`th of the palette the design gives its kinds (PRD blue, Flow green, Idea amber…). */
export function cardBand(index: number, world: Pick<WorldColors, AgentTone>): string {
    return agentColour(index, world);
}

export function cardTones(colors: Pick<ThemeColors, 'bg' | 'text' | 'muted' | 'border' | 'onAccent'>, band: string): CardTones {
    return { face: colors.bg, ink: colors.text, muted: colors.muted, frame: colors.border, band, onBand: colors.onAccent };
}

export interface CardFace {
    title: string;
    /** The band's word (a kind, a tag). Empty ⇒ a plain band. */
    tag?: string;
    /** Lines under the title; the first `MAX_LINES` show. */
    lines: readonly string[];
}

/** The card's lines: its detail split on line breaks, blanks dropped. */
export function cardLines(detail: string | undefined): string[] {
    return (detail ?? '').split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
}

export function drawCard(ctx: Paint2D, w: number, h: number, card: CardFace, tones: CardTones): void {
    ctx.fillStyle = tones.face;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = tones.band;
    ctx.fillRect(0, 0, w, BAND);
    if (card.tag) {
        ctx.fillStyle = tones.onBand;
        ctx.font = `600 26px ${FONT}`;
        ctx.fillText(fitText(ctx, card.tag.toUpperCase(), w - PAD * 2), PAD, 38);
    }
    ctx.fillStyle = tones.ink;
    ctx.font = `700 36px ${FONT}`;
    ctx.fillText(fitText(ctx, card.title, w - PAD * 2), PAD, 104);
    ctx.fillStyle = tones.muted;
    ctx.font = `26px ${FONT}`;
    card.lines.slice(0, MAX_LINES).forEach((line, i) => ctx.fillText(fitText(ctx, line, w - PAD * 2), PAD, 150 + i * LINE));
    ctx.strokeStyle = tones.frame;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);
}

/** The diorama: three blocks to a row, one per card in its band colour, on the table's face. */
export function drawDiorama(ctx: Paint2D, w: number, h: number, bands: readonly string[], face: string): void {
    ctx.fillStyle = face;
    ctx.fillRect(0, 0, w, h);
    bands.slice(0, 6).forEach((band, i) => {
        ctx.fillStyle = band;
        ctx.fillRect(14 + (i % 3) * 80, 14 + Math.floor(i / 3) * 70, 70, 56);
    });
}
