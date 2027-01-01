/**
 * The kiosks' live screens (M:1626-1654), painted on a 640 × 440 canvas: the App (its page in a device frame, veiled while
 * it is stopped or starting), Insights (a bar per agent's changes, the last one in the accent), the Terminal (the running
 * agents' commands, a blinking cursor while one runs) and a plain door sign for any other place. Pure painters over a 2D
 * context, with their inputs derived by the pure helpers below; colours are resolved theme tokens, never literals. Which
 * painter and which crowd feed a screen uses is DATA (`SCREEN_PAINTERS`, `SCREEN_FEEDS`), keyed by its `ScreenKind`.
 */

import { focusText, type LayerAgent } from '@builderforce/agent-world/stage';
import type { ThemeColors, WorldColors } from '../../../scene/themeTokens';
import { fitText, type Paint2D } from '../board/canvasTexture';
import type { PlaceRun } from '../hq/siteContext';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { ScreenKind } from '../placeRegistry';
import { screenKind } from './kioskLayout';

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
    /** The paper page (Insights, M:1632-1636): its face, ink, rule, bars and the last bar's accent. */
    paperFace: string;
    paperInk: string;
    paperRule: string;
    paperBar: string;
    paperAccent: string;
}

/** The paper page's tones (the world's `--stage-paper*`: a white page in both themes). */
export type ScreenPaper = Pick<WorldColors, 'paper' | 'paperInk' | 'paperRule' | 'paperBar' | 'paperAccent'>;

/**
 * The screens' tones: the app's own for the App, Terminal and door screens; the paper page's for Insights. Without a paper
 * reading (the world tones not read yet) the page takes the screen's own face, ink, rule and accents.
 */
export function screenTones(
    c: Pick<ThemeColors, 'bg' | 'panel2' | 'text' | 'muted' | 'border' | 'accent' | 'accentSoft' | 'diffAdded' | 'scrim'>,
    paper?: ScreenPaper | null,
): ScreenTones {
    return {
        face: c.bg, bar: c.panel2, ink: c.text, muted: c.muted, rule: c.border, accent: c.accent, accentSoft: c.accentSoft, ok: c.diffAdded, scrim: c.scrim, onScrim: c.bg,
        paperFace: paper?.paper ?? c.bg,
        paperInk: paper?.paperInk ?? c.text,
        paperRule: paper?.paperRule ?? c.border,
        paperBar: paper?.paperBar ?? c.accentSoft,
        paperAccent: paper?.paperAccent ?? c.accent,
    };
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
    ctx.fillStyle = t.paperFace;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = t.paperInk;
    ctx.font = `700 30px ${FONT}`;
    ctx.fillText(fitText(ctx, title, w - PAD * 2), PAD, 52);
    ctx.fillStyle = t.paperRule;
    ctx.fillRect(PAD, 400, w - PAD * 2, 2);
    const top = Math.max(1, ...bars);
    const step = (w - PAD * 2) / BARS;
    bars.forEach((value, i) => {
        const height = (value / top) * 280;
        ctx.fillStyle = i === bars.length - 1 ? t.paperAccent : t.paperBar;
        ctx.fillRect(PAD + 6 + i * step, 400 - height, step - 28, height);
    });
}

/** The Terminal's lines: one `$` line per agent that is running something, naming it and the file in hand. */
export function terminalLines(agents: readonly Pick<LayerAgent, 'name' | 'role' | 'work' | 'focus'>[]): string[] {
    return agents.filter((agent) => agent.work === 'running')
        .map((agent) => `$ ${[agent.name ?? agent.role, focusText(agent.focus)].filter(Boolean).join(' · ')}`);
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

/** Everything one kiosk's screen paints: its kind, the App's words, and what it reads of the crowd (the Terminal's lines, the Insights bars). */
export interface ScreenInput extends AppScreen {
    kind: ScreenKind;
    lines: readonly string[];
    bars: readonly number[];
}

/** What a screen reads of the crowd. */
export type ScreenFeed = Pick<ScreenInput, 'lines' | 'bars'>;

const NO_FEED: ScreenFeed = { lines: [], bars: [] };

/** What a screen reads of an agent. */
export type ScreenAgent = Pick<LayerAgent, 'name' | 'role' | 'work' | 'focus' | 'edits'>;

/** Each screen kind's crowd feed: only the Terminal lists commands and only Insights charts changes. */
export const SCREEN_FEEDS: Readonly<Record<ScreenKind, (agents: readonly ScreenAgent[]) => ScreenFeed>> = {
    app: () => NO_FEED,
    insights: (agents) => ({ lines: [], bars: insightBars(agents) }),
    terminal: (agents) => ({ lines: terminalLines(agents), bars: [] }),
    door: () => NO_FEED,
};

/** Paints one screen; `cursor` is the Terminal's blink, lit or not. */
export type ScreenPainter = (ctx: Paint2D, w: number, h: number, screen: ScreenInput, cursor: boolean, t: ScreenTones) => void;

/** Each screen kind's painter. */
export const SCREEN_PAINTERS: Readonly<Record<ScreenKind, ScreenPainter>> = {
    app: (ctx, w, h, screen, _cursor, t) => drawApp(ctx, w, h, screen, t),
    insights: (ctx, w, h, screen, _cursor, t) => drawInsights(ctx, w, h, screen.title, screen.bars, t),
    terminal: (ctx, w, h, screen, cursor, t) => drawTerminal(ctx, w, h, screen.lines, cursor, t),
    door: (ctx, w, h, screen, _cursor, t) => drawDoor(ctx, w, h, screen.title, screen.detail, t),
};

/** One place row's screen: its kind from the place registry (`screenKind`), its words and its kind's crowd feed. */
export function screenInput(
    row: Pick<AgentWorldRow, 'id' | 'landmark' | 'title' | 'detail'>,
    run: PlaceRun | undefined,
    agents: readonly ScreenAgent[],
    words: AppScreen['words'],
): ScreenInput {
    const kind = screenKind(row);
    return { kind, title: row.title, ...(row.detail ? { detail: row.detail } : {}), run, words, ...SCREEN_FEEDS[kind](agents) };
}

/** The canvas texture's key: a screen repaints only when something it paints changes. */
export function screenKey(screen: ScreenInput, cursor: boolean, t: ScreenTones): string {
    return [screen.kind, screen.title, screen.detail ?? '', screen.run ?? '', screen.lines.join('\n'), String(cursor), screen.bars.join(','),
        Object.values(t).join('|'), Object.values(screen.words).join('|')].join('¦');
}
