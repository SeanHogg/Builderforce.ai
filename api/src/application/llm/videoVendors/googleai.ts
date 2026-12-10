/**
 * Google AI (Gemini API) video vendor: Gemini Omni Flash.
 *
 * Google shut the Veo 3.1 preview models down on 2026-10-22 and points to
 * `gemini-omni-1.2-flash` (https://aistudio.google.com/docs/deprecations, /docs/video). Omni is
 * served by the Interactions API and renders SYNCHRONOUSLY, so there is no operation to poll:
 *
 *   start → POST /v1beta/interactions   → { steps: [..., { type: 'model_output', content: [{ type: 'video', data | uri }] }] }
 *
 * The clip comes back as base64 `data` (or a Google-hosted `uri` for large outputs: only a Google host is
 * followed, the file is polled until ACTIVE, then downloaded with the same key).
 * Every call authenticates with `x-goog-api-key` (Google rejects the key as a Bearer token). Reuses the
 * platform `GOOGLE_API_KEY`, which is billed, so Omni sits only in the PREMIUM tier of the paid-plan pool.
 */

import {
  DEFAULT_VIDEO_VENDOR_CALL_TIMEOUT_MS,
  VendorFatalError,
  VendorRetryableError,
  classifyVideoFailure,
  fetchVideoBytes,
  type VideoModelEntry,
  type VideoStartParams,
  type VideoStepResult,
  type VideoVendorModule,
} from './types';
import { catalogById } from '../catalogIndex';
import { fetchWithVendorTimeout } from '../vendors/types';
import { base64ToBytes, bytesToBase64 } from '../../../domain/shared/bytes';
import type { ModelTier } from '@builderforce/model-catalog';

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/** The one spelling of the Google video model id (the cost table and the examples import it). */
export const GOOGLE_VIDEO_MODEL_ID = 'gemini-omni-1.2-flash';

const CATALOG: ReadonlyArray<VideoModelEntry> = [
  // Omni accepts whole seconds 3-15; we keep the 4/6/8s lengths the billing and cost table were built on.
  { id: GOOGLE_VIDEO_MODEL_ID, tier: 'PREMIUM', label: 'Gemini Omni Flash (Google)', brand: 'Google', durations: [4, 6, 8] },
];

const CATALOG_BY_ID = catalogById(CATALOG);

/** The default 720p: the price the cost table carries. */
const OMNI_RESOLUTION = '720p';

/** Omni renders 16:9 and 9:16 here; a square request becomes landscape. */
function omniAspectRatio(aspect: VideoStartParams['aspectRatio']): '16:9' | '9:16' {
  return aspect === '9:16' ? '9:16' : '16:9';
}

type OmniImage = { data: string; mimeType: string };

/** Omni takes a first frame as inline base64, not a URL. */
async function inlineImage(params: VideoStartParams): Promise<OmniImage | null> {
  if (!params.imageUrl) return null;
  const resp = await fetchWithVendorTimeout('googleai', params.model, params.imageUrl, { method: 'GET' }, 30_000);
  if (!resp.ok) throw new VendorRetryableError('googleai', params.model, 502, `first-frame image fetch failed (${resp.status})`);
  const mimeType = (resp.headers.get('Content-Type') ?? 'image/png').split(';')[0]!.trim();
  return { data: bytesToBase64(await resp.arrayBuffer()), mimeType };
}

export function buildOmniBody(params: VideoStartParams, image: OmniImage | null): Record<string, unknown> {
  const text = { type: 'text', text: params.prompt };
  return {
    model: params.model,
    input: image ? [{ type: 'image', data: image.data, mime_type: image.mimeType }, text] : [text],
    response_format: {
      type: 'video',
      aspect_ratio: omniAspectRatio(params.aspectRatio),
      resolution: OMNI_RESOLUTION,
      duration: `${Math.round(params.durationSeconds)}s`,
    },
  };
}

interface OmniInteraction {
  status?: string;
  error?: { message?: string; code?: number };
  steps?: Array<{ type?: string; content?: Array<{ type?: string; mime_type?: string; data?: string; uri?: string }> }>;
}

/** Find the generated clip in a finished interaction. */
export function classifyOmniInteraction(
  model: string,
  body: OmniInteraction,
): { kind: 'inline'; bytes: Uint8Array; mimeType: string } | { kind: 'uri'; uri: string } {
  if (body.error) throw new VendorRetryableError('googleai', model, 502, `omni interaction failed: ${body.error.message ?? body.error.code ?? 'unknown'}`);
  for (const step of body.steps ?? []) {
    if (step.type !== 'model_output') continue;
    for (const item of step.content ?? []) {
      if (item.type !== 'video') continue;
      if (item.data) return { kind: 'inline', bytes: base64ToBytes(item.data), mimeType: item.mime_type ?? 'video/mp4' };
      if (item.uri) return { kind: 'uri', uri: item.uri };
    }
  }
  throw new VendorRetryableError('googleai', model, 502, 'embedded:empty: omni returned no video');
}

/** Hosts the API key may be sent to when following a returned uri. */
export function isGoogleHost(uri: string): boolean {
  const url = parseUri(uri);
  return url !== null && url.protocol === 'https:' && (url.hostname.endsWith('.googleapis.com') || url.hostname.endsWith('.google.com'));
}

/** The uri as a URL, or null when it is not one (the caller refuses it by name). `URL.canParse` is not in the Workers typings. */
function parseUri(uri: string): URL | null {
  try { return new URL(uri); } catch { return null; }
}

const FILE_POLL_MS = 5_000;

/**
 * A large clip is hosted as a Gemini file (https://aistudio.google.com/docs/omni: "poll until the video is
 * `ACTIVE` before downloading"): GET /v1beta/files/{id} → `state`, then download the uri. A uri on any other
 * host is refused BEFORE a request, so the key never leaves Google.
 */
async function advanceHostedFile(uri: string, apiKey: string, model: string): Promise<VideoStepResult> {
  if (!isGoogleHost(uri)) {
    throw new VendorFatalError('googleai', 400, `refusing to follow a video uri on non-Google host ${parseUri(uri)?.host ?? 'invalid-uri'}`);
  }
  const headers = { 'x-goog-api-key': apiKey };
  const fileId = /\/files\/([^/:?]+)/.exec(new URL(uri).pathname)?.[1];
  if (fileId) {
    const resp = await fetchWithVendorTimeout('googleai', model, `${API_BASE}/files/${fileId}`, { method: 'GET', headers }, 30_000);
    if (!resp.ok) throw classifyVideoFailure('googleai', model, resp.status, (await resp.text()).slice(0, 300));
    const state = ((await resp.json()) as { state?: string }).state;
    if (state === 'FAILED') throw new VendorRetryableError('googleai', model, 502, 'omni hosted video failed to process');
    if (state !== 'ACTIVE') return { kind: 'pending', handle: uri, retryAfterMs: FILE_POLL_MS };
  }
  const fetched = await fetchVideoBytes({ vendorId: 'googleai', model, url: uri, init: { method: 'GET', headers } });
  return { kind: 'done', bytes: fetched.bytes, mimeType: fetched.mimeType };
}

export const googleVideoModule: VideoVendorModule = {
  id: 'googleai',
  catalog: CATALOG,
  tierFor: (modelId: string): ModelTier => CATALOG_BY_ID.get(modelId)?.tier ?? 'PREMIUM',
  apiKeyFrom(env) { return env.GOOGLE_API_KEY ?? null; },
  async start(params: VideoStartParams): Promise<VideoStepResult> {
    const body = buildOmniBody(params, await inlineImage(params));
    const headers = { 'x-goog-api-key': params.apiKey, 'Content-Type': 'application/json' };
    const resp = await fetchWithVendorTimeout('googleai', params.model, `${API_BASE}/interactions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }, params.timeoutMs ?? DEFAULT_VIDEO_VENDOR_CALL_TIMEOUT_MS);
    if (!resp.ok) throw classifyVideoFailure('googleai', params.model, resp.status, (await resp.text()).slice(0, 300));
    const found = classifyOmniInteraction(params.model, (await resp.json()) as OmniInteraction);
    if (found.kind === 'inline') {
      const { bytes, mimeType } = found;
      const exact = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength;
      return { kind: 'done', bytes: (exact ? bytes.buffer : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) as ArrayBuffer, mimeType };
    }
    return advanceHostedFile(found.uri, params.apiKey, params.model);
  },
  /** The handle is the hosted clip's uri: poll its file state and download once ACTIVE. */
  async poll({ apiKey, model, handle }): Promise<VideoStepResult> {
    return advanceHostedFile(handle, apiKey, model);
  },
};
