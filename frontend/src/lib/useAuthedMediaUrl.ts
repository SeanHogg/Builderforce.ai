'use client';

import { useEffect, useState } from 'react';
import { MediaDownloadDropped, fetchCanvasMediaBlob } from '@/lib/canvasMediaStore';
import { ApiTransportError } from '@/lib/errors/transportFailure';
import { isAuthedMediaUrl } from '@/lib/loadAuthedImage';
import { recordedFailure } from '@/lib/reportError';

export interface AuthedMediaUrl {
  /** What to put in `src`: the object URL for an authenticated upload (once fetched), else the URL itself. */
  url: string | undefined;
  loading: boolean;
  error: boolean;
}

/**
 * Which upload each object URL made here shows, for the whole page: a picture copied from one view and pasted
 * into another carries only that URL. Two short strings an entry, never bytes, and kept after the URL is revoked,
 * because a copy outlives the view it came from. Bounded by count: past the cap the oldest is forgotten.
 */
const MAX_REMEMBERED_UPLOADS = 1000;
const uploadByObjectUrl = new Map<string, string>();

function rememberUpload(objectUrl: string, source: string): void {
  const [oldest] = uploadByObjectUrl.keys();
  if (oldest !== undefined && uploadByObjectUrl.size >= MAX_REMEMBERED_UPLOADS) uploadByObjectUrl.delete(oldest);
  uploadByObjectUrl.set(objectUrl, source);
}

/** The upload URL an object URL made by {@link openAuthedMediaUrl} shows; `undefined` for any other URL. */
export function uploadReferenceOf(objectUrl: string): string | undefined {
  return uploadByObjectUrl.get(objectUrl);
}

/** The status `fetchCanvasMediaBlob` failed with: 0 when no answer came, `undefined` when it was not the request that failed. */
function failedStatus(error: unknown): number | undefined {
  if (error instanceof ApiTransportError) return error.status;
  const status = error instanceof Error ? /^media fetch failed: (\d+)$/.exec(error.message)?.[1] : undefined;
  return status === undefined ? undefined : Number(status);
}

/** Whether the same request can succeed later: no answer (0), a timeout, too many requests, or a server error. */
function canSucceedLater(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/**
 * Fetch a tenant-authenticated upload and hand its object URL to `onUrl`, or report the failure and call
 * `onFailure`, saying whether the same request can succeed later ({@link canSucceedLater}, or a download that
 * stopped part way). The returned release cancels a pending fetch and revokes the URL. For DOM React does not
 * own — a `contenteditable` — where {@link useAuthedMediaUrl} cannot run.
 */
export function openAuthedMediaUrl(source: string, onUrl: (url: string) => void, onFailure?: (retryable: boolean) => void): () => void {
  let released = false;
  let objectUrl: string | null = null;
  fetchCanvasMediaBlob(source)
    .then((blob) => {
      if (released) return;
      objectUrl = URL.createObjectURL(blob);
      rememberUpload(objectUrl, source);
      onUrl(objectUrl);
    })
    .catch((error: unknown) => {
      const dropped = error instanceof MediaDownloadDropped;
      const status = failedStatus(error);
      // The API client reports a refused or failed request itself. What is left stopped after it was answered, or
      // was rejected before it was sent.
      if (dropped || status === undefined) recordedFailure('Reading an uploaded file', undefined)(error);
      if (!released) onFailure?.(dropped || (status !== undefined && canSucceedLater(status)));
    });
  return () => {
    released = true;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  };
}

/**
 * A URL an `<img>`/`<video>`/`<audio>` can actually load. Tenant-authenticated uploads
 * (`/api/brain/uploads/<key>`) need the bearer token, which a media element cannot send, so they
 * are fetched through `fetchCanvasMediaBlob` and handed back as an object URL, revoked when the
 * URL changes or the component unmounts. data:, blob: and every other URL pass through unchanged.
 */
export function useAuthedMediaUrl(source: string | null | undefined): AuthedMediaUrl {
  const needsFetch = !!source && isAuthedMediaUrl(source);
  const [fetched, setFetched] = useState<{ source: string; url: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!source || !needsFetch) return undefined;
    return openAuthedMediaUrl(
      source,
      (url) => { setFailed(null); setFetched({ source, url }); },
      () => setFailed(source),
    );
  }, [source, needsFetch]);

  if (!source) return { url: undefined, loading: false, error: false };
  if (!needsFetch) return { url: source, loading: false, error: false };
  if (fetched?.source === source) return { url: fetched.url, loading: false, error: false };
  if (failed === source) return { url: undefined, loading: false, error: true };
  return { url: undefined, loading: true, error: false };
}
