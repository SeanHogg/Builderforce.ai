import { describe, expect, it } from 'vitest';
import { inputs, scopeIn } from '../fixtures.test-util.js';
import { codeownersExtractor } from './who/codeowners.js';
import { lastChangedByExtractor } from './who/lastChangedBy.js';
import { ownerExtractor } from './who/owner.js';
import { truckFactorExtractor } from './who/truckFactor.js';

const run = async (row: typeof ownerExtractor) => { const i = inputs(); return (await row.extract(scopeIn(i.graph), i))[0]!.params; };

describe('who rows', () => {
    it('codeowners', async () => expect(await run(codeownersExtractor)).toEqual({ owners: '@pay' }));
    it('owner', async () => expect(await run(ownerExtractor)).toEqual({ name: 'ann', share: 67, majors: 2 }));
    it('truckFactor', async () => expect(await run(truckFactorExtractor)).toMatchObject({ count: 1, people: 'ann' }));
    it('lastChangedBy', async () => expect(await run(lastChangedByExtractor)).toEqual({ name: 'ann', date: '2026-11-20' }));
});
