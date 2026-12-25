import { afterEach, describe, expect, it, vi } from 'vitest';
import { strayFolders } from './systemCopies.js';

const FILES = ['c.ts', 'a.ts', 'b.ts', 'd.ts'];

/** `folders` loose top-level folders beside `gits` repositories, every one holding the same files. */
function listing(folders: number, gits: number): { paths: string[]; gitRoots: string[]; hashes: Map<string, string> } {
    const gitRoots = Array.from({ length: gits }, (_, i) => `repo${gits - i}`);
    const roots = [...Array.from({ length: folders }, (_, i) => `copy${folders - i}`), ...gitRoots];
    const paths = roots.flatMap((root) => FILES.map((file) => `${root}/${file}`));
    return { paths, gitRoots, hashes: new Map(paths.map((p) => [p, p.slice(p.indexOf('/') + 1)])) };
}

describe('strayFolders', () => {
    afterEach(() => { vi.restoreAllMocks(); });

    it('regression: lists copies in path order, each with the first of equally good originals', () => {
        const { paths, gitRoots, hashes } = listing(3, 2);
        expect(strayFolders(paths, gitRoots, hashes)).toEqual([
            { path: 'copy1', original: 'repo1', similarity: 1 },
            { path: 'copy2', original: 'repo1', similarity: 1 },
            { path: 'copy3', original: 'repo1', similarity: 1 },
        ]);
    });

    it('regression: sorts every list once, however many folders are compared', () => {
        for (const folders of [10, 100, 1_000]) {
            const { paths, gitRoots, hashes } = listing(folders, 5);
            const sort = Array.prototype.sort;
            let sorted = 0;
            const spy = vi.spyOn(Array.prototype, 'sort').mockImplementation(function (this: unknown[], compare) {
                sorted += this.length;
                return sort.call(this, compare);
            });
            const found = strayFolders(paths, gitRoots, hashes);
            spy.mockRestore();
            expect(found).toHaveLength(folders);
            // The repositories twice (longest first, then by name), the folders once, every file once.
            expect(sorted).toBe(2 * gitRoots.length + folders + paths.length);
        }
    });
});
