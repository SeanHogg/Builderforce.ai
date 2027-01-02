import { Fragment, Suspense, lazy, useEffect, useRef, useState, type DragEvent } from 'react';
import { roomFurnitureModel, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '@builderforce/stage3d';
import { FURNITURE_ROLE } from '@builderforce/stage3d/kit';
import type { ImportedModel, TwinDocument } from '@builderforce/stage3d/models';
import { fillTemplate } from '../template';
import { officeOfTwin } from './officeOfTwin';
import { RailActions, RailAnswer } from './railParts';
import { RoomRailPage } from './RoomRailPage';
import { metres, refusalText, uploadFailureText, UploadNeedsAccount } from './roomWords';
import type { RoomDesignerLabels, RoomDesignerPorts, RoomSurroundings } from './roomDesignerTypes';
import type { FurnitureDesigner } from './useFurnitureDesigner';
import { useModelImport } from './useModelImport';
import type { FollowFile } from './useRailWork';
import { useGoneSignal } from './useRoomStay';
import { WorldArrangementSection } from './WorldArrangementSection';

const MODEL_ACCEPT = '.stl,.obj,.gltf,.glb,.step,.stp';
const Preview = lazy(() => import('./RoomModelPreview'));

/** What the file is, before anything is done with it: how it looks, how big it is, and what was changed or guessed. */
function ModelFacts({ name, model, palette, labels }: { name: string; model: ImportedModel; palette: RoomPalette; labels: RoomDesignerLabels }) {
    const { size: [width, height, depth], triangles, warnings, left } = model.report;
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
        {left.length > 0 && <p className="aw-rd-warn">{fillTemplate(labels.importLeftOut, { names: left.join(', ') })}</p>}
        {warnings.length > 0 && <>
            <h4>{labels.importNotes}</h4>
            <ul className="aw-rd-list">{warnings.map((warning) => <li key={warning}>{labels.warning[warning]}</li>)}</ul>
        </>}
    </>;
}

/** The two things a read file can become: one piece, or, when it holds an office of ours, the whole room. */
function ImportChoices({ file, model, office, locked, opensAnywhere, designer, palette, labels, ports, follow, onPlaced, onOpened, onFailed }: {
    file: File;
    model: ImportedModel;
    office: TwinDocument | null;
} & Omit<RoomImportPageProps, 'onClose' | 'surroundings'>) {
    const [asked, setAsked] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    /** Back, another file or another room: what is still uploading is not wanted any more, unless it is an office that opens anywhere. */
    const left = useGoneSignal();
    const attempt = async (carriesOn: boolean, work: (signal: AbortSignal) => Promise<boolean>) => {
        const gone = left.current.signal;
        const { signal, done } = follow(gone, file.name, carriesOn);
        /** Said here, or in the room on show now when the person has gone on. */
        const fail = (why: string) => (gone.aborted ? onFailed(why) : setError(why));
        setBusy(true);
        setError(null);
        try {
            if (await work(signal) || signal.aborted) return;
            fail(labels.uploadFailed);
        } catch (reason) {
            if (signal.aborted) return;
            console.error('[room] the 3D model could not be stored', reason);
            fail(uploadFailureText(reason, labels));
        } finally {
            done();
        }
        setBusy(false);
    };
    const place = () => attempt(false, async (signal) => {
        // A file of ours may be larger than any one piece: said before it is stored, not by a box in the room afterwards.
        (await import('@builderforce/stage3d/models')).withinOnePiece(model.report);
        const url = await ports.upload(file);
        const { format, size } = model.report;
        // As the room keeps it: with an address it may not show, the piece would be a box without a model.
        const stored = roomFurnitureModel({ url, format, size });
        if (!stored || signal.aborted) return false;
        // `add` starts from the latest design, so an edit made while the model uploaded is kept.
        designer.add('model', { model: stored });
        onPlaced(stored.url);
        return true;
    });
    /** An office opens all the same where its models cannot be kept: they are counted as left out. */
    const storeModel = async (signal: AbortSignal, one: File): Promise<string | null> => {
        // No further model is sent once the person has left.
        signal.throwIfAborted();
        try {
            return await ports.upload(one);
        } catch (reason) {
            if (reason instanceof UploadNeedsAccount) return null;
            throw reason;
        }
    };
    const open = (from: TwinDocument) => attempt(opensAnywhere, async (signal) => {
        const { openOffice } = await import('./twinOffice');
        const { design, dropped } = await openOffice(from, { palette, upload: (one) => storeModel(signal, one) });
        if (signal.aborted) return false;
        onOpened(design, dropped, file.name);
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
                ...(locked ? [] : [{ id: 'place', label: busy ? labels.uploading : labels.importPlace, icon: 'three-d', shown: true, disabled: busy, run: () => void place() } as const]),
            ]} />}
        {locked && !office && <p className="aw-rd-hint">{labels.newerVersion}</p>}
        {error && <RailAnswer failed>{error}</RailAnswer>}
    </div>;
}

export interface RoomImportPageProps {
    designer: FurnitureDesigner;
    palette: RoomPalette;
    labels: RoomDesignerLabels;
    ports: Pick<RoomDesignerPorts, 'upload'>;
    /** The World the office stands in, which the arrangement in a World file is for. */
    surroundings?: RoomSurroundings | undefined;
    onClose(): void;
    /** The model is stored and placed as a piece, which is picked: its address. */
    onPlaced(url: string): void;
    /** An office was read from the file and its models are stored: this is the room now. */
    onOpened(design: CanvasRoomDesign, dropped: number, fileName: string): void;
    /** The room on show can only be looked at, so nothing is placed in it. An office in the file still opens. */
    locked: boolean;
    /** An office opens as a room of its own, so it goes on opening when the person goes to another room. */
    opensAnywhere: boolean;
    follow: FollowFile;
    /** It failed after the person had gone to another room: why, in words. */
    onFailed(why: string): void;
}

/** A file that is still being read when the person goes to another room was not chosen for anything yet, so they are told. */
function useReadingFollowed(name: string | null, follow: FollowFile): void {
    useEffect(() => {
        if (name === null) return undefined;
        const left = new AbortController();
        follow(left.signal, name, false);
        return () => left.abort();
    }, [name, follow]);
}

/** Bring in a 3D file: choose or drop it, see it at its real size, then place it as a piece or open the office it holds. */
export function RoomImportPage({ onClose, surroundings, ...props }: RoomImportPageProps) {
    const { labels, palette } = props;
    const input = useRef<HTMLInputElement>(null);
    const [over, setOver] = useState(false);
    const { state, open } = useModelImport();
    useReadingFollowed(state.step === 'reading' ? state.name : null, props.follow);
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
            {state.step === 'refused' && <RailAnswer failed><strong>{state.name}</strong><br />{refusalText(state.error, labels) ?? labels.refusal.malformed}</RailAnswer>}
            {state.step === 'read' && <ModelFacts name={state.file.name} model={state.model} palette={palette} labels={labels} />}
        </div>
        {/* Keyed by its file: a question or an error about the last one is not about this one. */}
        {state.step === 'read' && <Fragment key={`${state.file.name}|${state.file.lastModified}|${state.file.size}`}>
            <ImportChoices {...props} file={state.file} model={state.model} office={officeOfTwin(state.model.twin)} />
            {state.model.twin?.world && <WorldArrangementSection world={state.model.twin.world} fileName={state.file.name} surroundings={surroundings} labels={labels} />}
        </Fragment>}
    </RoomRailPage>;
}
