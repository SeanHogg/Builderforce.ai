export const ASSET_MAX_BYTES = 10 * 1024 * 1024;
export const ASSET_MAX_VIDEO_BYTES = 100 * 1024 * 1024;
/** One 3D model file (GLB, glTF, OBJ, STL, STEP): the same ceiling the model import engine enforces. */
export const ASSET_MAX_MODEL_BYTES = 50 * 1024 * 1024;

/** Closed set of avatar derivatives that the API can cache for each upload. */
export const AVATAR_WIDTHS = [32, 64, 128, 256, 512] as const;

/** A MIME type without its parameters, in the letter case it was given. */
export function stripMimeParameters(mime: string): string {
  return mime.split(';', 1)[0]!.trim();
}

/** A MIME type as assets are judged and stored by: lower case, without parameters (a recorder's `;codecs=vp9`). */
export function bareMimeType(mime: string): string {
  return stripMimeParameters(mime).toLowerCase();
}

/** The video types the upload list keeps as video, and so the only ones with the video ceiling. */
export const UPLOAD_VIDEO_TYPES: readonly string[] = ['video/mp4', 'video/webm', 'video/quicktime'];

export function isUploadVideo(mime: string): boolean {
  return UPLOAD_VIDEO_TYPES.includes(bareMimeType(mime));
}

/** The type each 3D model extension is stored under, and the one list of what counts as a model file. */
export const MODEL_MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  obj: 'model/obj',
  stl: 'model/stl',
  step: 'model/step',
  stp: 'model/step',
};

/** What browsers and editors claim for a model file they do not know: the extension decides then. */
const UNDECIDED_TYPES: ReadonlySet<string> = new Set(['', 'application/octet-stream', 'application/json', 'text/plain']);
const MODEL_TYPES: ReadonlySet<string> = new Set(Object.values(MODEL_MIME_BY_EXTENSION));

/**
 * The type a 3D model file is stored under, or null when the file is not one. A named model type is taken as it is; any
 * other `model/*` type and an undecided one (`application/octet-stream`, none at all) are read off the extension. A
 * declared picture, video or page is never a model, whatever its name says.
 */
export function modelMimeType(mime: string, fileName = ''): string | null {
  const type = bareMimeType(mime);
  if (MODEL_TYPES.has(type)) return type;
  if (!UNDECIDED_TYPES.has(type) && !type.startsWith('model/')) return null;
  const dot = fileName.lastIndexOf('.');
  const extension = dot < 0 ? '' : fileName.slice(dot + 1).toLowerCase();
  return Object.hasOwn(MODEL_MIME_BY_EXTENSION, extension) ? MODEL_MIME_BY_EXTENSION[extension]! : null;
}

/** The ceiling for one file. `fileName` lets a model whose type the browser does not know keep its own. */
export function assetMaxBytes(mime: string, fileName?: string): number {
  if (isUploadVideo(mime)) return ASSET_MAX_VIDEO_BYTES;
  return modelMimeType(mime, fileName) ? ASSET_MAX_MODEL_BYTES : ASSET_MAX_BYTES;
}

/** One file of a model artifact upload (`POST /api/models/artifacts`): the Worker request-body
 *  ceiling, so a file the Worker can receive is a file the store admits. Larger weights go
 *  up from a notebook or device by job token in parts (docs/specs/own-model.md §8 phase 5). */
export const MODEL_ARTIFACT_FILE_MAX_BYTES = ASSET_MAX_VIDEO_BYTES;

/** Attachment previews can download any original the asset store admits. */
export const ATTACHMENT_DOWNLOAD_MAX_BYTES = ASSET_MAX_VIDEO_BYTES;
