/**
 * A dropped, pasted or attached 3D file, as the `model3d` object it becomes, or the reason it may not be one.
 *
 * The file is opened and judged by the engine the World's import uses, behind `ModelFileJudge`: this layer knows neither the engine nor
 * its words. Only a file that passes is kept and gets a picture for its card, so what the board accepts can also be drawn.
 */
import { modelMimeType } from '@builderforce/asset-limits';
import { fileTitle } from '@/lib/canvasDocuments';
import { meshPreviewSvg, readMeshPreview, svgDataUrl, type MeshFormat } from '@/lib/creativeGeometry';
import { recordedFailure } from '@/lib/reportError';
import type { CanvasTextTranslator } from '../domain/canvasText';
import type { ImportedCanvasObject } from './ImportCanvasFile';

export interface ModelFileJudge {
  /** Opens the file under the limits of every model import. Rejects with the refusal. */
  judge: (file: File, signal?: AbortSignal) => Promise<{ triangles: number }>;
  /** The refusal in the person's words; null for an error that is none. */
  problem: (error: unknown) => string | null;
}

export interface ModelImportPorts {
  models?: ModelFileJudge | undefined;
  /** The address the file's bytes are kept under on this board; null where the caller keeps none. */
  hold: (file: File) => Promise<string | null>;
  signal?: AbortSignal | undefined;
}

/** `refused`: why, in the person's words; null when nobody was there to judge or keep the file. */
export type ModelImportResult = { object: ImportedCanvasObject } | { object: null; refused: string | null };

const NOT_A_MODEL: ModelImportResult = { object: null, refused: null };

export async function importModelObject(
  file: File, format: MeshFormat, t: CanvasTextTranslator, { models, hold, signal }: ModelImportPorts,
): Promise<ModelImportResult> {
  if (!models) return NOT_A_MODEL;
  let triangles: number;
  try {
    ({ triangles } = await models.judge(file, signal));
  } catch (error) {
    // The import was given up, which says nothing about the file.
    signal?.throwIfAborted();
    const refused = models.problem(error);
    if (!refused) recordedFailure('Opening an imported 3D model', null)(error);
    return { object: null, refused: refused ?? t('statusMeshUnreadable') };
  }
  const preview = await readMeshPreview(await file.arrayBuffer(), format, signal)
    .then(({ triangles: shown }) => meshPreviewSvg(shown))
    .catch((error: unknown) => {
      signal?.throwIfAborted();
      // The model is drawn from its file all the same: only its card has no picture.
      return recordedFailure('Drawing an imported 3D model for its card', null)(error);
    });
  const url = await hold(file);
  if (!url) return NOT_A_MODEL;
  // Never the type of another format: the file is read back by it.
  const mimeType = modelMimeType(file.type, file.name) ?? file.type;
  return {
    object: {
      kind: 'model3d',
      data: {
        title: fileTitle(file.name) || t('untitled'),
        fileName: file.name,
        status: t('statusImported'),
        subtitle: t('meshShape', { facets: triangles, format: format.toUpperCase() }),
        mimeType,
        fileSize: file.size,
        facetCount: triangles,
        outputUrl: url,
        outputFileName: file.name,
        outputFormat: format.toUpperCase(),
        outputMimeType: mimeType,
        ...(preview ? { thumbnailUrl: svgDataUrl(preview) } : {}),
      },
    },
  };
}
