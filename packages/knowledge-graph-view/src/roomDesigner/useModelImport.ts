import { useCallback, useEffect, useRef, useState } from 'react';
import type { ImportedModel } from '@builderforce/stage3d/models';

export type ModelImport =
    | { step: 'choose' }
    | { step: 'reading'; name: string }
    /** `error` is the engine's refusal (`refusalText`), or whatever else went wrong. */
    | { step: 'refused'; name: string; error: unknown }
    | { step: 'read'; file: File; model: ImportedModel };

/** A chosen file, opened by the 3D engine. The engine is loaded for the first file; a file over its limit is not read into memory. */
async function openModelFile(file: File): Promise<ImportedModel> {
    const { MODEL_LIMITS, ModelRefused, importModel } = await import('@builderforce/stage3d/models');
    if (file.size > MODEL_LIMITS.bytes) throw new ModelRefused('too-large', { actual: file.size, limit: MODEL_LIMITS.bytes });
    return importModel({ data: await file.arrayBuffer(), fileName: file.name });
}

/** One model file at a time, from choosing it to seeing it. The model is freed when another is chosen and when the page closes. */
export function useModelImport(): { state: ModelImport; open(file: File): void } {
    const [state, setState] = useState<ModelImport>({ step: 'choose' });
    const turn = useRef(0);
    const held = useRef<ImportedModel | null>(null);
    const letGo = useCallback(() => {
        turn.current += 1;
        held.current?.dispose();
        held.current = null;
    }, []);
    useEffect(() => letGo, [letGo]);

    const open = useCallback((file: File) => {
        letGo();
        const mine = turn.current;
        setState({ step: 'reading', name: file.name });
        openModelFile(file).then((model) => {
            // Another file was chosen, or the page was closed, while this one was read.
            if (mine !== turn.current) { model.dispose(); return; }
            held.current = model;
            setState({ step: 'read', file, model });
        }, (error: unknown) => {
            if (mine === turn.current) setState({ step: 'refused', name: file.name, error });
        });
    }, [letGo]);
    return { state, open };
}
