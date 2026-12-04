import { describe, expect, it, vi } from 'vitest';
import { CORE_TOOLS } from '../core-tools.js';
import type { ToolContext } from '../tool.js';
import { visualizerShowTool } from './visualizerTool.js';

const ctx = (caps: object): ToolContext => ({ caps }) as unknown as ToolContext;

describe('visualizer_show', () => {
    it('is registered behind its capability and validates the spec', async () => {
        expect(CORE_TOOLS).toContain(visualizerShowTool);
        expect(visualizerShowTool.requires).toEqual(['visualizer.view']);
        const show = vi.fn().mockResolvedValue({ drawn: 2, missing: [] });
        const caps = ctx({ visualizer: { show } });
        expect((await visualizerShowTool.execute({ title: 't', view: 'map' }, caps)).data).toEqual({ ok: true, drawn: 2, missing: [] });
        expect((await visualizerShowTool.execute({ title: 't' }, caps)).data.ok).toBe(false);
        expect(show).toHaveBeenCalledOnce();
        expect((await visualizerShowTool.execute({ title: 't', view: 'map' }, ctx({}))).data.ok).toBe(false);
    });
});
