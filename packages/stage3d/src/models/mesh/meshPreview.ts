/** A MESH FOR A FLAT PREVIEW: few enough triangles to draw again for every angle, and upright whatever its format calls up. */

import type { MeshFormat } from '@builderforce/creation-canvas-contract';
import { MODEL_LIMITS } from '../modelLimits';
import { decodeText, sniffMeshFormat, TRIANGLE_READERS } from './formats';
import { readGlb } from './glbContainer';
import { gltfTriangles } from './gltfTriangles';
import { zUpTriangles } from './meshFrame';
import type { Steps } from './steps';
import { taking, type GeometryTriangle, type TakeTriangle } from './triangles';

/**
 * The most triangles a preview is drawn from. A tile is a couple of hundred pixels tall, so past this the rest are smaller than a pixel
 * and only make the picture larger.
 */
export const PREVIEW_TRIANGLES = 4_000;

export interface MeshPreview {
  /** Evenly picked from the whole mesh when it has more, so the shape stays whole. */
  triangles: GeometryTriangle[];
  /** How many the mesh has, as far as a model may have them. */
  total: number;
}

/** Hand over a mesh's triangles, as the file writes them. */
export function* trianglesIn(data: ArrayBuffer, format: MeshFormat, take: TakeTriangle): Steps<void> {
  if (format === 'glb' || format === 'gltf') {
    const parts = format === 'glb' ? readGlb(data) : { json: decodeText(data), bin: null };
    if (parts) yield* gltfTriangles(parts, take);
  } else yield* taking((sink) => TRIANGLE_READERS[format](data, sink), take);
}

/** Keeps every n-th of what comes by, n growing with it, so that no more than twice the wanted number is ever held. */
function evenly(): { take: TakeTriangle; picked: () => MeshPreview } {
  let kept: GeometryTriangle[] = [];
  let every = 1;
  let total = 0;
  return {
    take: (triangle) => {
      if (total % every === 0) {
        if (kept.length === PREVIEW_TRIANGLES * 2) {
          kept = kept.filter((_, at) => at % 2 === 0);
          every *= 2;
        }
        kept.push(triangle);
      }
      total += 1;
      return total < MODEL_LIMITS.triangles;
    },
    picked: () => {
      const stride = Math.max(1, kept.length / PREVIEW_TRIANGLES);
      return { total, triangles: Array.from({ length: Math.min(kept.length, PREVIEW_TRIANGLES) }, (_, at) => kept[Math.floor(at * stride)]!) };
    },
  };
}

/** Read a mesh for a preview. `format`: a hint; without one the bytes decide. */
export function* meshPreviewSteps({ data, format }: { data: ArrayBuffer; format?: MeshFormat | null | undefined }): Steps<MeshPreview> {
  const known = format ?? sniffMeshFormat(data);
  const { take, picked } = evenly();
  if (!known) return picked();
  yield* trianglesIn(data, known, take);
  const preview = picked();
  return { ...preview, triangles: zUpTriangles(preview.triangles, known) };
}
