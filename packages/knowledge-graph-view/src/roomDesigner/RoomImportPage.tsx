import { Suspense, lazy, useRef, useState, type DragEvent } from 'react';
import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '@builderforce/stage3d';
import { FURNITURE_ROLE } from '@builderforce/stage3d/kit';
import type { ImportedModel, TwinDocument } from '@builderforce/stage3d/models';
import { fillTemplate } from '../template';
import { officeOfTwin } from './officeOfTwin';
import { RailActions } from './railParts';
import { RoomRailPage } from './RoomRailPage';
import { metres, refusalText } from './roomWords';
import type { RoomDesignerLabels, RoomDesignerPorts } from './roomDesignerTypes';
import type { FurnitureDesigner } from './useFurnitureDesigner';
import { useModelImport } from './useModelImport';
import { useGoneSignal } from './useRoomStay';

const MODEL_ACCEPT = '.stl,.obj,.gltf,.glb,.step,.stp';
const Preview = lazy(() => import('./RoomModelPreview'));

/** What the file is, before anything is done with it: how it looks, how big it is, and what was changed or guessed. */
function ModelFacts({ name, model, palette, labels }: { name: string; model: ImportedModel; palette: RoomPalette; labels: RoomDesignerLabels }) {
    const { size: [width, height, depth], triangles, warnings } = model.report;
    return <>
        <div className="aw-rd-preview" role="img" aria-label={fillTemplate(labels.importPreview, { name })}>
            <Suspense fallback={null}><Preview model={model} color={palette[FURNITURE_ROLE.model]} /></Suspense>
        </div>
        <dl className="aw-rd-facts">
            <dt>{labels.importSize}</dt>
            <dd>{fillTemplate(labels.importSizeValue, { width: metres(width), height: metres(height), depth: metres(depth) })}</dd>
            <dt>{labels.importTriangles}</dt>
            <dd>{triangles.toLocaleString()}</dd>
        </dl>
        {warnings.length > 0 && <>
            <h4>{labels.importNotes}</h4>
            <ul className="aw-rd-list">{warnings.map((warning) => <li key={warning}>{labels.warning[warning]}</li>)}</ul>
        </>}
    </>;
}

/** The two things a read file can become: one piece, or, when it holds an office of ours, the whole room. */
function ImportChoices({ file, model, office, designer, palette, labels, ports, onPlaced, onOpened }: {
    file: File;
    model: ImportedModel;
    office: TwinDocument | null;
} & Pick<RoomImportPageProps, 'designer' | 'palette' | 'labels' | 'ports' | 'onOpened'> & { onPlaced(): void }) {
    const [asked, setAsked] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    /** Back, another file or another room: what is still uploading is not wanted any more, and nothing is placed or replaced. */
    const left = useGoneSignal();
    const attempt = async (work: (signal: AbortSignal) => Promise<boolean>) => {
        const { signal } = left.current;
        setBusy(true);
        setError(null);
        try {
            if (await work(signal) || signal.aborted) return;
            setError(labels.uploadFailed);
        } catch (reason) {
            if (signal.aborted) return;
            console.error('[room] the 3D model could not be stored', reason);
            setError(refusalText(reason, labels) ?? labels.uploadFailed);
        }
        setBusy(false);
    };
    const place = () => attempt(async (signal) => {
        // A file of ours may be larger than any one piece: said before it is stored, not by a box in the room afterwards.
        (await import('@builderforce/stage3d/models')).withinOnePiece(model.report);
        const url = await ports.upload(file);
        if (!url || signal.aborted) return false;
        const { format, size } = model.report;
        // `add` starts from the latest design, so an edit made while the model uploaded is kept.
        designer.add('model', { model: { url, format, size } });
        onPlaced();
        return true;
    });
    const open = (from: TwinDocument) => attempt(async (signal) => {
        const { openOffice } = await import('./twinOffice');
        // No further model is sent once the person has left.
        const { design, dropped } = await openOffice(from, { palette, upload: async (model) => { signal.throwIfAborted(); return ports.upload(model); } });
        if (signal.aborted) return false;
        onOpened(design, dropped);
        return true;
    });
    return <div className="aw-rd-sect">
        {office && <p className="aw-rd-hint">{fillTemplate(labels.importOfficeHolds, { levels: office.levels.length, layers: office.layers.length, pieces: office.pieces.length })}</p>}
        {asked && office
            ? <>
                <p className="aw-rd-warn" role="alert">{labels.importReplace}</p>
                <RailActions label={labels.importReplaceConfirm} actions={[
                    { id: 'replace', label: busy ? labels.uploading : labels.importReplaceConfirm, icon: 'check', shown: true, disabled: busy, run: () => void open(office) },
                    { id: 'cancel', label: labels.cancel, icon: 'close', shown: true, disabled: busy, run: () => setAsked(false) },
                ]} />
            </>
            : <RailActions label={labels.uploadModel} actions={[
                ...(office ? [{ id: 'office', label: labels.importOffice, icon: 'home', shown: true, disabled: busy, run: () => setAsked(true) }] : []),
                { id: 'place', label: busy ? labels.uploading : labels.importPlace, icon: 'three-d', shown: true, disabled: busy, run: () => void place() },
            ]} />}
        {error && <p className="aw-rd-error" role="alert">{error}</p>}
    </div>;
}

export interface RoomImportPageProps {
    designer: FurnitureDesigner;
    palette: RoomPalette;
    labels: RoomDesignerLabels;
    ports: Pick<RoomDesignerPorts, 'upload'>;
    onClose(): void;
    /** An office was read from the file and its models are stored: this is the room now. */
    onOpened(design: CanvasRoomDesign, dropped: number): void;
}

/** Bring in a 3D file: choose or drop it, see it at its real size, then place it as a piece or open the office it holds. */
export function RoomImportPage({ onClose, ...props }: RoomImportPageProps) {
    const { labels, palette } = props;
    const input = useRef<HTMLInputElement>(null);
    const [over, setOver] = useState(false);
    const { state, open } = useModelImport();
    const drag = (event: DragEvent, inside: boolean) => { event.preventDefault(); event.stopPropagation(); setOver(inside); };

    return <RoomRailPage title={labels.uploadModel} back={labels.back} onClose={onClose}>
        <div className="aw-rd-sect">
            <button type="button" className="aw-rd-drop" data-over={over || undefined} onClick={() => input.current?.click()}
                onDragOver={(event) => drag(event, true)} onDragLeave={(event) => drag(event, false)}
                onDrop={(event) => { drag(event, false); const file = event.dataTransfer.files[0]; if (file) open(file); }}>
                {state.step === 'choose' ? labels.importDrop : labels.importAnother}
            </button>
            <p className="aw-rd-hint">{labels.uploadModelHint}</p>
            <input ref={input} className="aw-rd-file" type="file" accept={MODEL_ACCEPT} aria-label={labels.uploadModel}
                onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) open(file); }} />
            {state.step === 'reading' && <p className="aw-rd-status" role="status">{labels.importReading}</p>}
            {state.step === 'refused' && <p className="aw-rd-error" role="alert"><strong>{state.name}</strong><br />{refusalText(state.error, labels) ?? labels.refusal.malformed}</p>}
            {state.step === 'read' && <ModelFacts name={state.file.name} model={state.model} palette={palette} labels={labels} />}
        </div>
        {/* Keyed by its file: a question or an error about the last one is not about this one. */}
        {state.step === 'read' && <ImportChoices key={`${state.file.name}|${state.file.lastModified}|${state.file.size}`} {...props} file={state.file} model={state.model}
            office={officeOfTwin(state.model.twin)} onPlaced={onClose} />}
    </RoomRailPage>;
}
