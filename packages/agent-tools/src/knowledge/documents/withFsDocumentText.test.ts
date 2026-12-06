import { describe, expect, it } from 'vitest';
import type { DirectorySource } from '@seanhogg/builderforce-memory/knowledge';
import { withFsDocumentText } from './withFsDocumentText.js';

const source = (reads: string[]): DirectorySource => ({
    rootId: 'r', title: 't', list: async function* () { /* empty */ }, read: async (path: string) => { reads.push(path); return { id: path, text: 'plain', mediaType: 'text/plain' }; },
} as unknown as DirectorySource);

describe('withFsDocumentText', () => {
    it('passes a non-document path through to the inner source and never reads bytes', async () => {
        const reads: string[] = [];
        const files: string[] = [];
        const wrapped = withFsDocumentText(source(reads), { readFile: async (p) => { files.push(p); return new Uint8Array(); } }, 'C:\\work\\repo');
        await wrapped.read('src/a.ts');
        expect(reads).toEqual(['src/a.ts']);
        expect(files).toEqual([]);
    });

    it('reads a document path as bytes from the slash-joined root, not through the inner source', async () => {
        const reads: string[] = [];
        const files: string[] = [];
        const wrapped = withFsDocumentText(source(reads), { readFile: async (p) => { files.push(p); return new Uint8Array([1, 2, 3]); } }, 'C:\\work\\repo');
        await wrapped.read('docs/plan.docx').catch(() => undefined);
        expect(files).toEqual(['C:/work/repo/docs/plan.docx']);
        expect(reads).toEqual([]);
    });
});
