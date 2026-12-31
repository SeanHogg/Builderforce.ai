export const ASSET_MAX_BYTES = 10 * 1024 * 1024;
export const ASSET_MAX_VIDEO_BYTES = 100 * 1024 * 1024;

/** Closed set of avatar derivatives that the API can cache for each upload. */
export const AVATAR_WIDTHS = [32, 64, 128, 256, 512] as const;

/** A MIME type as assets are judged and stored by: lower case, without parameters (a recorder's `;codecs=vp9`). */
export function bareMimeType(mime: string): string {
  return mime.split(';', 1)[0]!.trim().toLowerCase();
}

export function assetMaxBytes(mime: string): number {
  return mime.startsWith('video/') ? ASSET_MAX_VIDEO_BYTES : ASSET_MAX_BYTES;
}

/** One file of a model artifact upload (`POST /api/models/artifacts`): the Worker request-body
 *  ceiling, so a file the Worker can receive is a file the store admits. Larger weights go
 *  up from a notebook or device by job token in parts (docs/specs/own-model.md §8 phase 5). */
export const MODEL_ARTIFACT_FILE_MAX_BYTES = ASSET_MAX_VIDEO_BYTES;

/** Attachment previews can download any original the asset store admits. */
export const ATTACHMENT_DOWNLOAD_MAX_BYTES = ASSET_MAX_VIDEO_BYTES;
