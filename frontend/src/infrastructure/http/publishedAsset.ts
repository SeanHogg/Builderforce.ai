/**
 * THE ONE reader for a static asset this deploy publishes (a message catalog, a
 * blog body), on the server and on the client.
 *
 * On the deployed worker it reads through the `ASSETS` binding (`wrangler.toml`),
 * never through the network. The network route was a fetch from the worker to its
 * own public hostname with `cache: 'force-cache'` — and workerd rejects that cache
 * mode, so EVERY server read failed in production: every blog article threw
 * (2026-10-05, digest 10747649 on all posts) and every non-English catalog
 * silently degraded to English. The binding is the asset layer itself: no
 * self-subrequest, no hostname/route dependency, no cache-mode semantics.
 *
 * Elsewhere — the browser, `next dev`, tests — it is a plain fetch of
 * `${origin}${path}`. No `cache` mode: every published path is build-versioned
 * and marked immutable in `public/_headers`, so the HTTP cache already does it.
 *
 * @param path Root-relative asset path (query string allowed).
 * @param origin Absolute origin for the network fallback; `''` on the client.
 */
export async function fetchPublishedAsset(path: string, origin = '', signal?: AbortSignal): Promise<Response> {
  const assets = typeof window === 'undefined' ? await assetsBinding() : undefined;
  if (assets) return assets.fetch(new URL(path, origin || 'https://assets.invalid'), { signal });
  return fetch(`${origin}${path}`, { signal });
}

interface AssetsFetcher {
  fetch(input: URL, init?: RequestInit): Promise<Response>;
}

let reportedNoContext = false;
let reportedUnexpected = false;

/**
 * OpenNext's `getCloudflareContext` throws two messages when no request context exists (next dev
 * before `initOpenNextCloudflareForDev`, a prerender); both open "`getCloudflareContext` has been
 * called …". Anything else thrown here is a real fault.
 */
const NO_CONTEXT_MESSAGE = /`getCloudflareContext` has been called/;

/**
 * The `ASSETS` binding of the request being served, or undefined where there is no Cloudflare
 * request (the browser, `next dev`, tests, a prerender).
 *
 * Read through OpenNext's `getCloudflareContext`, imported on demand: the package entry also
 * holds the dev-only wrangler bootstrap, so it must never be reachable from the client bundle
 * (`LocaleProvider` → `loadCatalog` reaches this module from the browser; `next.config.js`
 * aliases the package to an empty module there). `getCloudflareContext` THROWS when no context
 * exists — the normal state under `next dev` — so that throw is the fall-back signal, reported
 * once at debug level rather than swallowed.
 */
async function assetsBinding(): Promise<AssetsFetcher | undefined> {
  try {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare');
    const binding = (getCloudflareContext().env as { ASSETS?: AssetsFetcher } | undefined)?.ASSETS;
    if (!binding) reportUnexpected(new Error('Cloudflare context has no ASSETS binding'));
    return binding;
  } catch (error) {
    if (error instanceof Error && NO_CONTEXT_MESSAGE.test(error.message)) {
      if (!reportedNoContext) {
        reportedNoContext = true;
        console.debug('[publishedAsset] no Cloudflare request context; reading published assets over the network.');
      }
    } else {
      reportUnexpected(error);
    }
    return undefined;
  }
}

/** A fault other than "no context": reported once per isolate at error level, then the network fallback runs. */
function reportUnexpected(error: unknown): void {
  if (reportedUnexpected) return;
  reportedUnexpected = true;
  console.error('[publishedAsset] could not resolve the ASSETS binding; falling back to the network.', error);
}
