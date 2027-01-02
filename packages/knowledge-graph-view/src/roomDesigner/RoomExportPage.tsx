import { useEffect, useRef, useState } from 'react';
import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '@builderforce/stage3d';
import type { TwinPiecePrivate, TwinScope } from '@builderforce/stage3d/models';
import { readThemeColors, readWorldColors } from '../scene/themeColors';
import { movedCityThings } from '../stage/world/worldFile/cityThings';
import { fillTemplate } from '../template';
import { RailActions } from './railParts';
import type { RoomExportFile, RoomExportProgress } from './roomExport';
import { RoomRailPage } from './RoomRailPage';
import { megabytes, refusalText, roomPieceNames } from './roomWords';
import type { RoomDesignerLabels, RoomDesignerPorts, RoomSurroundings } from './roomDesignerTypes';

const WHAT = ['office', 'world', 'level', 'piece'] as const;
type What = (typeof WHAT)[number];
const WHAT_LABEL = { office: 'exportOffice', world: 'exportWorld', level: 'exportLevel', piece: 'exportPiece' } as const satisfies Record<What, keyof RoomDesignerLabels>;

type State = { step: 'choose' } | { step: 'failed'; message: string } | RoomExportProgress | { step: 'ready'; file: RoomExportFile; fileName: string };

/** The select's value for the ground, which has no level id. */
const GROUND = '';

/** The `.glb` name for what is exported. */
const fileNameOf = (name: string): string => `${name.replace(/[^\w-]+/g, '-').toLowerCase() || 'office'}.glb`;

const WITHHELD = [
    ['unnamed', 'exportOmittedNames'], ['privateFiles', 'exportOmittedFiles'], ['untitled', 'exportOmittedTitles'], ['others', 'exportOmittedSessions'],
    ['city', 'exportOmittedCity'],
] as const satisfies readonly [keyof RoomExportFile['withheld'], keyof RoomDesignerLabels][];

/** What the file does not hold, in words, so a person reads it before the file goes anywhere. */
function LeftOut({ file, names, labels }: { file: RoomExportFile; names: ReadonlyMap<string, string>; labels: RoomDesignerLabels }) {
    const field = (key: string) => (Object.hasOwn(labels.twinField, key) ? labels.twinField[key as TwinPiecePrivate] : key);
    const lines = [
        ...file.omitted.map((part) => fillTemplate(labels.exportOmittedField, { name: names.get(part.id) ?? part.id, field: field(part.field) })),
        ...file.unread.map((id) => fillTemplate(labels.exportOmittedModel, { name: names.get(id) ?? id })),
        ...file.bare.map((name) => fillTemplate(labels.exportOmittedCreation, { name })),
        ...WITHHELD.flatMap(([key, label]) => (file.withheld[key] ? [fillTemplate(labels[label], { n: file.withheld[key] })] : [])),
    ];
    return <>
        <h4>{labels.exportOmitted}</h4>
        {lines.length
            ? <ul className="aw-rd-list">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
            : <p className="aw-rd-hint">{labels.exportNothingOmitted}</p>}
        {file.warnings.length > 0 && <>
            <h4>{labels.importNotes}</h4>
            <ul className="aw-rd-list">{file.warnings.map((warning) => <li key={warning}>{labels.warning[warning]}</li>)}</ul>
        </>}
    </>;
}

export interface RoomExportPageProps {
    design: CanvasRoomDesign;
    /** The file's name, and the name the office goes by in it. */
    title: string;
    /** The picked piece: the one offered first. */
    picked: string | null;
    surroundings?: RoomSurroundings | undefined;
    palette: RoomPalette;
    labels: RoomDesignerLabels;
    ports: Pick<RoomDesignerPorts, 'readModel' | 'saveFile'>;
    onClose(): void;
}

/** Take the office out as a 3D file: choose how much of it, see what stays behind, then save it. */
export function RoomExportPage({ design, title, picked, surroundings, palette, labels, ports, onClose }: RoomExportPageProps) {
    const levels = design.levels ?? [];
    const names = roomPieceNames(design, labels);
    const offered: Record<What, boolean> = { office: true, world: !!surroundings, level: levels.length > 0, piece: design.furniture.length > 0 };
    const [what, setWhat] = useState<What>('office');
    const [level, setLevel] = useState(GROUND);
    const [piece, setPiece] = useState(picked ?? design.furniture[0]?.id ?? '');
    const [withoutCity, setWithoutCity] = useState(false);
    const [state, setState] = useState<State>({ step: 'choose' });
    const job = useRef<AbortController | null>(null);
    const page = useRef<HTMLDivElement>(null);
    useEffect(() => () => job.current?.abort(), []);

    /** Another choice makes the written file another one's: start over. */
    const reset = () => { job.current?.abort(); job.current = null; setState({ step: 'choose' }); };
    const scope: TwinScope = what === 'level' ? { kind: 'level', levelId: level || null } : what === 'piece' ? { kind: 'piece', pieceId: piece } : { kind: 'world' };
    const named = what === 'level' ? levels.find((entry) => entry.id === level)?.name ?? labels.ground : what === 'piece' ? names.get(piece) ?? title : title;

    const prepare = async () => {
        reset();
        const mine = new AbortController();
        job.current = mine;
        const show = (next: State) => { if (!mine.signal.aborted) setState(next); };
        show({ step: 'writing' });
        try {
            const { exportRoom } = await import('./roomExport');
            // The World goes out in the colours of the theme on show.
            const el = page.current, around = what === 'world' && surroundings && el ? { ...surroundings, withoutCity, paint: { colors: readThemeColors(el), world: readWorldColors(el) } } : undefined;
            const file = await exportRoom({ design, scope, name: named, pieceNames: names, palette, readModel: ports.readModel, around }, mine.signal, show);
            show({ step: 'ready', file, fileName: fileNameOf(named) });
        } catch (error) {
            if (mine.signal.aborted) return;
            console.error('[room] the 3D file could not be written', error);
            show({ step: 'failed', message: refusalText(error, labels) ?? labels.exportFailed });
        }
    };
    const working = state.step === 'reading' || state.step === 'writing';

    return <RoomRailPage title={labels.exportModel} back={labels.back} onClose={onClose}>
        <div ref={page} className="aw-rd-sect">
            <p className="aw-rd-hint">{labels.exportHint}</p>
            <fieldset className="aw-rd-choices" disabled={working}>
                <legend>{labels.exportWhat}</legend>
                {WHAT.filter((id) => offered[id]).map((id) => <label key={id}>
                    <input type="radio" name="aw-rd-what" checked={what === id} onChange={() => { reset(); setWhat(id); }} />
                    <span>{labels[WHAT_LABEL[id]]}</span>
                </label>)}
            </fieldset>
            {what === 'world' && <p className="aw-rd-hint">{labels.exportWorldHint}</p>}
            {what === 'world' && surroundings?.layout && movedCityThings(surroundings.layout) > 0 && <fieldset className="aw-rd-choices" disabled={working}>
                <legend>{labels.exportCityHint}</legend>
                <label>
                    <input type="checkbox" checked={withoutCity} onChange={(event) => { reset(); setWithoutCity(event.target.checked); }} />
                    <span>{labels.exportWithoutCity}</span>
                </label>
            </fieldset>}
            {what === 'level' && <label className="aw-rd-field"><span>{labels.exportWhich}</span>
                <select value={level} disabled={working} onChange={(event) => { reset(); setLevel(event.target.value); }}>
                    <option value={GROUND}>{labels.ground}</option>
                    {levels.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                </select></label>}
            {what === 'piece' && <label className="aw-rd-field"><span>{labels.exportWhich}</span>
                <select value={piece} disabled={working} onChange={(event) => { reset(); setPiece(event.target.value); }}>
                    {design.furniture.map(({ id }) => <option key={id} value={id}>{names.get(id)}</option>)}
                </select></label>}
            {working
                ? <div className="aw-rd-row">
                    <p className="aw-rd-status" role="status">{state.step === 'reading' ? fillTemplate(labels.exportReading, { n: state.n, total: state.total }) : labels.exportWriting}</p>
                    <RailActions label={labels.exportModel} actions={[{ id: 'stop', label: labels.exportStop, icon: 'stop', shown: true, tone: 'danger', run: reset }]} />
                </div>
                : state.step !== 'ready' && <RailActions label={labels.exportModel} actions={[{ id: 'prepare', label: labels.exportPrepare, icon: 'three-d', shown: true, run: () => void prepare() }]} />}
            {state.step === 'failed' && <p className="aw-rd-error" role="alert">{state.message}</p>}
        </div>
        {state.step === 'ready' && <div className="aw-rd-sect">
            <p className="aw-rd-status" role="status">{fillTemplate(labels.exportReady, { size: megabytes(state.file.data.byteLength), triangles: state.file.triangles.toLocaleString() })}</p>
            <LeftOut file={state.file} names={names} labels={labels} />
            <RailActions label={labels.exportModel} actions={[{ id: 'save', label: labels.exportSave, icon: 'download', shown: true, run: () => ports.saveFile?.(state.file.data, state.fileName) }]} />
        </div>}
    </RoomRailPage>;
}
