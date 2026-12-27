import { EMBEDDER_CHAIN, QWEN3_EMBEDDING, type EmbedderDeclaration } from '@seanhogg/builderforce-memory/knowledge';

/** Only these upgraded native hosts opt in. The browser and API keep memory's surface defaults. */
export function nativeEmbedderChain(): readonly EmbedderDeclaration[] {
    return [QWEN3_EMBEDDING, ...EMBEDDER_CHAIN.filter(link => link.id !== QWEN3_EMBEDDING.id)];
}

/** Supplied GGUFs use the general engine recipe and retain their own file identity. */
export function generalEmbedderLink(): EmbedderDeclaration {
    return EMBEDDER_CHAIN.find(link => link.id === 'bonsai')!;
}
