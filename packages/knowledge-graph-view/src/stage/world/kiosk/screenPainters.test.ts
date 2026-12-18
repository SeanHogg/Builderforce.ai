/** The kiosk's screen tables: one painter and one feed per screen kind, and the key that decides when a screen repaints. */
import { describe, expect, it } from 'vitest';
import { paintRecorder } from '../board/paintRecorder.testUtil';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { ScreenKind } from './kioskLayout';
import { SCREEN_FEEDS, SCREEN_PAINTERS, SCREEN_TEXTURE, drawApp, drawDoor, drawInsights, drawTerminal, insightBars, screenInput, screenKey, screenTones, terminalLines } from './screens';

const TONES = screenTones({ bg: 'bg', panel2: 'bar', text: 'text', muted: 'muted', border: 'rule', accent: 'accent', accentSoft: 'soft', diffAdded: 'ok', scrim: 'scrim' });
const WORDS = { running: 'Running', starting: 'Starting…', stopped: 'Not running' };
const { width: W, height: H } = SCREEN_TEXTURE;

describe('the kiosk screen tables', () => {
    it('regression: each screen kind paints through its own entry of the painter table, the same as its painter', () => {
        const AGENTS = [{ role: 'builder', name: 'Ada', work: 'running' as const, edits: 4 }, { role: 'tester', work: 'reading' as const, edits: 2 }];
        const rows: Record<ScreenKind, AgentWorldRow> = { app: { id: 'object:a', title: 'shop-site', landmark: 'app' }, insights: { id: 'i', title: 'Insights', landmark: 'insights' },
            terminal: { id: 't', title: 'Terminal', landmark: 'terminal' }, door: { id: 'dock:files', title: 'Files', detail: 'Your files' } };
        const direct: Record<ScreenKind, (ctx: ReturnType<typeof paintRecorder>) => void> = {
            app: (ctx: ReturnType<typeof paintRecorder>) => drawApp(ctx, W, H, { title: 'shop-site', run: 'running', words: WORDS }, TONES),
            insights: (ctx: ReturnType<typeof paintRecorder>) => drawInsights(ctx, W, H, 'Insights', insightBars(AGENTS), TONES),
            terminal: (ctx: ReturnType<typeof paintRecorder>) => drawTerminal(ctx, W, H, terminalLines(AGENTS), true, TONES),
            door: (ctx: ReturnType<typeof paintRecorder>) => drawDoor(ctx, W, H, 'Files', 'Your files', TONES),
        };
        expect(Object.keys(SCREEN_PAINTERS).sort()).toEqual(Object.keys(direct).sort());
        for (const kind of Object.keys(direct) as ScreenKind[]) {
            const screen = screenInput(rows[kind], 'running', AGENTS, WORDS);
            expect(screen.kind, kind).toBe(kind);
            const viaTable = paintRecorder();
            SCREEN_PAINTERS[kind](viaTable, W, H, screen, true, TONES);
            const own = paintRecorder();
            direct[kind](own);
            expect(viaTable.calls, kind).toEqual(own.calls);
        }
    });

    it('feeds only the Terminal its lines and only Insights its bars', () => {
        const AGENTS = [{ role: 'builder', name: 'Ada', work: 'running' as const, edits: 3 }];
        expect(SCREEN_FEEDS.terminal(AGENTS)).toEqual({ lines: ['$ Ada'], bars: [] });
        expect(SCREEN_FEEDS.insights(AGENTS)).toEqual({ lines: [], bars: [3] });
        expect(SCREEN_FEEDS.app(AGENTS)).toEqual({ lines: [], bars: [] });
        expect(SCREEN_FEEDS.door(AGENTS)).toEqual({ lines: [], bars: [] });
        expect(screenInput({ id: 'dock:files', title: 'Files' }, undefined, AGENTS, WORDS)).toEqual({ kind: 'door', title: 'Files', run: undefined, words: WORDS, lines: [], bars: [] });
    });

    it('keys a screen by what it paints: the cursor and the run state repaint it, the same input does not', () => {
        const screen = screenInput({ id: 't', title: 'Terminal', landmark: 'terminal' }, undefined, [{ role: 'builder', work: 'running' }], WORDS);
        expect(screenKey(screen, true, TONES)).toBe(screenKey({ ...screen }, true, TONES));
        expect(screenKey(screen, false, TONES)).not.toBe(screenKey(screen, true, TONES));
        expect(screenKey({ ...screen, run: 'running' }, true, TONES)).not.toBe(screenKey(screen, true, TONES));
    });
});
