/**
 * `@builderforce/agent-tools/node-bfi-host` — the Node half of a host's native `bfi` engine
 * (`bfi-host/`): the addon resolver, the model file store and the embedding host. A root-level
 * file so the subpath resolves the same under every toolchain (the `exports` alias, and
 * `@builderforce/agent-tools/*` → `src/*` path maps). Node only: the Worker never imports it.
 */

export * from './bfi-host/index.js';
