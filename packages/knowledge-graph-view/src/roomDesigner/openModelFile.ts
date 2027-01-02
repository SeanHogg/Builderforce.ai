/** THE ONE way a 3D file a person chose or dropped is opened and judged: the Room designer's import page and the canvas both use it. */

import type { ImportedModel, ModelReport } from '@builderforce/stage3d/models';

/** Opens the file with the 3D engine until `signal` aborts. The engine is loaded for the first file; a file over its limit is not read into memory. */
export async function openModelFile(file: File, signal?: AbortSignal): Promise<ImportedModel> {
    const { MODEL_LIMITS, ModelRefused, importModel } = await import('@builderforce/stage3d/models');
    signal?.throwIfAborted();
    if (file.size > MODEL_LIMITS.bytes) throw new ModelRefused('too-large', { actual: file.size, limit: MODEL_LIMITS.bytes });
    const data = await file.arrayBuffer();
    signal?.throwIfAborted();
    return importModel({ data, fileName: file.name }, signal ? { signal } : {});
}

/**
 * Judges a file that is to stand as one model without showing it here: its report, or the engine's refusal (`refusalText`). What was
 * opened for that is freed again.
 */
export async function judgeModelFile(file: File, signal?: AbortSignal): Promise<ModelReport> {
    const model = await openModelFile(file, signal);
    try {
        (await import('@builderforce/stage3d/models')).withinOnePiece(model.report);
        return model.report;
    } finally {
        model.dispose();
    }
}
