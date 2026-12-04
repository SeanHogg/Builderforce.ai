import { describe, expect, it, vi } from 'vitest';
import { CORE_TOOLS } from '../../core-tools.js';
import type { ToolContext } from '../../tool.js';
import { codeDossierTool } from './dossierTool.js';

const ctx = (caps: object): ToolContext => ({ caps }) as unknown as ToolContext;

describe('code_dossier', () => {
    it('is registered behind its capability', () => {
        expect(CORE_TOOLS).toContain(codeDossierTool);
        expect(codeDossierTool.requires).toEqual(['knowledge.dossier']);
    });

    it('passes only valid arguments and reports failures to the model', async () => {
        const dossier = vi.fn().mockResolvedValueOnce({ version: 1 }).mockRejectedValueOnce(new Error('review first'));
        const caps = ctx({ dossier: { dossier } });
        expect((await codeDossierTool.execute({ scope: ' a.ts ', facets: ['who', 'zzz'] }, caps)).data).toEqual({ ok: true, dossier: { version: 1 } });
        expect(dossier).toHaveBeenCalledWith({ scope: 'a.ts', facets: ['who'] });
        expect((await codeDossierTool.execute({}, caps)).data).toEqual({ ok: false, error: 'review first' });
        expect((await codeDossierTool.execute({ scope: 'a'.repeat(513) }, caps)).data.ok).toBe(false);
        expect((await codeDossierTool.execute({}, ctx({}))).data.ok).toBe(false);
    });
});
