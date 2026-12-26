/**
 * G27 — the web host's boot-time network-denial self-check (ticket #6379,
 * the web twin of the VSIX's `clients/vscode/src/platform/networkDenialSelfCheck.ts`,
 * commit 518dc8a26): the shared `checkNetworkDenial` bound to the page's guard.
 *
 * `deniedNetworkAcceptance.test.ts` proves the denial from a test-owned
 * boundary (a stubbed `fetch`, an explicit `webPlatformFetch` call made by
 * the test). That never runs on a real page. This module is the composition
 * step: `bootWebPlatformPolicy` runs it AFTER the derived snapshot is applied,
 * so the refused probe goes through the REAL guarded transport —
 * `webPlatformFetch`, the same `createGuardedPlatformFetch` closure the
 * local-first sync surface uses — never a separately constructed guard.
 * It runs once, at page boot (production bundles only).
 *
 * On the web the guard governs platform traffic only, and the layout head
 * script passes a third-party URL straight to the native fetch, so only a
 * PlatformAccessDenied on the non-platform probe proves the gate over-reached.
 * Unlike the VSIX there is no async policy resolution to await —
 * `bootWebPlatformPolicy` applies the snapshot synchronously before this
 * runs, and the skip reads that live snapshot.
 *
 * The durable denied-host proof (one local record, reopened, replayed
 * locally) stays the node/test path in `./bootWebHost`; this is the
 * production page's activation-time acceptance, like the VSIX's.
 */
import { checkNetworkDenial, type NetworkDenialOutcome, type NetworkDenialSelfCheckReport } from '@builderforce/local-first';
import { API_ORIGIN } from '../apiOrigin';
import { ApiTransportError, fetchWithTransportReport } from '../errors/transportFailure';

/** Default probe URLs — overridable in tests. */
export const SELF_CHECK_PUSH_URL = `${API_ORIGIN}/api/sync/v1/push`;
/**
 * The non-platform control probe: this site's own `/health` route. Same-origin and not the
 * platform API origin, so it takes the page's real non-platform fetch path without a cross-origin
 * request — it was `https://example.com/health`, which put a CORS error in every visitor's
 * console on every boot and sent each visitor's IP to a third party.
 */
export function selfCheckProbeUrl(): string {
  return new URL('/health', window.location.origin).toString();
}

function logOutcome(line: string, outcome: NetworkDenialOutcome): void {
  if (outcome === 'pass') console.info(line);
  else if (outcome === 'skipped') console.warn(line);
  else console.error(line);
}

/**
 * Run the self-check against the REAL guarded fetch installed by
 * `./platformPolicy`. Every outcome is a report and a console line.
 */
export async function runWebNetworkDenialSelfCheck(
  urls: { pushUrl?: string; probeUrl?: string } = {},
): Promise<NetworkDenialSelfCheckReport> {
  const pushUrl = urls.pushUrl ?? SELF_CHECK_PUSH_URL;
  const probeUrl = urls.probeUrl ?? selfCheckProbeUrl();
  // Loaded here, not at the top: `./platformPolicy` boots this check, and a static import
  // back would be a module-evaluation cycle (the architecture guard's no-cycles rule).
  const { webPlatformFetch, webPlatformPolicy, webPlatformRequestAccount } = await import('./platformPolicy');

  return checkNetworkDenial({
    label: 'BuilderForce web network-denial self-check',
    pushUrl,
    probeUrl,
    permitted: () => (webPlatformPolicy().allows('synchronize')
      ? 'the applied policy currently permits synchronize — nothing to deny'
      : null),
    push: (url, init) => webPlatformFetch(url, init),
    // The sanctioned transport; silent, since a probe failing for ordinary network reasons is no incident.
    probe: (url) => fetchWithTransportReport(url, undefined, { silent: true }),
    // The transport wraps a rejection; the guard's own refusal is its cause.
    causeOf: (error) => (error instanceof ApiTransportError ? error.cause : error),
    account: () => webPlatformRequestAccount(),
    passReason: 'platform request refused before the network; non-platform probe not refused',
    log: logOutcome,
  });
}

let bootRun: Promise<NetworkDenialSelfCheckReport> | null = null;

/**
 * The boot's call site — runs the check at most once per page. The runner
 * never rejects; the boot still attaches a catch so a regression in THIS
 * module surfaces loudly on the console instead of as an unhandled rejection.
 */
export function runWebNetworkDenialSelfCheckOnce(): Promise<NetworkDenialSelfCheckReport> {
  bootRun ??= runWebNetworkDenialSelfCheck();
  return bootRun;
}

/** The in-flight/completed boot run — null before the first boot. For tests and diagnostics. */
export function webNetworkDenialSelfCheckLastRun(): Promise<NetworkDenialSelfCheckReport> | null {
  return bootRun;
}

/** Test hook: re-arm the once-per-page runner. */
export function resetWebNetworkDenialSelfCheckForTests(): void {
  bootRun = null;
}
