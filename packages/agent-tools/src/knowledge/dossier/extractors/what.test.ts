import { describe, expect, it } from 'vitest';
import { inputs, scopeIn } from '../fixtures.test-util.js';
import { dataExtractor } from './what/data.js';
import { exportsExtractor } from './what/exports.js';
import { routesExtractor } from './what/routes.js';
import { summaryExtractor } from './what/summary.js';
import { termsExtractor } from './what/terms.js';

const run = async (row: typeof dataExtractor) => { const i = inputs(); return (await row.extract(scopeIn(i.graph), i))[0]!.params; };

describe('what rows', () => {
    it('summary', async () => expect(await run(summaryExtractor)).toEqual({ text: 'Totals an invoice.' }));
    it('exports', async () => expect(await run(exportsExtractor)).toEqual({ names: 'totalInvoice', count: 1 }));
    it('routes', async () => expect(await run(routesExtractor)).toEqual({ routes: 'GET /invoices', count: 1 }));
    it('data', async () => expect(await run(dataExtractor)).toEqual({ entities: 'Invoice' }));
    it('terms', async () => expect(await run(termsExtractor)).toEqual({ terms: 'invoice' }));
});
