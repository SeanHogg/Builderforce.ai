/**
 * Where the build puts the native `bfi` engine addons (and the `@seanhogg/bfi-node` loader),
 * under the package's `dist/`: written by `scripts/copy-bfi-node-addons.ts`, read by
 * `knowledge/index/onPremEmbedder.ts`. Its own module so the build script imports one constant,
 * not the runtime's dependency graph.
 */
export const BFI_NODE_DIST_DIR = "bfi-node";
