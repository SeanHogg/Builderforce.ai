import { describe, expect, it, vi } from 'vitest';
import type { CapabilityProvider } from '../capabilities.js';
import { analysisKeyRoot, workspaceAnalysisKey } from './workspaceAnalysis.js';

/** A shell that fails the test if anything asks it for a thing: the digest key reads no git. */
const silentCaps = (): { caps: CapabilityProvider; run: ReturnType<typeof vi.fn> } => {
    const run = vi.fn(async () => ({ ok: false, exitCode: 1, stdout: '' }));
    return { caps: { capabilities: new Set(), shell: { run } } as unknown as CapabilityProvider, run };
};

describe('workspaceAnalysisKey with a tree digest (AE-G077 Phase 3)', () => {
    it('keys on the digest, reads no git, and is stable for the same digest and scope', async () => {
        const { caps, run } = silentCaps();
        const a = await workspaceAnalysisKey({ caps, rootId: 'r1', treeDigest: 'merkle-1' });
        expect(a).toEqual(expect.any(String));
        expect(await workspaceAnalysisKey({ caps, rootId: 'r1', treeDigest: 'merkle-1' })).toBe(a);
        expect(run).not.toHaveBeenCalled();
    });

    it('regression: moves with the digest (one file hash changed) and with the scope, so a changed tree is never served the old analysis', async () => {
        const { caps } = silentCaps();
        const base = await workspaceAnalysisKey({ caps, rootId: 'r1', treeDigest: 'merkle-1' });
        expect(await workspaceAnalysisKey({ caps, rootId: 'r1', treeDigest: 'merkle-2' })).not.toBe(base);
        expect(await workspaceAnalysisKey({ caps, rootId: 'r2', treeDigest: 'merkle-1' })).not.toBe(base);
        expect(await workspaceAnalysisKey({ caps, rootId: 'r1', treeDigest: 'merkle-1', path: 'sub' })).not.toBe(base);
    });

    it('names the root in the slot the per-root cache bound reads, and is not null for a root with no git', async () => {
        const { caps } = silentCaps();
        const key = await workspaceAnalysisKey({ caps, rootId: 'r1', treeDigest: 'merkle-1' });
        expect(key).not.toBeNull();
        expect(analysisKeyRoot(key!)).toBe('r1');
    });

    it('without a digest a root git cannot name has no key, as before', async () => {
        const { caps } = silentCaps();
        expect(await workspaceAnalysisKey({ caps, rootId: 'r1' })).toBeNull();
    });
});
