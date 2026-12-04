import { describe, expect, it } from 'vitest';
import { inputs, scopeIn } from '../fixtures.test-util.js';
import { changedExtractor } from './when/changed.js';
import { introducedExtractor } from './when/introduced.js';
import { scheduleExtractor } from './when/schedule.js';
import { triggerExtractor } from './when/trigger.js';

const run = async (row: typeof changedExtractor) => { const i = inputs(); return (await row.extract(scopeIn(i.graph), i)).map((a) => a.params); };

describe('when rows', () => {
    it('trigger', async () => expect((await run(triggerExtractor)).map((p) => p.kind)).toEqual(['request', 'queue', 'command']));
    it('schedule', async () => expect(await run(scheduleExtractor)).toEqual([{ schedule: '0 * * * *' }]));
    it('introduced', async () => expect(await run(introducedExtractor)).toEqual([{ date: '2026-01-10', bounded: 0 }]));
    it('changed', async () => expect(await run(changedExtractor)).toEqual([expect.objectContaining({ date: '2026-11-20', count: 1 })]));
});
