/**
 * The Security Shield half of the page runtime's options (make.md › PRD 31 §4 W10) — what
 * `startPreviewRuntime` is told about origins, egress, policies and telemetry, in one place.
 *
 * - Origins (control 1). Every application runs on its own `https://<key>-preview.builderforce.ai`
 *   (`previewOriginTemplate`); the key is the package's `previewOriginKey(runtime id, application
 *   id)`. One label under the zone, so the existing `*.builderforce.ai` wildcard and Universal SSL
 *   certificate cover it. `NEXT_PUBLIC_PREVIEW_PER_APP_ORIGINS=false` turns it off: applications
 *   then share the relay's origin under the package's NAMED opt-out, `sharedPreviewOrigin:
 *   'unprotected'` — explicit, and logged once by the runtime. The API's twin flag is
 *   `PREVIEW_PER_APP_ORIGINS`.
 * - Egress (control 6). `previewEgress` is the app's declared external APIs: none yet, because
 *   nothing declares them (ROADMAP.md › W10 gap); the runtime adds its own package CDN.
 *   `workerPolicy` reads the signed policy minted before the app started (`previewWorkerPolicies`).
 * - Code scanning. `security.scanner` binds the runtime's `CodeScanner` port to `@builderforce/agent-tools/code-shield`.
 * - Telemetry. CSP violations go to the API's `/api/runtime/csp-report`; shield events that
 *   stopped something go to the API through {@link createShieldSink}.
 */
import type { PreviewOriginOption } from '@seanhogg/builderforce-webcontainers';
import { API_ORIGIN, PRODUCTION_API_ORIGIN } from '@/lib/apiOrigin';
import { prepareWorkerPolicy, workerPolicyFor } from './previewWorkerPolicies';
import { createWorkerCodeScanner } from './codeScanner';
import { createShieldSink } from './shieldSink';

/** Per-application preview origins: on unless the build sets `NEXT_PUBLIC_PREVIEW_PER_APP_ORIGINS=false`. */
export const PER_APP_PREVIEW_ORIGINS = process.env.NEXT_PUBLIC_PREVIEW_PER_APP_ORIGINS !== 'false';

/**
 * Each application's own origin: `<key>-<relay host>` (`<key>-preview.builderforce.ai`), a SIBLING
 * of the relay's host — one label under the zone, so a single-level wildcard certificate covers it.
 * `{key}` is the runtime's `previewOriginKey`.
 */
export function previewOriginTemplateOf(relayUrl: string): string {
  return `https://{key}-${new URL(relayUrl).host}`;
}

/**
 * Where browsers report CSP violations of preview responses: the API's endpoint, absolute.
 * The API serves `sw.js` only with a report URL it knows, and the runtime drops one that is
 * not https — so a local API (`http://localhost:8787`) reports to production instead.
 */
export function cspReportUrlFor(apiOrigin: string): string {
  return `${apiOrigin.startsWith('https://') ? apiOrigin : PRODUCTION_API_ORIGIN}/api/runtime/csp-report`;
}
export const CSP_REPORT_URL = cspReportUrlFor(API_ORIGIN);

/**
 * Stable, relay-compatible runtime IDs for server and browser-held workspaces.
 * Reserve the hash prefix so a literal workspace name cannot impersonate a hash.
 */
export async function previewRuntimeIdOf(projectId: string | undefined): Promise<string> {
  if (!projectId) return 'workspace';
  if (/^[A-Za-z0-9_-]{1,64}$/.test(projectId) && !projectId.startsWith('local_')) return projectId;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(projectId)));
  const encoded = btoa(String.fromCharCode(...hash)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return 'local_' + encoded;
}

/** The package's `previewOriginTemplate`, passed in so this module stays free of the runtime's bundle. */
type OriginTemplate = (template: string) => PreviewOriginOption;

/**
 * Mint `applicationId`'s worker egress policy before it starts, on the origin the runtime
 * (booted as `runtimeId`) will open for it — `keyOf` is the package's `previewOriginKey`.
 * Per-application origins only: on the shared origin a policy has no origin to bind to.
 */
export async function prepareApplicationPolicy(
  projectId: string,
  applicationId: string,
  runtimeId: string | null,
  keyOf: (runtimeId: string, applicationId: string) => string,
): Promise<void> {
  if (!PER_APP_PREVIEW_ORIGINS || !runtimeId) return;
  await prepareWorkerPolicy(projectId, applicationId, keyOf(runtimeId, applicationId));
}

/**
 * The shield options for a runtime whose relay is `relayUrl`. `currentProjectId` names the project
 * the page runs now: a workspace event (no application) is filed under it.
 */
export function previewShieldOptions(relayUrl: string, currentProjectId: () => string | null, previewOriginTemplate: OriginTemplate) {
  const origins = PER_APP_PREVIEW_ORIGINS
    ? { previewOrigin: previewOriginTemplate(previewOriginTemplateOf(relayUrl)) }
    : { sharedPreviewOrigin: 'unprotected' as const };
  return {
    ...origins,
    cspReportUrl: CSP_REPORT_URL,
    previewEgress: [] as readonly string[],
    workerPolicy: (applicationId: string) => workerPolicyFor(applicationId),
    // The scanner is the Shield's code scanning (installs, writes, spawns), run in a Worker (`codeScan.worker.ts`).
    security: { sink: createShieldSink({ projectId: currentProjectId }), scanner: createWorkerCodeScanner() },
  };
}
