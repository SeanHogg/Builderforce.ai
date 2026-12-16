import { describe, expect, it } from 'vitest';
import { paintRecorder } from '../board/paintRecorder.testUtil';
import { SCREEN_TEXTURE, drawApp, drawDoor, drawInsights, drawTerminal, insightBars, screenTones, terminalLines } from './screens';

const TONES = screenTones({ bg: 'bg', panel2: 'bar', text: 'text', muted: 'muted', border: 'rule', accent: 'accent', accentSoft: 'soft', diffAdded: 'ok', scrim: 'scrim' });
const WORDS = { running: 'Running', starting: 'Starting…', stopped: 'Not running' };
const { width: W, height: H } = SCREEN_TEXTURE;

describe('the kiosk screens', () => {
    it('regression: a running app shows its page and the Running line, with no veil', () => {
        const ctx = paintRecorder();
        drawApp(ctx, W, H, { title: 'shop-site', run: 'running', words: WORDS }, TONES);
        expect(ctx.texts()).toContain('● Running');
        expect(ctx.calls.some((c) => c.style === 'scrim')).toBe(false);
        expect(ctx.calls.find((c) => c.text === '● Running')!.style).toBe('ok');
    });

    it('regression: a stopped app is veiled and says Not running; a starting one says Starting', () => {
        const stopped = paintRecorder();
        drawApp(stopped, W, H, { title: 'shop-site', run: undefined, words: WORDS }, TONES);
        expect(stopped.calls.some((c) => c.style === 'scrim' && c.alpha < 1)).toBe(true);
        expect(stopped.texts().at(-1)).toBe('Not running');
        expect(stopped.texts()).not.toContain('● Running');
        const starting = paintRecorder();
        drawApp(starting, W, H, { title: 'shop-site', run: 'starting', words: WORDS }, TONES);
        expect(starting.texts().at(-1)).toBe('Starting…');
        expect(starting.globalAlpha).toBe(1);
    });

    it('draws one Insights bar per agent, the last in the accent', () => {
        const ctx = paintRecorder();
        drawInsights(ctx, W, H, 'Insights', [2, 5, 3], TONES);
        const bars = ctx.calls.filter((c) => c.style === 'soft' || c.style === 'accent');
        expect(bars.map((c) => c.style)).toEqual(['soft', 'soft', 'accent']);
        expect(bars[1]!.rect![3]).toBeGreaterThan(bars[0]!.rect![3]);
        expect(ctx.texts()).toEqual(['Insights']);
    });

    it('takes the bars from the agents’ changes, the last seven', () => {
        expect(insightBars([{ edits: 3 }, {}, { edits: -1 }])).toEqual([3, 0, 0]);
        expect(insightBars(Array.from({ length: 9 }, (_, i) => ({ edits: i })))).toEqual([2, 3, 4, 5, 6, 7, 8]);
    });

    it('lists the running agents as terminal commands', () => {
        expect(terminalLines([
            { role: 'builder', name: 'Ada', work: 'running', focus: 'src/cart.ts' },
            { role: 'reviewer', work: 'reading' },
            { role: 'tester', work: 'running' },
        ])).toEqual(['$ Ada · src/cart.ts', '$ tester']);
    });

    it('draws the terminal lines and the cursor only while it blinks on', () => {
        const on = paintRecorder();
        drawTerminal(on, W, H, ['$ Ada'], true, TONES);
        expect(on.texts()).toEqual(['$ Ada']);
        expect(on.calls.at(-1)).toMatchObject({ op: 'fillRect', style: 'ok' });
        const off = paintRecorder();
        drawTerminal(off, W, H, ['$ Ada'], false, TONES);
        expect(off.calls.at(-1)).toMatchObject({ op: 'fillText' });
    });

    it('paints any other place as a door sign with its name and detail', () => {
        const ctx = paintRecorder();
        drawDoor(ctx, W, H, 'Graph', 'The knowledge graph', TONES);
        expect(ctx.texts()).toEqual(['Graph', 'The knowledge graph']);
    });
});
