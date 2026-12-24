import { describe, expect, it } from 'vitest';
import { normalizeProfileUrl, summarizeCpuProfile, type CpuProfile } from './cpuProfile.js';

const frame = (functionName: string, url: string, lineNumber: number) => ({ functionName, url, lineNumber });

/** 8 samples: foo ×3 + an anonymous fn in the same file ×1, bar (pnpm store path) ×2, the GC ×1, the root ×1. */
const PROFILE: CpuProfile = {
    nodes: [
        { id: 1, callFrame: frame('(root)', '', -1) },
        { id: 2, callFrame: frame('foo', 'file:///C:/code/repo/packages/a/src/foo.ts', 9) },
        { id: 3, callFrame: frame('bar', '/home/u/repo/node_modules/.pnpm/b@1.0.0/node_modules/b/index.js', 0) },
        { id: 4, callFrame: frame('', 'file:///C:/code/repo/packages/a/src/foo.ts', 19) },
        { id: 5, callFrame: frame('(garbage collector)', '', -1) },
    ],
    samples: [2, 2, 3, 4, 5, 2, 3, 1],
    timeDeltas: [10, 10, 10, 10, 10, 10, 10, -5],
};

describe('summarizeCpuProfile', () => {
    it('attributes self samples by module and by function, sorted by weight then name', () => {
        const s = summarizeCpuProfile(PROFILE);
        expect(s.totalSamples).toBe(8);
        expect(s.selfByModule).toEqual([
            { module: 'packages/a/src/foo.ts', samples: 4, share: 0.5 },
            { module: 'node_modules/b/index.js', samples: 2, share: 0.25 },
            { module: '(garbage collector)', samples: 1, share: 0.125 },
            { module: '(root)', samples: 1, share: 0.125 },
        ]);
        expect(s.selfByFunction).toEqual([
            { module: 'packages/a/src/foo.ts', function: 'foo', line: 10, samples: 3, share: 0.375 },
            { module: 'node_modules/b/index.js', function: 'bar', line: 1, samples: 2, share: 0.25 },
            { module: '(garbage collector)', function: '(garbage collector)', line: 0, samples: 1, share: 0.125 },
            { module: '(root)', function: '(root)', line: 0, samples: 1, share: 0.125 },
            { module: 'packages/a/src/foo.ts', function: '(anon)', line: 20, samples: 1, share: 0.125 },
        ]);
    });

    it('weights by timeDeltas on request, counting a negative delta as 0', () => {
        const s = summarizeCpuProfile(PROFILE, { weight: 'time' });
        expect(s.totalSamples).toBe(8);
        expect(s.selfByModule[0]).toEqual({ module: 'packages/a/src/foo.ts', samples: 40, share: 40 / 70 });
        expect(s.selfByModule.find((m) => m.module === '(root)')).toEqual({ module: '(root)', samples: 0, share: 0 });
    });

    it('falls back to sample counts when time weighting is asked for but timeDeltas are absent', () => {
        const { timeDeltas: _unused, ...counts } = PROFILE;
        expect(summarizeCpuProfile(counts, { weight: 'time' })).toEqual(summarizeCpuProfile(PROFILE));
    });

    it('drops (idle) and (program) from the total and the attribution, but keeps (garbage collector) as its own row', () => {
        const s = summarizeCpuProfile({
            nodes: [
                { id: 1, callFrame: frame('(idle)', '', -1) },
                { id: 2, callFrame: frame('(program)', '', -1) },
                { id: 3, callFrame: frame('(garbage collector)', '', -1) },
                { id: 4, callFrame: frame('hot', 'file:///C:/r/packages/a/src/hot.ts', 0) },
            ],
            samples: [1, 1, 1, 1, 1, 1, 2, 2, 3, 4, 4, 4],
        });
        expect(s.totalSamples).toBe(4);
        expect(s.selfByModule).toEqual([
            { module: 'packages/a/src/hot.ts', samples: 3, share: 0.75 },
            { module: '(garbage collector)', samples: 1, share: 0.25 },
        ]);
        expect(s.selfByFunction.map((f) => f.function)).toEqual(['hot', '(garbage collector)']);
    });

    it('an empty profile has no modules and no division by zero', () => {
        expect(summarizeCpuProfile({ nodes: [], samples: [] })).toEqual({ totalSamples: 0, selfByModule: [], selfByFunction: [] });
    });
});

describe('normalizeProfileUrl', () => {
    it('keeps the path from the last packages/ or node_modules/ segment, normalizing file:// and backslashes', () => {
        expect(normalizeProfileUrl('file:///C:/code/repo/packages/agent-run/src/x.ts')).toBe('packages/agent-run/src/x.ts');
        expect(normalizeProfileUrl('C:\\code\\repo\\packages\\a\\b.ts')).toBe('packages/a/b.ts');
        expect(normalizeProfileUrl('/r/node_modules/.pnpm/y@2/node_modules/y/lib.js')).toBe('node_modules/y/lib.js');
        expect(normalizeProfileUrl('node:internal/streams/readable')).toBe('node:internal/streams/readable');
        expect(normalizeProfileUrl('')).toBe('');
    });
});
