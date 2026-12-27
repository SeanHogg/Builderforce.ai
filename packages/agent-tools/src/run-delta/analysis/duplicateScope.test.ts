import { describe, expect, it } from 'vitest';
import { consolidationIntent } from '../intent/consolidationIntent.js';
import { duplicateScopes, isDuplicateCandidatePath, namedDirs } from './duplicateScope.js';

const MANIFESTS = ['package.json', 'packages/code/package.json', 'packages/code/fixtures/inner/package.json', 'api/package.json'];

describe('isDuplicateCandidatePath', () => {
    it('accepts JS and TS sources', () => {
        for (const p of ['a.ts', 'src/a.tsx', 'src/a.js', 'src/a.jsx', 'src/a.mjs', 'src/a.cjs', 'src/a.mts', 'src/a.cts']) expect(p && isDuplicateCandidatePath(p)).toBe(true);
    });

    it('rejects declarations, bundles, other languages and docs', () => {
        for (const p of ['src/a.d.ts', 'src/a.min.js', 'src/a.bundle.js', 'src/a.py', 'src/a.sh', 'README.md', 'src/a.json']) expect(isDuplicateCandidatePath(p)).toBe(false);
    });

    it('rejects dependency, build, generated and media directories at any depth, with either separator', () => {
        for (const p of [
            'node_modules/x/a.ts', 'packages/x/node_modules/y/a.js', 'dist/a.js', 'out/a.js', 'build/a.js', 'coverage/a.js', '.next/a.js',
            '.builderforce/a.ts', 'clients/vscode/media/a.js', 'clients/vscode/webview/a.js', 'packages\\x\\dist\\a.js',
        ]) expect(isDuplicateCandidatePath(p), p).toBe(false);
    });
});

describe('duplicateScopes', () => {
    it('is the nearest package directory of each changed file, sorted and deduped', () => {
        expect(duplicateScopes(['packages/code/src/a.ts', 'packages/code/src/b.ts', 'api/src/c.ts'], MANIFESTS)).toEqual(['api', 'packages/code']);
    });

    it('takes the NEAREST manifest, but drops an inner directory contained in another chosen one', () => {
        expect(duplicateScopes(['packages/code/fixtures/inner/a.ts'], MANIFESTS)).toEqual(['packages/code/fixtures/inner']);
        expect(duplicateScopes(['packages/code/fixtures/inner/a.ts', 'packages/code/src/a.ts'], MANIFESTS)).toEqual(['packages/code']);
    });

    it('regression: a file with no package manifest above it falls back to its top-level folder, never the whole repo', () => {
        expect(duplicateScopes(['scripts/tools/a.ts', 'scripts/b.mjs'], MANIFESTS)).toEqual(['scripts']);
        expect(duplicateScopes(['tools/a.ts'], [])).toEqual(['tools']);
    });

    it('is the whole tree only when a changed file itself sits at the root', () => {
        expect(duplicateScopes(['vite.config.ts'], MANIFESTS)).toEqual(['']);
    });

    it('ignores changed files that are not candidates', () => {
        expect(duplicateScopes(['packages/code/dist/a.js', 'README.md', 'packages/code/src/a.d.ts'], MANIFESTS)).toEqual([]);
    });
});

describe('namedDirs', () => {
    it('widens a consolidation to the packages of the files and folders the task names', () => {
        const intent = consolidationIntent('consolidate `formatDate` in packages/code/src/dates.ts and api/src/lib');
        expect(namedDirs(intent, MANIFESTS)).toEqual(['api', 'packages/code']);
    });

    it('names nothing for bare identifiers, bare file names, or a task that is not a consolidation', () => {
        expect(namedDirs(consolidationIntent('consolidate `formatDate` and dates.ts'), MANIFESTS)).toEqual([]);
        expect(namedDirs(consolidationIntent('fix packages/code/src/dates.ts'), MANIFESTS)).toEqual([]);
        expect(namedDirs(undefined, MANIFESTS)).toEqual([]);
    });
});
