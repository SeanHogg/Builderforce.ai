/**
 * Where Spawn's pages are. Paths, not the subdomain: `/spawn`
 * resolves on the apex, on `spawn.builderforce.ai` (whose root redirects here —
 * `lib/productHosts.ts`) and on localhost alike. The desktop download is not here:
 * Spawn ships inside Synapse, the one desktop app (`lib/desktop/desktopApi.ts`).
 */
export const SPAWN_ROUTE = '/spawn';
export const SPAWN_ACCOUNT_ROUTE = '/spawn/account';
