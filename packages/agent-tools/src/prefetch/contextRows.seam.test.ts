import { describe, expect, it } from 'vitest';
import type { CapabilityProvider } from '../capabilities.js';
import { CONTEXT_PRE_SEARCH, SYMBOLS_WHERE_DEFINED, contextExecutors } from './contextRows.js';

const signal = new AbortController().signal;
const none = { capabilities: new Set() } as unknown as CapabilityProvider;

describe('contextExecutors: injected capabilities seam', () => {
    it('regression: the shared module owns the executor bodies; an injected capability supplies the answer', async () => {
        const seen: string[] = [];
        const ex = contextExecutors(none, {
            whereDefined: async (request) => { seen.push(`w:${request}`); return 'defined here'; },
            preSearch: async (request) => { seen.push(`p:${request}`); return 'pre block'; },
        });
        expect(Object.keys(ex)).toEqual([SYMBOLS_WHERE_DEFINED, CONTEXT_PRE_SEARCH]);
        expect(await ex[SYMBOLS_WHERE_DEFINED]!.run('q1', signal)).toEqual({ actionId: SYMBOLS_WHERE_DEFINED, text: 'defined here' });
        expect(await ex[CONTEXT_PRE_SEARCH]!.run('q2', signal)).toEqual({ actionId: CONTEXT_PRE_SEARCH, text: 'pre block' });
        expect(seen).toEqual(['w:q1', 'p:q2']);
    });

    it('an injected capability answering nothing yields no result', async () => {
        const ex = contextExecutors(none, { whereDefined: async () => undefined, preSearch: async () => undefined });
        expect(await ex[SYMBOLS_WHERE_DEFINED]!.run('q', signal)).toBeUndefined();
        expect(await ex[CONTEXT_PRE_SEARCH]!.run('q', signal)).toBeUndefined();
    });

    it('a partial seam supplies only what it names when the provider has nothing', () => {
        expect(Object.keys(contextExecutors(none, { preSearch: async () => 'x' }))).toEqual([CONTEXT_PRE_SEARCH]);
    });
});
