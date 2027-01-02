import { useCallback, useEffect, useRef, useState } from 'react';
import type { ImportedModel } from '@builderforce/stage3d/models';
import { openModelFile } from './openModelFile';

export type ModelImport =
    | { step: 'choose' }
    | { step: 'reading'; name: string }
    /** `error` is the engine's refusal (`refusalText`), or whatever else went wrong. */
    | { step: 'refused'; name: string; error: unknown }
    | { step: 'read'; file: File; model: ImportedModel };

/**
 * One model file at a time, from choosing it to seeing it. Choosing another, or closing the page, stops the one being read and
 * frees the one that was shown.
 */
export function useModelImport(): { state: ModelImport; open(file: File): void } {
    const [state, setState] = useState<ModelImport>({ step: 'choose' });
    const reading = useRef<AbortController | null>(null);
    const held = useRef<ImportedModel | null>(null);
    const letGo = useCallback(() => {
        reading.current?.abort();
        reading.current = null;
        held.current?.dispose();
        held.current = null;
    }, []);
    useEffect(() => letGo, [letGo]);

    const open = useCallback((file: File) => {
        letGo();
        const job = new AbortController();
        reading.current = job;
        setState({ step: 'reading', name: file.name });
        openModelFile(file, job.signal).then((model) => {
            // Stopped just as it finished: nobody will show it.
            if (job.signal.aborted) { model.dispose(); return; }
            held.current = model;
            setState({ step: 'read', file, model });
        }, (error: unknown) => {
            // A stopped read ends by throwing; that is not a refusal of the file.
            if (!job.signal.aborted) setState({ step: 'refused', name: file.name, error });
        });
    }, [letGo]);
    return { state, open };
}
