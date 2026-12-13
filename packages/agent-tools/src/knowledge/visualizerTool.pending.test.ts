import { describe, expect, it, vi } from 'vitest';
import type { ToolContext } from '../tool.js';
import { visualizerShowTool } from './visualizerTool.js';

const ctx = (caps: object): ToolContext => ({ caps }) as unknown as ToolContext;

describe('visualizer_show pending refs', () => {
    it('regression: returns the refs the view could not confirm are lit, beside drawn and missing', async () => {
        const show = vi.fn().mockResolvedValue({ drawn: 1, missing: [], pending: ['src:ws::deep/file.ts'] });
        const result = await visualizerShowTool.execute({ title: 't', view: 'map' }, ctx({ visualizer: { show } }));
        expect(result.data).toEqual({ ok: true, drawn: 1, missing: [], pending: ['src:ws::deep/file.ts'] });
    });
});
