import { describe, expect, it, vi } from 'vitest';
import type { WarmEmbedderSource } from './contract.js';
import { EMBEDDER_ORDER, idleLoadedEmbedder, resolveWarmEmbedder } from './embedderChain.js';
import { bucketEmbedder, manualIdle } from './testkit.test-util.js';

// The chain's links are the declared ones (`EMBEDDER_CHAIN`): the default first, then the failover.
const DEFAULT = 'qwen3-embedding';
const FAILOVER = 'cloud-failover';

const source = (id: WarmEmbedderSource['id'], warm: boolean, port = bucketEmbedder(id)): WarmEmbedderSource & { port: ReturnType<typeof vi.fn> } => ({
    id,
    warm: () => warm,
    port: vi.fn(() => port),
});

describe('embedder chain — order', () => {
    it('is the declared chain, whatever order the host offers its sources in', async () => {
        expect(EMBEDDER_ORDER).toEqual([DEFAULT, 'bonsai', FAILOVER]);
        const first = bucketEmbedder(DEFAULT);
        const second = bucketEmbedder(FAILOVER);
        expect(await resolveWarmEmbedder([source(FAILOVER, true, second), source(DEFAULT, true, first)])).toBe(first);
        expect(await resolveWarmEmbedder([source(FAILOVER, true, second), source(DEFAULT, false, first)])).toBe(second);
    });

    it('regression: a source the declaration does not name is never preferred over a declared one', async () => {
        const declared = bucketEmbedder(DEFAULT);
        const stray = bucketEmbedder('stray');
        expect(await resolveWarmEmbedder([source('stray', true, stray), source(DEFAULT, true, declared)])).toBe(declared);
        expect(await resolveWarmEmbedder([source('stray', true, stray)])).toBe(stray);
    });
});

describe('embedder chain — warm only', () => {
    it('never asks a cold source for its port, and none warm ⇒ no embedder', async () => {
        const cold = source(FAILOVER, false);
        expect(await resolveWarmEmbedder([cold])).toBeUndefined();
        expect(cold.port).not.toHaveBeenCalled();
    });

    it('skips a source that went cold between warm() and port()', async () => {
        const gone: WarmEmbedderSource = { id: DEFAULT, warm: () => true, port: () => undefined };
        const next = bucketEmbedder(FAILOVER);
        expect(await resolveWarmEmbedder([gone, source(FAILOVER, true, next)])).toBe(next);
    });

    it('an on-disk model reads cold until an idle pass has loaded it — the request never waits', async () => {
        const sched = manualIdle();
        const port = bucketEmbedder('bonsai-cpu');
        const load = vi.fn(async () => port);
        const ev = idleLoadedEmbedder({ id: DEFAULT, stamp: () => '/m.gguf@1', load, idle: sched });
        expect(ev.warm()).toBe(false);
        expect(load).not.toHaveBeenCalled();
        expect(sched.pending()).toBe(true);
        expect(ev.warm()).toBe(false);
        expect(sched.pending()).toBe(true);
        await sched.run();
        expect(load).toHaveBeenCalledTimes(1);
        expect(ev.warm()).toBe(true);
        expect(await resolveWarmEmbedder([ev])).toBe(port);
    });

    it('no model on disk ⇒ never warm, nothing scheduled', () => {
        const sched = manualIdle();
        const ev = idleLoadedEmbedder({ id: DEFAULT, stamp: () => undefined, load: async () => bucketEmbedder(), idle: sched });
        expect(ev.warm()).toBe(false);
        expect(sched.pending()).toBe(false);
    });

    it('a failed load is not retried until the model on disk changes', async () => {
        const sched = manualIdle();
        let stamp = '/m.gguf@1';
        const load = vi.fn(async (s: string) => (s.endsWith('@1') ? undefined : bucketEmbedder(`bonsai:${s}`)));
        const ev = idleLoadedEmbedder({ id: DEFAULT, stamp: () => stamp, load, idle: sched });
        ev.warm();
        await sched.run();
        expect(ev.warm()).toBe(false);
        expect(sched.pending()).toBe(false);
        stamp = '/m.gguf@2';
        ev.warm();
        await sched.run();
        expect(ev.warm()).toBe(true);
        expect(load).toHaveBeenCalledTimes(2);
    });

    it('regression: a load that THROWS is reported, and the source stays cold for that stamp', async () => {
        const sched = manualIdle();
        const report = vi.fn();
        const boom = new Error('no addon');
        const load = vi.fn(async () => { throw boom; });
        const ev = idleLoadedEmbedder({ id: DEFAULT, stamp: () => '/m.gguf@1', load, idle: sched, report });
        ev.warm();
        await sched.run();
        expect(report).toHaveBeenCalledWith(boom);
        expect(ev.warm()).toBe(false);
        expect(sched.pending()).toBe(false);
    });
});

describe('embedder chain — fingerprint', () => {
    it('a new model file drops the loaded port — its vectors are another fingerprint', async () => {
        const sched = manualIdle();
        let stamp = '/m.gguf@1';
        const ev = idleLoadedEmbedder({
            id: DEFAULT,
            stamp: () => stamp,
            load: async (s) => bucketEmbedder(`bonsai-cpu:${s}`),
            idle: sched,
        });
        ev.warm();
        await sched.run();
        expect((await resolveWarmEmbedder([ev]))?.fingerprint).toBe('bonsai-cpu:/m.gguf@1');
        stamp = '/m.gguf@2';
        expect(ev.warm()).toBe(false);
        await sched.run();
        expect((await resolveWarmEmbedder([ev]))?.fingerprint).toBe('bonsai-cpu:/m.gguf@2');
    });
});
