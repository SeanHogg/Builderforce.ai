import { describe, expect, it } from 'vitest';
import { createCodeHealthStop, MAX_CONSOLIDATION_ROUNDS, MAX_FIX_ROUNDS, type CodeHealthStopDeps } from './codeHealthStop.js';
import { dupFinding, reportWith } from './testing/duplicationFixtures.js';

const survivor = () => reportWith([dupFinding({ lineage: 'persisting', members: [['src/a.ts', 1], ['src/b.ts', 2]] })], ['src/a.ts']);
const input = (task?: string, roundsSpent?: number) => ({
    codeChanged: true, touchedFiles: ['src/a.ts'], ...(task ? { task } : {}), ...(roundsSpent !== undefined ? { roundsSpent } : {}),
});
const deps = (setting: number): CodeHealthStopDeps => ({
    maxRounds: () => setting, root: () => '/r', measure: async () => survivor(), onError: () => undefined,
});

describe('createCodeHealthStop consolidation ceiling', () => {
    it('raises the round ceiling to MAX_CONSOLIDATION_ROUNDS for a consolidation task', async () => {
        expect(MAX_CONSOLIDATION_ROUNDS).toBe(4);
        const stop = createCodeHealthStop(deps(MAX_FIX_ROUNDS));
        expect(await stop(input('consolidate the helpers', MAX_FIX_ROUNDS))).toContain('fix round 3 of 4');
        expect(await stop(input('consolidate the helpers', MAX_CONSOLIDATION_ROUNDS))).toBeNull();
    });

    it("keeps the setting's ceiling for an ordinary task", async () => {
        const fresh = reportWith([dupFinding({ lineage: 'introduced', members: [['src/a.ts', 1], ['src/b.ts', 2]] })], ['src/a.ts']);
        const stop = createCodeHealthStop({ ...deps(2), measure: async () => fresh });
        expect(await stop(input('fix the login bug', 1))).toContain('fix round 2 of 2');
        expect(await stop(input('fix the login bug', 2))).toBeNull();
    });

    it('regression: a setting of 0 still disables the hook on a consolidation task', async () => {
        expect(await createCodeHealthStop(deps(0))(input('consolidate the helpers', 0))).toBeNull();
    });
});
