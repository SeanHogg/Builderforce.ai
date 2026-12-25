import { describe, expect, it } from 'vitest';
import { readCoverage } from './knowledge/codeCoverage.js';
import { walkKnowledgeTree } from './knowledge/knowledgeWalk.js';
import { walkSymbolFiles } from './symbolWalk.js';

/** A root of `folders` folders, each holding one file: every folder is queued at once. */
const names = (folders: number): string[] => Array.from({ length: folders }, (_, i) => `d${String(i).padStart(6, '0')}`);

/** Runs a walk and counts the elements `Array.prototype.shift` is called on. Not a `vi` spy: the spy itself calls `shift`. */
async function shifted(walk: () => Promise<void>): Promise<number> {
    const shift = Array.prototype.shift;
    let moved = 0;
    Array.prototype.shift = function (this: unknown[]) {
        moved += this.length;
        return shift.call(this);
    };
    try { await walk(); } finally { Array.prototype.shift = shift; }
    return moved;
}

describe('directory walks read a wide queue in order without moving it', () => {
    it.each([10, 100, 1_000])('regression: walkKnowledgeTree over %i folders', async (folders) => {
        const seen: string[] = [];
        const moved = await shifted(async () => {
            const port = { readDirectory: async (dir: string): Promise<Array<[string, 'file' | 'dir']>> => (dir ? [['a.ts', 'file']] : names(folders).map((n) => [n, 'dir'])) };
            for await (const batch of walkKnowledgeTree(port)) seen.push(...batch);
        });
        expect(seen).toEqual(names(folders).map((n) => `${n}/a.ts`));
        expect(moved).toBe(0);
    });

    it.each([10, 100, 1_000])('regression: readCoverage over %i folders', async (folders) => {
        const visited: string[] = [];
        const moved = await shifted(async () => {
            const readDirectory = async (dir: string): Promise<Array<[string, 'file' | 'dir']>> => {
                visited.push(dir);
                return dir === '/r' ? names(folders).map((n) => [n, 'dir']) : [];
            };
            const fs = { readDirectory } as unknown as Parameters<typeof readCoverage>[0]['fs'];
            await readCoverage({ rootPath: '/r', fs });
        });
        expect(visited).toEqual(['/r', ...names(folders).map((n) => `/r/${n}`)]);
        expect(moved).toBe(0);
    });

    it.each([10, 100, 1_000])('regression: walkSymbolFiles over %i folders', async (folders) => {
        const entry = (name: string, dir: boolean) => ({ name, isDirectory: () => dir, isFile: () => !dir });
        let paths: string[] = [];
        const moved = await shifted(async () => {
            const port = { readDirectory: async (dir: string) => (dir ? [entry('a.ts', false)] : names(folders).map((n) => entry(n, true))), isIgnored: () => false };
            ({ paths } = await walkSymbolFiles(port, new Set(), folders, new Set()));
        });
        expect(paths).toEqual(names(folders).map((n) => `${n}/a.ts`));
        expect(moved).toBe(0);
    });
});
