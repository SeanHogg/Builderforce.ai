/**
 * The Bfi embedder entry of brain-embedded, by name. The runtime imports it on first use and the build inlines it
 * (that package is not on npm), so the bundle and the tests both map this name to its source:
 * `scripts/bfiEmbedderSource.ts`. Dependency-free, because the build config reads it.
 */
export const BFI_EMBEDDER_MODULE = "@seanhogg/builderforce-brain-embedded/bfi";
