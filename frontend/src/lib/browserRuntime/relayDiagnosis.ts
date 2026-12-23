/**
 * Why the preview relay did not start — said, instead of the runtime's bare "did not start".
 *
 * The runtime frames `relay.html` on the preview host and waits 15 s for it to report its
 * service worker registered (`@seanhogg/builderforce-webcontainers` `transport.js`,
 * `RELAY_TIMEOUT_MS`). When nothing arrives it says only "The preview relay at
 * https://preview.builderforce.ai did not start." — the ORIGIN, not the page it loaded, and
 * nothing about which step failed. That is how a Canvas run on 2026-12-23 read as "the preview
 * host is down" (`canvas_run_build_command`, twice, ~15 s each), while the host serves apps
 * only at a PATH (`https://preview.builderforce.ai/<path>`): its bare root answering nothing is
 * expected and proves nothing.
 *
 * So the failure is followed by one probe of the EXACT relay page the runtime framed, and the
 * error names the URL and the step: the page could not be fetched at all (the network, a
 * firewall or an extension — the request never got an answer), or the host answered (the probe is
 * `no-cors`, so a 404 or 5xx looks the same) and the page is missing or failing there, or its
 * service-worker handshake timed out.
 *
 * Supported preview hosts (the user's rule, 2026-12-23): the shared host at a path
 * (`https://preview.builderforce.ai/<path>`) and an application's own sibling host
 * (`https://<key>-preview.builderforce.ai`). A nested host (`<key>.preview.builderforce.ai`)
 * is not served, and neither is the bare root of the shared host.
 */

/** The relay page: a PATH on the shared preview host. */
export const DEFAULT_RELAY_URL = 'https://preview.builderforce.ai/__bfwc/relay.html';

/** The relay origin's apex label: `<key>-preview.<zone>` is a sibling, `<key>.preview.<zone>` is not supported. */
const PREVIEW_LABEL = 'preview';

/** How long the reachability probe may take before it counts as "no answer". */
export const RELAY_PROBE_TIMEOUT_MS = 8_000;

/**
 * The runtime's own wording for a relay that never reported ready. The package exports no error code or
 * class for it (`transport.js` throws a plain `Error`), so the wording is matched — and
 * `relayDiagnosis.packageWording.test.ts` reads it from the installed package, so a rewording fails a test.
 */
const DID_NOT_START = /preview relay at .* did not start/i;

/** Is `message` the runtime's "relay did not start" failure? */
export function isRelayDidNotStart(message: string): boolean {
  return DID_NOT_START.test(message);
}

/**
 * Is `relayUrl` a supported relay location: https, a page at a PATH (never the bare root), on a
 * host that is not nested under the preview label (`x.preview.builderforce.ai` is unsupported)?
 */
export function isSupportedRelayUrl(relayUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(relayUrl);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return false;
  if (url.pathname === '/' || url.pathname === '') return false;
  const labels = url.hostname.split('.');
  // `<anything>.preview.<zone>`: a label BEFORE the preview label is a nested host.
  return labels.indexOf(PREVIEW_LABEL) <= 0;
}

/** Refuse an unsupported relay location by name, before the runtime spends 15 s timing out on it. */
export function assertSupportedRelayUrl(relayUrl: string): void {
  if (!isSupportedRelayUrl(relayUrl)) {
    throw new Error(`The preview relay URL ${relayUrl} is not a supported form: it must be a page at a path on the preview host (https://preview.builderforce.ai/<path>), never the host's bare root or a nested <name>.preview.builderforce.ai host.`);
  }
}

/** Fetch the relay page once, bounded. Resolves to null when it answered, else the reason it did not. */
async function probeRelay(relayUrl: string, fetchFn: typeof fetch, timeoutMs: number): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // `no-cors`: the relay page is a document for a frame, not a CORS resource. The answer is opaque, so a
    // 404 or 5xx resolves here too: it proves only that the HOST answered, not that the page was served.
    await fetchFn(relayUrl, { mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: controller.signal });
    return null;
  } catch (error) {
    if (controller.signal.aborted) return `no answer within ${Math.round(timeoutMs / 1000)} s`;
    return error instanceof Error ? error.message : String(error);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The error to report for a runtime boot that failed. A relay that "did not start" is explained by
 * probing `relayUrl`; any other failure is returned as it is.
 */
export async function explainRelayFailure(error: unknown, relayUrl: string, fetchFn: typeof fetch = fetch, timeoutMs = RELAY_PROBE_TIMEOUT_MS): Promise<unknown> {
  const message = error instanceof Error ? error.message : String(error);
  if (!isRelayDidNotStart(message)) return error;
  const unreachable = await probeRelay(relayUrl, fetchFn, timeoutMs);
  const explained = unreachable === null
    ? `The preview host answered for ${relayUrl}, but the relay did not start: the relay page may be missing or failing there, or its service-worker handshake timed out. Retry once; if it repeats, this browser may be blocking service workers or third-party frames for the preview host.`
    : `The preview relay page ${relayUrl} could not be reached from this browser (${unreachable}). The request never got an answer — a network, firewall, VPN or extension is blocking the preview host; it is not a problem with the app.`;
  return new Error(explained, { cause: error });
}
