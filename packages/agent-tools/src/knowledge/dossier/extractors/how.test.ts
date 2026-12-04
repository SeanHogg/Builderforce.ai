import { describe, expect, it } from 'vitest';
import { inputs, scopeIn } from '../fixtures.test-util.js';
import { calledByExtractor } from './how/calledBy.js';
import { callsExtractor } from './how/calls.js';
import { externalsExtractor } from './how/externals.js';
import { flowExtractor } from './how/flow.js';
import { patternsExtractor } from './how/patterns.js';

const run = async (row: typeof callsExtractor) => { const i = inputs(); return (await row.extract(scopeIn(i.graph), i))[0]!.params; };

describe('how rows', () => {
    it('calls', async () => expect(await run(callsExtractor)).toEqual({ names: 'page.ts', count: 1 }));
    it('calledBy', async () => expect(await run(calledByExtractor)).toEqual({ names: 'invoice.test.ts, page.ts', count: 2 }));
    it('flow', async () => expect((await run(flowExtractor)).steps).toContain('page.ts'));
    it('externals', async () => expect(await run(externalsExtractor)).toEqual({ services: 'postgres' }));
    it('patterns', async () => expect(await run(patternsExtractor)).toEqual({ patterns: 'repository, queue:bills' }));
});
