/** A model file that cannot give vectors, and what the engine says besides them: refusals, wasm vectors, cut texts. */
import { describe, expect, it, vi } from 'vitest';
import { bonsaiEmbedderSource, bonsaiPort, type BfiEmbedResult } from './bonsaiEmbedder.js';
import { isFileRefusal } from './embeddingRefused.js';
import { HOST_EMBEDDER_REBUILT } from './hostEmbedder.js';
import { createHostKnowledgeIndex } from './hostIndex.js';
import { knowledgeIndexPath } from './persistence.js';
import { BONSAI_LINK, QWEN_LINK, fingerprintOf, recipeOf } from './qwenLink.test-util.js';
import { bucketEmbedder, fileGraph, manualIdle, memoryFiles, type MemoryFiles } from './testkit.test-util.js';
import type { WarmEmbedderSource } from './contract.js';

/** What the native engine's `embed()` rejects with: a plain Error without a `code`. */
const REFUSAL = 'embedding_refused: this file names end token 151645, and qwen3-embedding-0.6b is embedded with end token 151643';
const FILE = knowledgeIndexPath('/ws', 'repo');

/** An engine over the bucket vectors; `refuse` makes it refuse its file, `extra` is added to its answers. */
function engine(revision = 'r1') {
    const base = bucketEmbedder('b', 16);
    const e = {
        refuse: false, extra: {} as Partial<BfiEmbedResult> | ((texts: readonly string[]) => Partial<BfiEmbedResult>),
        embed: vi.fn(async (texts: readonly string[]): Promise<BfiEmbedResult> => {
            if (e.refuse) throw new Error(REFUSAL);
            return { vectors: await base.embed([...texts]), dimensions: 16, ...recipeOf(revision), ...(typeof e.extra === 'function' ? e.extra(texts) : e.extra) };
        }),
    };
    return e;
}

/** A source over `e`, already loaded unless the load is refused. */
async function sourceOf(e: ReturnType<typeof engine>, report = vi.fn()) {
    const idle = manualIdle();
    const file = { stamp: 'model.gguf@1' };
    const source = bonsaiEmbedderSource({ engine: e, link: BONSAI_LINK, stamp: () => file.stamp, idle, report });
    source.warm();
    await idle.run();
    return { source, idle, file, report };
}

function indexOver(source: WarmEmbedderSource, files: MemoryFiles) {
    const notices: string[] = [];
    const errors: unknown[] = [];
    const idle = manualIdle();
    const index = createHostKnowledgeIndex({
        rootId: 'repo', path: FILE, files, idle, pause: async () => {},
        embedder: async () => (source.warm() ? source.port() : undefined),
        onError: (e) => errors.push(e), notice: (e) => notices.push(e.message),
    });
    return { index, idle, notices, errors };
}

describe('a refused model file', () => {
    it('regression: is known by the code before the first colon, whatever follows it', () => {
        expect(isFileRefusal(new Error(REFUSAL))).toBe(true);
        expect(isFileRefusal(new Error('embedding_refused: other words'))).toBe(true);
        expect(isFileRefusal(new Error(REFUSAL.replace('embedding_refused: ', '')))).toBe(false);
        expect(isFileRefusal(new Error(`bfi embed: ${REFUSAL}`))).toBe(false);
        expect(isFileRefusal(new Error('embedding_refused_later: x'))).toBe(false);
    });

    it('regression: refused at the load: cold, told once with what it means, and not asked again for the same file', async () => {
        const e = engine();
        e.refuse = true;
        const { source, idle, file, report } = await sourceOf(e);
        expect(source.warm()).toBe(false);
        await idle.run();
        expect(e.embed).toHaveBeenCalledTimes(1);
        expect(report).toHaveBeenCalledTimes(1);
        expect(String(report.mock.calls[0]![0])).toMatch(/embedding_refused: .*exact \+ lexical only/);
        e.refuse = false;
        file.stamp = 'model.gguf@2';
        source.warm();
        await idle.run();
        expect(source.warm()).toBe(true);
    });

    it('regression: refused later: one question, one report, and every search still answers', async () => {
        const e = engine();
        const { source, report } = await sourceOf(e);
        const files = memoryFiles();
        const { index, errors } = indexOver(source, files);
        await index.upsertGraph(fileGraph('repo', 20));
        await index.flush();
        const before = Buffer.from(files.store.get(FILE)!).toString('base64');
        expect((await index.recall('file7.ts')).tiers).toContain('dense');
        e.refuse = true;
        e.embed.mockClear();
        const recall = await index.recall('file7.ts');
        expect(recall.tiers).toEqual(['exact', 'lexical']);
        expect(recall.hits[0]!.id).toContain('file7.ts');
        await index.search('file8.ts');
        expect(e.embed).toHaveBeenCalledTimes(1);
        expect(report).toHaveBeenCalledTimes(1);
        await index.flush();
        expect(Buffer.from(files.store.get(FILE)!).toString('base64')).toBe(before);
        expect(errors).toEqual([]);
    });

    it('regression: refused during a write: the cards land without vectors, after one question', async () => {
        const e = engine();
        const { source } = await sourceOf(e);
        const { index } = indexOver(source, memoryFiles());
        await index.upsertGraph(fileGraph('repo', 5));
        e.refuse = true;
        e.embed.mockClear();
        await index.upsertGraph(fileGraph('repo', 30, 100));
        await index.similar(['fact:claim:x'], new Map([['fact:claim:x', 'Rent is due.']]));
        expect(await index.size()).toBe(36);
        expect(e.embed).toHaveBeenCalledTimes(1);
        expect((await index.recall('file120.ts')).hits.length).toBeGreaterThan(0);
    });

    it('regression: refused while a new claim is compared: the comparison answers without vectors', async () => {
        const e = engine();
        const { source } = await sourceOf(e);
        const { index } = indexOver(source, memoryFiles());
        await index.upsertGraph(fileGraph('repo', 5));
        await index.flush();
        e.refuse = true;
        await expect(index.similar(['fact:claim:x'], new Map([['fact:claim:x', 'Rent is due.']]))).resolves.toBeInstanceOf(Array);
        expect(await index.size()).toBe(6);
    });
});

describe('vectors of the wasm engine', () => {
    it.each([[BONSAI_LINK, 'r1'], [QWEN_LINK, 'r3']] as const)('regression: get no label, so an index the native engine made never holds them (%#)', async (link, revision) => {
        const e = engine(revision);
        e.extra = { wasm: true };
        await expect(bonsaiPort(e, link)).rejects.toThrow(/wasm engine's vectors/);
        e.extra = {};
        const port = await bonsaiPort(e, link);
        expect(port.fingerprint).toBe(fingerprintOf(link, revision));
        // Nor do they enter by an engine that changed under the port.
        e.extra = { wasm: true };
        await expect(port.embed(['a'])).rejects.toThrow(/wasm engine's vectors/);
    });
});

describe('texts longer than the model reads', () => {
    const rebuiltWith = async (cutTokens?: (texts: readonly string[]) => number[]) => {
        const files = memoryFiles();
        const first = indexOver((await sourceOf(engine('r1'))).source, files);
        await first.index.upsertGraph(fileGraph('repo', 10));
        await first.index.flush();
        const e = engine('r2');
        if (cutTokens) e.extra = (texts) => ({ cutTokens: cutTokens(texts) });
        const next = indexOver((await sourceOf(e)).source, files);
        await next.index.size();
        await next.index.flush();
        return next.notices.filter((n) => n.startsWith(HOST_EMBEDDER_REBUILT));
    };

    it('regression: the notice of a rebuild says how many cards were cut', async () => {
        const [notice] = await rebuiltWith((texts) => texts.map((t) => (/file[12]\.ts/.test(t) ? 40 : 0)));
        expect(notice).toMatch(/; 2 card\(s\) are longer than the model reads/);
        expect(notice).not.toMatch(/not known/);
    });

    it('regression: an engine that does not say is unknown, not "none"', async () => {
        expect((await rebuiltWith())[0]).toMatch(/for 10 card\(s\) it is not known whether their text was cut/);
        expect((await rebuiltWith((texts) => texts.map(() => 0)))[0]).toMatch(/uses their vectors again$/);
    });

    it('the port passes the counts on, and nothing where the engine gave none', async () => {
        const e = engine('r3');
        const port = await bonsaiPort(e, QWEN_LINK);
        expect(port.fingerprint).toBe(fingerprintOf(QWEN_LINK, 'r3'));
        expect('cutTokens' in await port.embedCounted!(['a'])).toBe(false);
        e.extra = { cutTokens: [7] };
        expect((await port.embedCounted!(['a'])).cutTokens).toEqual([7]);
    });
});
