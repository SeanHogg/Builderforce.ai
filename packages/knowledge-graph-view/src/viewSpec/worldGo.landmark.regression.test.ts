import { describe, expect, it, vi } from 'vitest';
import { goTo, type GoContext } from './worldGo';

const context = (extra: Partial<GoContext> = {}): GoContext => ({
    choose: vi.fn(), openPlace: vi.fn(), openFull: vi.fn(), focusSearch: vi.fn(), graph: null, rig: null, scene: null,
    openSource: vi.fn(), openMenu: vi.fn(() => false), pickStage: vi.fn(), more: undefined, host: vi.fn(() => false), hasPlace: () => false,
    hasEditor: true, hasBoard: true, ...extra,
});

describe('a place target goes to the object in the world', () => {
    it('regression: the Board command opens the host board landmark from either world', () => {
        for (const board of ['canvas:graph', 'canvas:board']) {
            const ctx = context({ landmarkPlace: kind => kind === 'board' ? board : undefined });
            expect(goTo('panel:board', ctx)).toBe(true);
            expect(ctx.openPlace).toHaveBeenCalledWith(board);
            expect(ctx.openFull).not.toHaveBeenCalled();
        }
    });

    it('regression: place:APP opens the host place standing as the App kiosk, not a Places tab', () => {
        const landmarkPlace = vi.fn((landmark: string) => (landmark === 'app' ? 'canvas:app' : undefined));
        const ctx = context({ landmarkPlace });
        expect(goTo('place:APP', ctx)).toBe(true);
        expect(landmarkPlace).toHaveBeenCalledWith('app');
        expect(ctx.openPlace).toHaveBeenCalledWith('canvas:app');
        expect(ctx.choose).not.toHaveBeenCalled();
    });

    it('regression: with no such landmark place the shell alias, then the host, still answer', () => {
        const ctx = context({ landmarkPlace: () => undefined });
        expect(goTo('place:TESTLAB', ctx)).toBe(true);
        expect(ctx.openPlace).toHaveBeenCalledWith('tests');
        expect(goTo('place:APP', ctx)).toBe(false);
        expect(ctx.host).toHaveBeenCalledWith('place:APP');
    });

    it('regression: place:HQ opens the HQ room (Room design), not the first hq landmark row (Chat)', () => {
        const landmarkPlace = vi.fn((landmark: string) => (landmark === 'hq' ? 'canvas:chat' : undefined));
        const ctx = context({ landmarkPlace });
        expect(goTo('place:HQ', ctx)).toBe(true);
        expect(ctx.openPlace).toHaveBeenCalledWith('room');
        expect(ctx.openPlace).not.toHaveBeenCalledWith('canvas:chat');
    });

    it('regression: place:FILES still opens the host place standing as the Files dock', () => {
        const ctx = context({ landmarkPlace: landmark => (landmark === 'files' ? 'dock:files' : undefined) });
        expect(goTo('place:FILES', ctx)).toBe(true);
        expect(ctx.openPlace).toHaveBeenCalledWith('dock:files');
    });

    it('regression: place:KNOWLEDGE opens the Knowledge landmark where the host has one', () => {
        const ctx = context({ landmarkPlace: landmark => (landmark === 'knowledge' ? 'canvas:knowledge' : undefined) });
        expect(goTo('place:KNOWLEDGE', ctx)).toBe(true);
        expect(ctx.openPlace).toHaveBeenCalledWith('canvas:knowledge');
        expect(ctx.choose).not.toHaveBeenCalled();
    });

    it('regression: place:KNOWLEDGE without a landmark shows the world, never the empty Places tab', () => {
        const showView = vi.fn(() => true);
        const graph = { showView } as unknown as NonNullable<GoContext['graph']>;
        const ctx = context({ landmarkPlace: () => undefined, graph });
        expect(goTo('place:KNOWLEDGE', ctx)).toBe(true);
        expect(showView).toHaveBeenCalledWith('transit');
        expect(ctx.choose).not.toHaveBeenCalledWith('places');
        expect(ctx.openPlace).not.toHaveBeenCalled();
    });

    it('regression: place:KNOWLEDGE with no landmark and no world goes to the host, never the Places tab', () => {
        const ctx = context();
        expect(goTo('place:KNOWLEDGE', ctx)).toBe(false);
        expect(ctx.host).toHaveBeenCalledWith('place:KNOWLEDGE');
        expect(ctx.choose).not.toHaveBeenCalled();
    });
});
