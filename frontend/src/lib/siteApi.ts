/**
 * Site hosting client — publish a built app to <sub>.builderforce.ai, preview it live,
 * and roll a site back to an earlier release. Split out of `api.ts`, which keeps the
 * projects / files / datasets / agents calls; both share the IDE route prefix.
 */

import { apiRequest, ApiRequestError } from './apiClient';
import { isPlanLimitError } from './planLimitError';
import { IDE } from './api';

// ---------------------------------------------------------------------------
// IDE: Subdomain hosting (publish a Designer build to <sub>.builderforce.ai)
// ---------------------------------------------------------------------------

export interface SiteInfo {
  subdomain: string;
  mode: string;
  status: string;
  versionToken: string;
  assetCount: number;
  /** A real number: the route reads the int8 as text and coerces once, so no
   *  consumer has to know the column is a bigint. */
  totalBytes: number;
  publishedAt: string | null;
  url: string;
  pathUrl: string;
}

export interface SitePublishResult {
  subdomain: string;
  versionToken: string;
  assetCount: number;
  totalBytes: number;
  url: string;
  pathUrl: string;
}

/** Current published-site record for a project (or null if never published). */
export async function fetchSite(projectId: number | string): Promise<SiteInfo | null> {
  const res = await apiRequest<{ site: SiteInfo | null }>(`${IDE}/projects/${projectId}/site`);
  return res?.site ?? null;
}

export interface LivePreviewService {
  id: string;
  label: string;
  url: string;
}

export interface LivePreviewLink {
  url: string;
  expiresInSeconds: number;
  /** `starting` = the dev server is booting; the link works as soon as it answers. */
  status: 'live' | 'starting';
  /** Extra processes (API, Expo) when a run boots more than one service. */
  services?: LivePreviewService[];
}

/**
 * The LIVE preview link for a project, or null when there isn't one.
 *
 * A live preview is a dev server running inside the project's cloud-run container,
 * exposed through the signed preview ingress — it reflects the work in progress, where a
 * published build reflects the last publish. Null covers every "not right now" (the
 * feature is off for this deployment, the plan doesn't include it, no run is holding a
 * preview, the container died), because the caller's fallback is the same in all of
 * them: show the published build instead.
 *
 * Rethrows {@link PlanLimitError} so a panel can render an upgrade gate; every other
 * miss (no run, 404, 429) is `null`.
 */
export async function loadLivePreview(opts: {
  projectId?: number | string;
  executionId?: number | null;
}): Promise<LivePreviewLink | null> {
  const path = opts.executionId != null
    ? `/api/runtime/executions/${opts.executionId}/preview-url`
    : `/api/runtime/projects/${opts.projectId}/preview-url`;
  if (opts.executionId == null && (opts.projectId == null || opts.projectId === '')) return null;
  try {
    const res = await apiRequest<{
      available?: boolean;
      url?: string;
      expiresInSeconds?: number;
      status?: 'live' | 'starting';
      services?: LivePreviewService[];
    }>(path, { expectedErrors: [404, 429] });
    if (!res?.available || !res.url) return null;
    return {
      url: res.url,
      expiresInSeconds: res.expiresInSeconds ?? 0,
      status: res.status ?? 'live',
      services: res.services,
    };
  } catch (e) {
    if (isPlanLimitError(e)) throw e;
    return null;
  }
}

/** Same as {@link loadLivePreview} but swallows a 402 — the published-build fallback. */
export async function fetchLivePreviewUrl(projectId: number | string): Promise<LivePreviewLink | null> {
  try {
    return await loadLivePreview({ projectId });
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Deploy targets — which deploy paths are usable for a project right now
// ---------------------------------------------------------------------------

/** Server-side deploy target ids (api/src/application/deploy/deployTargets.ts). */
export type DeployTargetId = 'static-r2' | 'github-actions' | 'cloudflare-workers';

/** Every decline code the server can send — the one source for the type and its copy keys. */
export const DEPLOY_DECLINE_CODES = ['storageNotConfigured', 'noRepoBound', 'repoNotGithub'] as const;
export type DeployDeclineCode = (typeof DEPLOY_DECLINE_CODES)[number];

export type DeployTargetAvailability =
  | { id: DeployTargetId; available: true }
  | { id: DeployTargetId; available: false; reason: DeployDeclineCode };

/** Localization key (under the `ide` namespace) for a decline code. */
export const deployDeclineKey = (reason: DeployDeclineCode) => `deployTargets.reason.${reason}` as const;

export async function getDeployTargets(projectId: number | string): Promise<DeployTargetAvailability[]> {
  const res = await apiRequest<{ targets: DeployTargetAvailability[] }>(`${IDE}/projects/${projectId}/deploy-targets`);
  return res?.targets ?? [];
}

type SiteAssets = Array<{ path: string; data: Uint8Array }>;

/**
 * POST a built site to the publish endpoint — the ONE multipart builder behind
 * {@link publishSite} and {@link publishSitePreview}. One part per file, the part
 * name being the dist-relative path, plus the endpoint's own `fields`.
 * apiRequest leaves Content-Type unset for FormData so the multipart boundary
 * survives — no header surgery needed.
 */
function postSiteAssets<T>(projectId: number | string, assets: SiteAssets, fields: Record<string, string>): Promise<T> {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  for (const { path, data } of assets) {
    form.append(path, new Blob([data as BlobPart]), path);
  }
  return apiRequest<T>(`${IDE}/projects/${projectId}/publish`, { method: 'POST', body: form });
}

/**
 * Publish a built static site. `assets` are the files under the build's `dist/`
 * root (path is dist-relative). Sent as multipart/form-data — one part per file,
 * the part name being the relative path — plus an optional `subdomain` field.
 * Always targets the auth API (the publish endpoint lives in ideRoutes).
 */
export async function publishSite(
  projectId: number | string,
  assets: SiteAssets,
  subdomain?: string,
): Promise<SitePublishResult> {
  const result = await postSiteAssets<SitePublishResult>(projectId, assets, subdomain ? { subdomain } : {});
  // Loaded on demand: `api.ts` sits in the root layout's static closure, and the
  // publish signal is only needed by the few surfaces that publish. The listeners
  // import the same module, so the import resolves to the instance they subscribed on.
  void import('./sitePublishEvents').then(({ notifySitePublished }) => notifySitePublished(Number(projectId), result));
  return result;
}

/** What a preview publish answers (`publishPreviewRelease`): a release beside the live one. */
export interface SitePreviewResult {
  /** The preview release's key — what `replayApi.previewUrl` turns into a short-lived link. */
  versionToken: string;
  /** The release still serving live. */
  liveVersionToken: string;
  assetCount: number;
  totalBytes: number;
  /** The site's LIVE address — the preview itself is only reachable through its signed link. */
  url: string;
  preview: true;
  /** Whether the preview was recorded on the fix; false when the fix is no longer open for one. */
  recorded: boolean;
}

/**
 * Publish a built site as a PREVIEW release for an Insights fix (PRD 33 §5.1.4): the
 * release lands beside the live one and is recorded on the prescription; the live
 * pointer does not move. It is not live, so — unlike {@link publishSite} — it does
 * not announce a published site.
 */
export function publishSitePreview(
  projectId: number | string,
  assets: SiteAssets,
  prescriptionId: string,
): Promise<SitePreviewResult> {
  return postSiteAssets<SitePreviewResult>(projectId, assets, { preview: '1', prescription: prescriptionId });
}

// ---------------------------------------------------------------------------
// Rollback — published releases
// ---------------------------------------------------------------------------

/** One published release of a project's site. */
export interface SiteRelease {
  versionToken: string;
  source: string;
  assetCount: number;
  totalBytes: number;
  publishedAt: string | null;
  /** True for the release the site is serving right now. */
  current: boolean;
}

export async function fetchSiteReleases(projectId: number | string): Promise<SiteRelease[]> {
  return apiRequest<SiteRelease[]>(`${IDE}/projects/${projectId}/site/releases`);
}

/** Point the site back at an earlier build. A pointer move, not a rebuild. */
export async function restoreSiteRelease(
  projectId: number | string,
  versionToken: string,
): Promise<{ success: boolean; url: string }> {
  return apiRequest(`${IDE}/projects/${projectId}/site/releases/${versionToken}/restore`, { method: 'POST' });
}

// ---------------------------------------------------------------------------
// Deploy runs — the CI workflows (site / worker) and Worker rollback
// ---------------------------------------------------------------------------

export type DeployWorkflow = 'site' | 'worker';

/** Run lifecycle as GitHub Actions reports it. */
export type DeployRunStatus = 'queued' | 'in_progress' | 'completed';

export interface DeployRunStep {
  name: string;
  status: string;
  conclusion: string | null;
  number: number;
}

/** The latest Actions run of one deploy workflow. */
export interface DeployRun {
  workflow: DeployWorkflow;
  id: number | null;
  status: DeployRunStatus | string;
  conclusion: string | null;
  sha: string | null;
  createdAt: string | null;
  htmlUrl: string | null;
  steps?: DeployRunStep[];
}

/** A Worker build that was deployed — the allow-list a redeploy may pick from. */
export interface WorkerRelease {
  sha: string;
  deployedAt: string;
}

export interface DeployRunsResult {
  /** The repo's provider, or null when the project has no repo. */
  provider: string | null;
  /** Why there are no runs: `provider_unsupported`, `no_repo`, `no_credential`, or a GitHub error code. */
  reason?: 'provider_unsupported' | 'no_repo' | 'no_credential' | string;
  runs: DeployRun[];
  workerReleases: WorkerRelease[];
}

/** True while a run has not finished — what keeps a deploy view polling. */
export function isDeployRunActive(run: Pick<DeployRun, 'status'>): boolean {
  return run.status === 'queued' || run.status === 'in_progress';
}

/**
 * The closed set a run (or step) is DISPLAYED as: its status while it runs, its
 * conclusion once completed. Anything GitHub adds later folds into `unknown`
 * rather than reaching the UI as an unlabelled raw value.
 */
export const DEPLOY_RUN_STATES = ['queued', 'in_progress', 'completed', 'success', 'failure', 'cancelled', 'unknown'] as const;
export type DeployRunState = (typeof DEPLOY_RUN_STATES)[number];

export function deployRunState(status: string, conclusion: string | null): DeployRunState {
  if (status === 'queued' || status === 'in_progress') return status;
  if (status !== 'completed') return 'unknown';
  if (!conclusion) return 'completed';
  if (conclusion === 'success' || conclusion === 'failure' || conclusion === 'cancelled') return conclusion;
  return 'unknown';
}

export async function fetchDeployRuns(projectId: number | string): Promise<DeployRunsResult> {
  return apiRequest<DeployRunsResult>(`${IDE}/projects/${projectId}/deploys`);
}

/** Error code the redeploy answers when the repo's workflow predates the `ref` input. */
export const DEPLOY_WORKFLOW_OUTDATED = 'workflow_outdated';

/** A dispatched Worker redeploy — the commit it was started from. */
export interface WorkerRedeployResult {
  success: true;
  sha: string;
}

/**
 * Redeploy the Worker from a previously deployed commit. Rejects with an
 * `ApiRequestError`; use {@link isDeployWorkflowOutdated} to tell the 409 that
 * asks the user to update the repo's workflow apart from a plain failure.
 */
export async function redeployWorker(projectId: number | string, sha: string): Promise<WorkerRedeployResult> {
  return apiRequest<WorkerRedeployResult>(`${IDE}/projects/${projectId}/deploys/worker/redeploy`, {
    method: 'POST',
    body: JSON.stringify({ sha }),
    // 404 unknown SHA; 409 workflow / repo / credential state; 502 GitHub refused
    // the dispatch. Each carries the server's `error` text, rendered inline.
    expectedErrors: [404, 409, 502],
  });
}

export function isDeployWorkflowOutdated(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 409 && error.code === DEPLOY_WORKFLOW_OUTDATED;
}

// ---------------------------------------------------------------------------
// Packaging — turn a built app into something installable
// ---------------------------------------------------------------------------

/** Targets a BUILT app can be packaged for. `web`/`roblox` are game-only. */
export const APP_PACKAGE_TARGETS = ['pwa', 'android', 'ios'] as const;
export type AppPackageTarget = (typeof APP_PACKAGE_TARGETS)[number];

export interface PackageAppResult {
  success: boolean;
  target: AppPackageTarget;
  state: { directory: string; detail: string; setupSteps: Array<{ key: string; label: string; detail: string; blocking: boolean; url?: string }> };
  writtenPaths: string[];
}

/**
 * Package the built `dist/` as a PWA, an Android project, or an iOS project.
 *
 * Takes the same asset shape as {@link publishSite} — the build happens in the
 * in-browser runtime, so what is packaged is byte-for-byte what was previewed.
 */
export async function packageApp(
  projectId: number | string,
  target: AppPackageTarget,
  assets: Array<{ path: string; data: Uint8Array }>,
): Promise<PackageAppResult> {
  const form = new FormData();
  form.append('target', target);
  for (const { path, data } of assets) {
    // The content type decides which half of the bundle a part lands in on the
    // server, so a real one matters: a PNG read as text is a corrupted PNG.
    form.append(path, new Blob([data as BlobPart], { type: guessAssetType(path) }), path);
  }
  return apiRequest<PackageAppResult>(`${IDE}/projects/${projectId}/package`, { method: 'POST', body: form });
}

/** Minimal extension→type map, only precise enough to split text from binary. */
function guessAssetType(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico'].includes(ext)) return `image/${ext === 'jpg' ? 'jpeg' : ext}`;
  if (['woff', 'woff2', 'ttf', 'otf'].includes(ext)) return `font/${ext}`;
  if (ext === 'mp3' || ext === 'wav' || ext === 'ogg') return `audio/${ext}`;
  if (ext === 'mp4' || ext === 'webm') return `video/${ext}`;
  if (ext === 'wasm') return 'application/wasm';
  return 'text/plain';
}
