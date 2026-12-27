import { describe, expect, it, vi } from 'vitest';
import type { GroundingSources } from './answerGrounding.js';
import { createGroundingStop } from './groundingStop.js';

const empty: GroundingSources = { resolveFiles: async () => [], lineCount: async () => 0, symbolKnown: () => undefined };
const BAD = 'See src/missing.ts:4';

describe('grounding stop hook', () => {
    it('asks for one repair round, then lets the run settle', async () => {
        const hook = createGroundingStop({ sources: async () => empty, onError: vi.fn() });
        expect(await hook({ answerText: BAD, touchedFiles: [] })).toContain('src/missing.ts:4');
        expect(await hook({ answerText: BAD, touchedFiles: [] })).toBeNull();
    });

    it('never runs on a probe or an empty answer', async () => {
        const sources = vi.fn(async () => empty);
        const hook = createGroundingStop({ sources, onError: vi.fn() });
        expect(await hook({ probe: true, answerText: BAD, touchedFiles: [] })).toBeNull();
        expect(await hook({ answerText: '  ', touchedFiles: [] })).toBeNull();
        expect(sources).not.toHaveBeenCalled();
    });

    it('reports an error and never blocks the run', async () => {
        const onError = vi.fn();
        const hook = createGroundingStop({ sources: async () => { throw new Error('boom'); }, onError });
        expect(await hook({ answerText: BAD, touchedFiles: [] })).toBeNull();
        expect(onError).toHaveBeenCalledOnce();
    });
});
