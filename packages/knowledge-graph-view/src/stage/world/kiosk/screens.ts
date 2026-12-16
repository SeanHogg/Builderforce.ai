/**
 * The kiosks' live screens (M:1626-1654), painted on a 640 × 440 canvas: the App (its page in a device frame, veiled while
 * it is stopped or starting), Insights (a bar per agent's changes, the last one in the accent), the Terminal (the running
 * agents' commands, a blinking cursor while one runs) and a plain door sign for any other place. Pure painters over a 2D
 * context, with their inputs derived by the pure helpers below; colours are resolved theme tokens, never literals.
 */

import type { LayerAgent } from '@builderforce/agent-world/stage';
import type { ThemeColors } from '../../../scene/themeTokens';
import { fitText, type Paint2D } from '../board/canvasTexture';
import type { PlaceRun } from '../hq/siteContext';

export const SCREEN_TEXTURE = { width: 640, height: 440 } as const;

const FONT = 'system-ui, sans-serif';
const MONO = 'ui-monospace, monospace';
const PAD = 24;
const TERMINAL_ROWS = 9;
const BARS = 7;

/** The tones every screen paints in. */
export interface ScreenTones {
    face: string;
    bar: string;
    ink: string;
    muted: string;
    rule: string;
    accent: string;
    accentSoft: string;
    ok: string;
    scrim: string;
    onScrim: string;
}

export function screenTones(c: Pick<ThemeColors, 'bg' | 'panel2' | 'text' | 'muted' | 'border' | 'accent' | 'accentSoft' | 'diffAdded' | 'scrim'>): ScreenTones {
    return { face: c.bg, bar: c.panel2, ink: c.text, muted: c.muted, rule: c.border, accent: c.accent, accentSoft: c.accentSoft, ok: c.diffAdded, scrim: c.scrim, onScrim: c.bg };
}

/** The App screen's words: the place's title and the copy for its run states. */
export interface AppScreen {
    title: string;
    detail?: string;
    run: PlaceRun | undefined;
    words: { running: string; starting: string; stopped: string };
}

export function drawApp(ctx: Paint2D, w: number, h: number, screen: AppScreen, t: ScreenTones): void {
    ctx.fillStyle = t.face;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = t.bar;
    ctx.fillRect(0, 0, w, 44);
    ctx.fillStyle = t.muted;
    ctx.font = `20px ${MONO}`;
    ctx.fillText(fitText(ctx, screen.title, w - PAD * 2), PAD, 30);
    ctx.fillStyle = t.ink;
    ctx.font = `700 34px ${FONT}`;
    ctx.fillText(fitText(ctx, screen.title, w - PAD * 2), PAD, 96);
    if (screen.detail) {
        ctx.fillStyle = t.muted;
        ctx.font = `26px ${FONT}`;
        ctx.fillText(fitText(ctx, screen.detail, w - PAD * 2), PAD, 140);
    }
    ctx.fillStyle = t.rule;
    ctx.fillRect(PAD, 300, w - PAD * 2, 2);
    if (screen.run === 'running') {
        ctx.fillStyle = t.ok;
        ctx.font = `700 30px ${FONT}`;
        ctx.fillText(`● ${screen.words.running}`, PAD, 352);
        return;
    }
    ctx.save();
    ctx.globalAlpha = 0.84;
    ctx.fillStyle = t.scrim;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    ctx.fillStyle = t.onScrim;
    ctx.font = `700 30px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(screen.run === 'starting' ? screen.words.starting : screen.words.stopped, w / 2, h / 2);
    ctx.textAlign = 'left';
}

/** The Insights bars: each agent's changes, at most the last `BARS` agents; nobody ⇒ no bars. */
export function insightBars(agents: readonly Pick<LayerAgent, 'edits'>[]): number[] {
    return agents.slice(-BARS).map((agent) => Math.max(0, agent.edits ?? 0));
}

export function drawInsights(ctx: Paint2D, w: number, h: number, title: string, bars: readonly number[], t: ScreenTones): void {
    ctx.fillStyle = t.face;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = t.ink;
    ctx.font = `700 30px ${FONT}`;
    ctx.fillText(fitText(ctx, title, w - PAD * 2), PAD, 52);
    ctx.fillStyle = t.rule;
    ctx.fillRect(PAD, 400, w - PAD * 2, 2);
    const top = Math.max(1, ...bars);
    const step = (w - PAD * 2) / BARS;
    bars.forEach((value, i) => {
        const height = (value / top) * 280;
        ctx.fillStyle = i === bars.length - 1 ? t.accent : t.accentSoft;
        ctx.fillRect(PAD + 6 + i * step, 400 - height, step - 28, height);
    });
}

/** The Terminal's lines: one `$` line per agent that is running something, naming it and the file in hand. */
export function terminalLines(agents: readonly Pick<LayerAgent, 'name' | 'role' | 'work' | 'focus'>[]): string[] {
    return agents.filter((agent) => agent.work === 'running')
        .map((agent) => `$ ${agent.name ?? agent.role}${agent.focus ? ` · ${agent.focus}` : ''}`);
}

export function drawTerminal(ctx: Paint2D, w: number, h: number, lines: readonly string[], cursor: boolean, t: ScreenTones): void {
    ctx.fillStyle = t.ink;
    ctx.fillRect(0, 0, w, h);
    ctx.font = `24px ${MONO}`;
    const shown = lines.slice(-TERMINAL_ROWS);
    shown.forEach((line, i) => {
        ctx.fillStyle = line.startsWith('$') ? t.ok : t.face;
        ctx.fillText(fitText(ctx, line, w - 40), 20, 44 + i * 42);
    });
    if (cursor) {
        ctx.fillStyle = t.ok;
        ctx.fillRect(20, 44 + shown.length * 42 - 22, 14, 26);
    }
}

/** Any other place: its name over a band in the accent, its detail beneath. */
export function drawDoor(ctx: Paint2D, w: number, h: number, title: string, detail: string | undefined, t: ScreenTones): void {
    ctx.fillStyle = t.face;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = t.accent;
    ctx.fillRect(0, 0, w, 64);
    ctx.fillStyle = t.ink;
    ctx.font = `700 40px ${FONT}`;
    ctx.fillText(fitText(ctx, title, w - PAD * 2), PAD, 150);
    if (detail) {
        ctx.fillStyle = t.muted;
        ctx.font = `26px ${FONT}`;
        ctx.fillText(fitText(ctx, detail, w - PAD * 2), PAD, 200);
    }
}
