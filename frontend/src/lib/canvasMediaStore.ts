import { request } from '@/lib/builderforceApi';
import { apiRequestStream } from '@/lib/apiClient';
import { AUTH_API_URL, getStoredTenant } from '@/lib/auth';
import { fetchWithTransportReport } from '@/lib/errors/transportFailure';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { BRAIN_UPLOAD_PATH } from '@seanhogg/builderforce-brain-embedded';
import { modelFileBytes } from '@builderforce/stage3d/models/mesh';

/** The tenant-authenticated read URL of a private upload; never the public `/api/assets/<key>`. */
export function privateUploadUrl(key: string): string {
  return `${AUTH_API_URL}/api/brain/uploads/${key.split('/').map(encodeURIComponent).join('/')}`;
}

export interface UploadedCanvasFile { url: string; storageKey: string }

/**
 * Put a file in the tenant's own R2 and hand back the URL to REFERENCE it by.
 *
 * The one upload every canvas surface that produces media goes through — a
 * recorded clip, a picked image, a figure lifted out of a dropped `.docx`. It
 * returns `null` rather than throwing, and rather than falling back to a data
 * URL, because the two callers want opposite things from a failure: media
 * authoring keeps a guest's draft reloadable by inlining the bytes, while an
 * imported document must NOT inline them — node data is re-serialised into the
 * local-session snapshot on every viewport change, and a report's charts as
 * base64 would push megabytes through that loop on every pan. Each caller
 * decides; this function only ever means "uploaded, here is where it lives". Authoring media goes to
 * the device first (`storeCanvasMedia`, `./boardMediaStore`); the upload queue calls this to send it.
 */
export async function uploadCanvasFile(file: File, scope?: { tenantId: string }): Promise<UploadedCanvasFile | null> {
  // The authorization point for queued media: the request carries the ACTIVE tenant's token, so a blob
  // that belongs to another workspace is refused here rather than sent under this one's.
  if (scope && String(getStoredTenant()?.id) !== scope.tenantId) throw new Error('tenant_switched');
  try {
    // `brain.upload` carries only the file; canvas media is PRIVATE to the tenant
    // (stored under `<tenant>/private/media/`), so the form also names the visibility.
    const form = new FormData();
    form.append('file', file);
    form.append('visibility', 'private');
    const uploaded = await request<{ key: string }>(BRAIN_UPLOAD_PATH, { method: 'POST', body: form });
    return { url: privateUploadUrl(uploaded.key), storageKey: uploaded.key };
  } catch (error) {
    // The caller says that it failed; why goes to the Quality feed.
    reportLocalFirstFailure('canvasMediaStore.upload', error);
    return null;
  }
}

const UPLOADS_PREFIX = '/api/brain/uploads/';

function apiBase(): string {
  return AUTH_API_URL || (typeof location !== 'undefined' ? location.origin : 'http://localhost');
}

/**
 * The request path for a tenant-authenticated upload URL, rebuilt from its parsed key; `null` when
 * the URL is not one. A URL that names the uploads path but is not on the API origin, or that tries
 * to escape it (`..`, `%2e`, backslash), THROWS rather than falling through — the bearer token must
 * never ride a request the string only looks like an upload for.
 */
function authenticatedUploadPath(url: string): string | null {
  if (!url.includes(UPLOADS_PREFIX)) return null;
  if (/\.\.|%2e|\\/i.test(url)) throw new Error('media url rejected');
  const parsed = new URL(url, apiBase());
  if (parsed.origin !== new URL(apiBase()).origin || !parsed.pathname.startsWith(UPLOADS_PREFIX)) {
    throw new Error('media url rejected');
  }
  const key = parsed.pathname.slice(UPLOADS_PREFIX.length);
  if (!key) throw new Error('media url rejected');
  return UPLOADS_PREFIX + key.split('/').map((segment) => encodeURIComponent(decodeURIComponent(segment))).join('/');
}

/**
 * The file was found and its bytes stopped arriving, so asking again can succeed. Carries the browser's own
 * name and message, so a caller that only shows or classifies the error sees what it always did.
 */
export class MediaDownloadDropped extends Error {
  constructor(readonly cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = (cause as { name?: string } | null)?.name ?? 'MediaDownloadDropped';
  }
}

/**
 * Ask for an uploaded file the way the app is allowed to read it. Rejects when the answer is not the file.
 *
 * `uploadCanvasFile` URLs (`/api/brain/uploads/<key>`) are tenant-authenticated: they need
 * the bearer token, which an `<img>` or a bare `fetch` cannot send, so they go through the
 * app's authenticated request helper. Any other URL (a public `/api/assets/<key>`, a signed
 * `/api/brain-files/...`, someone else's https) is a plain credential-less CORS fetch.
 * `signal` ends the request, with its own reason.
 */
async function fetchCanvasMedia(url: string, signal?: AbortSignal): Promise<Response> {
  const uploadPath = authenticatedUploadPath(url);
  const asked = uploadPath
    ? apiRequestStream(uploadPath, ...(signal ? [{ signal }] : []))
    : fetchWithTransportReport(url, { mode: 'cors', credentials: 'omit', ...(signal ? { signal } : {}) }, { silent: true });
  const response = await asked.catch((error: unknown) => {
    // The transport words an ended request as a failure to connect.
    signal?.throwIfAborted();
    throw error;
  });
  if (!response.ok) throw new Error(`media fetch failed: ${response.status}`);
  return response;
}

/**
 * Fetch an uploaded file's bytes as a blob ({@link fetchCanvasMedia}). A download that stops part-way rejects
 * with {@link MediaDownloadDropped}. A blob is same-origin, so a canvas it is drawn on stays readable for export.
 */
export async function fetchCanvasMediaBlob(url: string): Promise<Blob> {
  const response = await fetchCanvasMedia(url);
  return response.blob().catch((error: unknown) => { throw new MediaDownloadDropped(error); });
}

/** An address that names bytes on this device: `media:<id>`, or the object URL an open board holds for it. */
export const isDeviceMediaUrl = (url: string): boolean => /^(?:media|blob):/.test(url);

/** A board's own copy of a file, before it is uploaded or without an account. The board's store comes with the board, so it is not loaded here first. */
async function deviceMedia(url: string): Promise<Response> {
  const { readCanvasMediaBytes: onDevice } = await import('./boardMediaStore');
  const held = await onDevice(url);
  if (!held) throw new Error('media is not on this device');
  return new Response(held);
}

/**
 * The bytes of a 3D model file, in the World or opened from a card, wherever they are kept. The reading ends when the
 * file is over a model's limit (`ModelRefused`) or `signal` aborts.
 */
export async function readCanvasMediaBytes(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  return modelFileBytes(await (isDeviceMediaUrl(url) ? deviceMedia(url) : fetchCanvasMedia(url, signal)), signal);
}
