/** Historical builds took their native order directly from memory. Keep these
 * migration fixtures independent of the upgraded application's opt-in. */
import { vi } from 'vitest';

vi.mock('./nativeEmbedders.js', async original => {
    const actual = await original<typeof import('./nativeEmbedders.js')>();
    const { EMBEDDER_CHAIN } = await import('@seanhogg/builderforce-memory/knowledge');
    return { ...actual, nativeEmbedderChain: () => EMBEDDER_CHAIN };
});
