/**
 * The question set to the agent-world mockup (M:2017-2032): thirteen questions in its order, three primaries in the HUD,
 * "All 13 questions" over every one, and each row's effect as data (Where does it go? → Flow; What am I missing? → ghosts).
 */
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L, fillTemplate } from '../labels';
import { askedGhosts, symbolRefsOf } from './askedGhosts';
import { capabilityDef } from './capabilities';
import { moreItems } from './QuestionBar';
import { allQuestionsLabel, chipLabel, litStations, PRIMARY_QUESTIONS, QUESTIONS, questionDef, questionForLens, type QuestionContext } from './questions';
import { lenses, lines, model } from './testFixtures';
import { useSurfaceActions } from './useSurfaceActions';
import type { KnowledgeGraphState } from '../useKnowledgeGraph';
import type { SurfaceModel } from './useSurface';

const ctx = (over: Partial<QuestionContext> = {}): QuestionContext => ({ lines, line: null, selected: null, ...over });

describe('the mockup question set', () => {
    it('regression: holds the mockup\'s 13 questions in its order (M:2027-2030)', () => {
        expect(QUESTIONS.map((q) => q.id)).toEqual([
            'look', 'where', 'wrong', 'untested', 'patterns', 'changed', 'callers', 'copied', 'unused', 'claims', 'layers', 'knowledge', 'missing',
        ]);
        expect(QUESTIONS.map((q) => L.surface.questions[q.id])).toEqual([
            'What does it look like?', 'Where does it go?', 'What is wrong?', 'What has no test?', 'What patterns are here?', 'What changed?',
            'Who else calls these?', 'What is copied?', 'What is never called?', 'What do the docs claim?', 'How is it layered?',
            'What do we know about it?', 'What am I missing?',
        ]);
    });

    it('regression: keeps three primaries in sight, worded as the HUD words them (M:2019-2021)', () => {
        expect(PRIMARY_QUESTIONS.map((q) => q.id)).toEqual(['look', 'wrong', 'missing']);
        expect(PRIMARY_QUESTIONS.map((q) => chipLabel(L, q.id))).toEqual(['What does it look like?', 'What can I clean up?', 'What am I missing?']);
        // A chip with no HUD wording of its own keeps its list words.
        expect(chipLabel(L, 'look')).toBe(L.surface.questions.look);
    });

    it('regression: the All questions trigger counts every question, and its menu lists all of them first', () => {
        expect(allQuestionsLabel(L)).toBe('All 13 questions');
        const items = moreItems(L, 'look', lenses, 'structure').map((i) => i.id);
        expect(items.slice(0, QUESTIONS.length)).toEqual(QUESTIONS.map((q) => q.id));
    });

    it('opens the Structure lens with the picture question, and leaves Where does it go? to the Flow camera', () => {
        expect(questionForLens('structure')).toBe('look');
        expect(questionDef('where').lens).toBeUndefined();
        expect(questionDef('where').view).toBe('flow');
        expect(QUESTIONS.filter((q) => q.view).map((q) => q.id)).toEqual(['where']);
    });

    it('regression: the picture question lights the selected line exactly as the old default did, and every station without one', () => {
        expect(litStations('look', model.stations, ctx())).toBeNull();
        const line = lines.lines[1]!;
        expect(litStations('look', model.stations, ctx({ line }))).toEqual(litStations('where', model.stations, ctx({ line })));
        expect(questionDef('look').lineScoped && questionDef('where').lineScoped).toBe(true);
    });

    it('regression: What am I missing? lights no existing part (the mockup shows only its ghosts) and stands a named ghost per missing fundamental', () => {
        // Nothing dims, coverage or not: the answer is what is NOT there.
        expect(litStations('missing', model.stations.map((s, i) => (i === 0 ? { ...s, cov: 0 } : s)), ctx())).toBeNull();
        expect(litStations('missing', model.stations.map((s) => ({ ...s, cov: undefined })), ctx())).toBeNull();
        expect(QUESTIONS.filter((q) => q.ghosts).map((q) => q.id)).toEqual(['missing']);
        const named = (path: string) => ({ ...model.stations[0]!, refs: [`src:sys::${path}`] });
        const ghosts = askedGhosts('missing', [...model.stations, named('api/healthRoute.ts')], L);
        expect(ghosts.map((g) => g.label)).toEqual(['Rate limiting', 'Error boundary', 'Backups']);
        // Rate limiting targets the app's router (the mockup's `GHOSTS[].file`), and its ask names the file and the line.
        expect(ghosts[0]).toMatchObject({ id: 'rate', target: 'src:sys::api/routes.ts', file: 'api/routes.ts' });
        expect(ghosts[0]!.ask).toBe(fillTemplate(L.surface.scene.missingAskAt, { ask: 'Add rate limiting?', file: 'api/routes.ts', line: capabilityDef('rate').line }));
        // A fundamental with no file for it in the graph asks plainly, and targets nothing.
        const bare = askedGhosts('missing', [{ ...model.stations[0]!, name: 'x', refs: ['src:sys::notes/old.md'] }], L);
        expect(bare.find((g) => g.id === 'error')).toEqual({ id: 'error', label: 'Error boundary', ask: 'Add an error boundary?' });
        // regression: a symbol in the graph names it (rateLimit() inside routes.ts): no rate-limiting ghost.
        expect(askedGhosts('missing', model.stations, L, ['src:sys::api/routes.ts#rateLimit']).map((g) => g.id)).not.toContain('rate');
        expect(symbolRefsOf({ nodes: [{ ref: 'src:sys::a.ts#f', kind: 'symbol' }, { ref: 'src:sys::a.ts', kind: 'file' }] as never })).toEqual(['src:sys::a.ts#f']);
        // Another question stands none.
        expect(askedGhosts('wrong', model.stations, L)).toEqual([]);
        // Asking it zooms the world out to the mockup's 66 (M:3222); no other question flies the camera.
        expect(QUESTIONS.filter((q) => q.zoomTo !== undefined).map((q) => [q.id, q.zoomTo])).toEqual([['missing', 66]]);
    });
});

describe('asking a question with a camera', () => {
    const kg = { focus: [], lens: { id: 'structure' }, lenses: [], setFocus: vi.fn(), setLens: vi.fn() } as unknown as KnowledgeGraphState;
    const surface = { setQuestion: vi.fn() } as unknown as SurfaceModel;

    it('regression: Where does it go? shows the Flow camera when it is on offer, and only then', () => {
        const set = vi.fn();
        useSurfaceActions(kg, surface, () => undefined, { ids: ['transit', 'flow'], set }).pickQuestion('where');
        expect(set).toHaveBeenCalledWith('flow');
        set.mockClear();
        useSurfaceActions(kg, surface, () => undefined, { ids: ['transit'], set }).pickQuestion('where');
        expect(set).not.toHaveBeenCalled();
        useSurfaceActions(kg, surface, () => undefined, { ids: ['transit', 'flow'], set }).pickQuestion('wrong');
        expect(set).not.toHaveBeenCalled();
    });
});
