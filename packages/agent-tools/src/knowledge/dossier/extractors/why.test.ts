import { describe, expect, it } from 'vitest';
import { inputs, scopeIn } from '../fixtures.test-util.js';
import { commitsExtractor } from './why/commits.js';
import { decisionExtractor } from './why/decision.js';
import { docsExtractor } from './why/docs.js';
import { testsExtractor } from './why/tests.js';

const run = async (row: typeof docsExtractor) => { const i = inputs(); return (await row.extract(scopeIn(i.graph), i))[0]!.params; };

describe('why rows', () => {
    it('decision', async () => expect(await run(decisionExtractor)).toEqual({ title: 'Invoices are immutable', status: 'Accepted' }));
    it('docs', async () => expect(await run(docsExtractor)).toEqual({ docs: 'billing/README.md' }));
    it('commits', async () => expect(await run(commitsExtractor)).toEqual({ feat: 1, fix: 1, tickets: '#12, BIL-3' }));
    it('tests', async () => expect(await run(testsExtractor)).toEqual({ titles: 'invoice, adds tax', count: 2 }));
});
