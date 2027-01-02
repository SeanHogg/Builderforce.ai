/**
 * Reading a mesh once, and re-drawing it from wherever the camera ends up.
 *
 * The 3D canvas shows a generated model as a picture on its card. A picture taken
 * at a fixed angle is a photograph of the object: the scene turns and the model
 * does not. So the mesh is parsed ONCE per exported file and kept, and only the
 * projection — cheap, pure, deterministic — is redone when the camera settles.
 *
 * A read belongs to the views that wait for it: when the last of them has gone it
 * is ended. What was read is kept for a while after that, the latest first, and a
 * mesh's projections go with it.
 */
import { getStoredTenant } from './auth';
import { readCanvasMediaBytes } from './canvasMediaStore';
import {
  meshFormatFromHint,
  meshPreviewSvg,
  readMeshPreview,
  svgDataUrl,
  type GeometryTriangle,
} from './creativeGeometry';
import { recordedFailure } from './reportError';

type Triangles = readonly GeometryTriangle[];

/** Angles are cached to the degree; finer than that is invisible and unbounded. */
const ANGLE_PRECISION = 0;
/** How many angles of one mesh are kept: a few to turn back to. One can be some hundred kilobytes of text. */
const MAX_ANGLES = 6;
/** How many files' triangles are kept once they are read. */
export const MAX_MESHES = 24;
/** How many files are downloaded at once; the others wait their turn. */
export const MAX_DOWNLOADS = 3;

const NONE: Triangles = [];

interface MeshRead {
  triangles: Promise<Triangles>;
  /** How many wait for it. */
  holders: number;
  settled: boolean;
  ending: AbortController;
}

/** In the order they were last asked for, the latest at the end. */
const reads = new Map<string, MeshRead>();
/** By the mesh itself, so they are never another file's and go when it goes. */
const projections = new WeakMap<Triangles, Map<string, string>>();

let downloading = 0;
const queue: (() => void)[] = [];

/** One of the download places, once there is one. */
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  // A place that is handed on stays counted, so nobody else can take it in between.
  if (downloading >= MAX_DOWNLOADS) await new Promise<void>((resolve) => { queue.push(resolve); });
  else downloading += 1;
  try {
    return await work();
  } finally {
    const next = queue.shift();
    if (next) next();
    else downloading -= 1;
  }
}

function forget(key: string, read: MeshRead): void {
  if (reads.get(key) === read) reads.delete(key);
}

/** Lets go of the meshes that were asked for longest ago. One that is still being read is its holders' to end. */
function trim(): void {
  for (const [key, { settled }] of reads) {
    if (reads.size <= MAX_MESHES) return;
    if (settled) reads.delete(key);
  }
}

/** `endable`: whoever asks can leave, so the download is given a signal. */
function startRead(key: string, url: string, format: ReturnType<typeof meshFormatFromHint>, endable: boolean): MeshRead {
  const ending = new AbortController();
  const { signal } = ending;
  const load = async (): Promise<Triangles> => {
    const buffer = await inTurn(async () => {
      signal.throwIfAborted();
      return endable ? readCanvasMediaBytes(url, signal) : readCanvasMediaBytes(url);
    });
    // Off the page, and no more triangles than a tile can show: the file may be anybody's.
    return (await readMeshPreview(buffer, format, signal)).triangles;
  };
  const read: MeshRead = {
    holders: 0, settled: false, ending,
    triangles: load().catch((error: unknown) => {
      // Not kept: the next view that shows the file asks for it again.
      forget(key, read);
      // Ended because nobody waits for it any more, which is no failure.
      return signal.aborted ? NONE : recordedFailure('Reading a 3D model for its card preview', NONE)(error);
    }).then((triangles) => {
      read.settled = true;
      trim();
      return triangles;
    }),
  };
  return read;
}

/**
 * The triangles of the mesh at `url`, read at most once per workspace, file and format.
 *
 * Resolves to an empty list rather than rejecting: a model in a container this
 * cannot read, or a file that will not load, is a card that keeps whatever static
 * preview it already had — never a broken view.
 *
 * `signal`: the caller has gone. The read ends with the last caller that waits for it.
 */
export function loadMeshTriangles(url: string, formatHint?: string, signal?: AbortSignal): Promise<Triangles> {
  if (signal?.aborted) return Promise.resolve(NONE);
  const format = meshFormatFromHint(formatHint ?? '') ?? meshFormatFromHint(url);
  const key = JSON.stringify([getStoredTenant()?.id ?? null, format ?? null, url]);
  const read = reads.get(key) ?? startRead(key, url, format, signal !== undefined);
  reads.delete(key);
  reads.set(key, read);
  read.holders += 1;
  if (signal && !read.settled) {
    const leave = (): void => {
      read.holders -= 1;
      if (read.holders > 0 || read.settled) return;
      forget(key, read);
      read.ending.abort(signal.reason);
    };
    signal.addEventListener('abort', leave, { once: true });
    void read.triangles.then(() => signal.removeEventListener('abort', leave));
  }
  return read.triangles;
}

/**
 * A mesh drawn from the given camera angle, as an image data URL.
 *
 * Keyed on the mesh and the angle, so orbiting back to an angle already seen costs
 * a map lookup. Null when there is nothing readable to draw.
 */
export function meshProjectionUrl(triangles: Triangles, yaw: number, pitch: number): string | null {
  if (!triangles.length) return null;
  const angles = projections.get(triangles) ?? new Map<string, string>();
  projections.set(triangles, angles);
  const key = `${yaw.toFixed(ANGLE_PRECISION)}/${pitch.toFixed(ANGLE_PRECISION)}`;
  const cached = angles.get(key);
  if (cached) return cached;
  const svg = meshPreviewSvg(triangles, { yaw, pitch });
  if (!svg) return null;
  const dataUrl = svgDataUrl(svg);
  // Oldest first: a Map preserves insertion order, so the angle the user orbited
  // away from longest ago is the one that goes.
  if (angles.size >= MAX_ANGLES) {
    const oldest = angles.keys().next().value;
    if (oldest !== undefined) angles.delete(oldest);
  }
  angles.set(key, dataUrl);
  return dataUrl;
}
