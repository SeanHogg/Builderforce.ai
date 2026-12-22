/**
 * The Insights kiosk is the mockup's white page (agent-world.src.html `drawInsights`: a white face, dark ink, pale bars, the
 * last bar in the accent) in BOTH themes, from the world's `--stage-paper*` tokens; the App, Terminal and door screens keep
 * the app's own tones. Before this, Insights painted the app surface, so in the dark theme it was one more dark slab.
 */
import { describe, expect, it } from 'vitest';
import { paintRecorder } from '../board/paintRecorder.testUtil';
import { drawApp, drawInsights, screenTones, type ScreenPaper } from './screens';

const W = 640, H = 440;
const APP = { bg: 'bg', panel2: 'bar', text: 'text', muted: 'muted', border: 'rule', accent: 'accent', accentSoft: 'soft', diffAdded: 'ok', scrim: 'scrim' };
const PAPER: ScreenPaper = { paper: 'paper', paperInk: 'paper-ink', paperRule: 'paper-rule', paperBar: 'paper-bar', paperAccent: 'paper-accent' };

describe('the paper screen', () => {
    it('regression: Insights paints the paper page (face, ink, rule, bars, accent), never the app surface', () => {
        const ctx = paintRecorder();
        drawInsights(ctx, W, H, 'Insights', [2, 5, 3], screenTones(APP, PAPER));
        const styles = ctx.calls.map((c) => c.style);
        expect(styles[0]).toBe('paper');
        expect(styles).toEqual(expect.arrayContaining(['paper-ink', 'paper-rule', 'paper-bar', 'paper-accent']));
        expect(styles).not.toContain('bg');
        expect(styles).not.toContain('soft');
    });

    it('the App screen keeps the app tones with a paper reading present', () => {
        const ctx = paintRecorder();
        drawApp(ctx, W, H, { title: 'shop-site', run: 'running', words: { running: 'Running', starting: 'Starting', stopped: 'Stopped' } }, screenTones(APP, PAPER));
        const styles = ctx.calls.map((c) => c.style);
        expect(styles[0]).toBe('bg');
        expect(styles).not.toContain('paper');
    });

    it('without a paper reading the page falls back to the screen\u2019s own tones', () => {
        const t = screenTones(APP, null);
        expect([t.paperFace, t.paperInk, t.paperRule, t.paperBar, t.paperAccent]).toEqual(['bg', 'text', 'rule', 'soft', 'accent']);
    });
});
