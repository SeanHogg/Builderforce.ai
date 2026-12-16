/** Every What's where target leads somewhere: one case per prefix, and every row's prefix is in the table. */
import { describe, expect, it, vi } from 'vitest';
import { CONSOLIDATION_ROWS } from './consolidationMap';
import { GO_PREFIXES, goTo, type GoContext } from './worldGo';
import type { GraphChrome, SceneChrome } from './worldGraph';

const graph = (extra: Partial<GraphChrome> = {}) => ({
    act: vi.fn(), colourBy: vi.fn(() => true), heightBy: vi.fn(() => true), ask: vi.fn(() => true), showView: vi.fn(() => true), setFlat: vi.fn(), ...extra,
}) as unknown as GraphChrome;
const scene = () => ({ showDiagram: vi.fn((id: string) => id === 'class') }) as unknown as SceneChrome;

const context = (extra: Partial<GoContext> = {}): GoContext => ({
    choose: vi.fn(), openPlace: vi.fn(), openFull: vi.fn(), focusSearch: vi.fn(), graph: graph(), rig: null, scene: scene(),
    openSource: vi.fn(), openMenu: vi.fn(() => true), pickStage: vi.fn(), more: vi.fn(), host: vi.fn(() => true), hasPlace: () => false, hasEditor: true, hasBoard: true, ...extra,
});

describe('goTo', () => {
    it('diagram: opens the diagram by its alias and refuses an unknown one', () => {
        const ctx = context();
        expect(goTo('diagram:class', ctx)).toBe(true);
        expect(goTo('diagram:nope', ctx)).toBe(false);
        expect(goTo('diagram:class', context({ scene: null }))).toBe(false);
    });

    it('colour:, height: and question: go to the stage, and refuse without one', () => {
        const ctx = context();
        expect(goTo('colour:risk', ctx)).toBe(true);
        expect(ctx.graph!.colourBy).toHaveBeenCalledWith('risk');
        expect(goTo('height:lines', ctx)).toBe(true);
        expect(ctx.graph!.heightBy).toHaveBeenCalledWith('lines');
        expect(goTo('question:cleanup', ctx)).toBe(true);
        expect(ctx.graph!.ask).toHaveBeenCalledWith('cleanup');
        const bare = context({ graph: null });
        for (const target of ['colour:risk', 'height:lines', 'question:missing']) expect(goTo(target, bare)).toBe(false);
    });

    it('source:, pop: and stage: open the shell\'s own controls', () => {
        const ctx = context();
        expect(goTo('source:open', ctx)).toBe(true);
        expect(ctx.openSource).toHaveBeenCalled();
        expect(goTo('pop:proj', ctx)).toBe(true);
        expect(ctx.openMenu).toHaveBeenCalledWith('proj');
        expect(goTo('stage:run', ctx)).toBe(true);
        expect(ctx.pickStage).toHaveBeenCalledWith('run');
    });

    it('regression: a pop: menu the shell does not draw goes to the host (the web top bar\'s project picker), and says so when neither has it', () => {
        const host = vi.fn((target: string) => target === 'pop:proj');
        const ctx = context({ openMenu: vi.fn(() => false), host });
        expect(goTo('pop:proj', ctx)).toBe(true);
        expect(host).toHaveBeenCalledWith('pop:proj');
        expect(goTo('pop:views', ctx)).toBe(false);
        expect(goTo('pop:proj', context({ openMenu: vi.fn(() => false), host: undefined }))).toBe(false);
        const shell = context();
        expect(goTo('pop:proj', shell)).toBe(true);
        expect(shell.host).not.toHaveBeenCalled();
    });

    it('site:, review: and plan: reach the review; keep: runs the host\'s Keep current', () => {
        const ctx = context();
        expect(goTo('site:idle', ctx)).toBe(true);
        expect(ctx.choose).toHaveBeenCalledWith('reviews');
        expect(goTo('review:everything', ctx)).toBe(true);
        expect(ctx.graph!.act).toHaveBeenCalledWith('review');
        expect(goTo('plan:', ctx)).toBe(true);
        expect(ctx.graph!.act).toHaveBeenCalledWith('change');
        expect(goTo('keep:now', ctx)).toBe(true);
        expect(ctx.more).toHaveBeenCalledWith('keepNow');
        const fallback = context({ more: undefined });
        expect(goTo('keep:now', fallback)).toBe(true);
        expect(fallback.choose).toHaveBeenCalledWith('reviews');
    });

    it('open:, insights: and host: hand the whole target to the host', () => {
        const ctx = context();
        for (const target of ['open:APP', 'insights:health', 'host:web']) {
            expect(goTo(target, ctx)).toBe(true);
            expect(ctx.host).toHaveBeenCalledWith(target);
        }
        expect(goTo('open:APP', context({ host: undefined }))).toBe(false);
    });

    it('routes every row when its destinations are available', () => {
        const ctx = context({ rig: { nav: vi.fn() } as unknown as GoContext['rig'] });
        const missing = CONSOLIDATION_ROWS.filter(({ go }) => !go || !GO_PREFIXES.includes(go.split(':')[0]!) || !goTo(go, ctx));
        expect(missing).toEqual([]);
    });

    it('refuses unknown targets and uses the host for board cards', () => {
        const ctx = context({ host: vi.fn(target => target === 'place:card:prd') });
        for (const target of ['constructor:x', 'panel:constructor', 'site:no', 'stage:no', 'source:no', 'place:missing', 'keep:no']) {
            expect(goTo(target, ctx)).toBe(false);
        }
        expect(goTo('place:card:prd', ctx)).toBe(true);
        expect(ctx.host).toHaveBeenCalledWith('place:card:prd');
    });
});
