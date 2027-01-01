import { Suspense, lazy, useRef, useState } from 'react';
import { ROOM_FURNITURE_SPECS, ROOM_ROTATE_STEP, roomPieceChildren, type CanvasRoomDesign, type RoomFurniture } from '@builderforce/creation-canvas-contract';
import { IconBarDanger } from '@builderforce/design-system/react';
import { hexColor } from '@builderforce/design-system/tokens';
import { FURNITURE_ROLE } from '@builderforce/stage3d/kit';
import type { RoomPalette } from '@builderforce/stage3d';
import { PictureAddressField } from './PictureAddressField';
import { PieceBindingField } from './PieceBindingField';
import { PiecePlacementFields } from './PiecePlacementFields';
import { RailActions, RailAnswer, type RailAction } from './railParts';
import { roomPieceNames, uploadFailureText } from './roomWords';
import type { RoomView } from './roomView';
import type { FurnitureDesigner } from './useFurnitureDesigner';
import type { RoomDesignerLabels, RoomDesignerPorts } from './roomDesignerTypes';

const ModelProblem = lazy(() => import('./PieceModelProblem'));

interface PieceProps {
    item: RoomFurniture;
    designer: FurnitureDesigner;
    labels: RoomDesignerLabels;
}

/** Its colour, and the picture on it. A picture is stored by the host (`ports.upload`) and referenced by URL — never inlined. */
function PieceLooks({ item, designer, labels, palette, upload }: PieceProps & { palette: RoomPalette; upload: RoomDesignerPorts['upload'] }) {
    const imageInput = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { locked, patchSelected } = designer;
    const spec = ROOM_FURNITURE_SPECS[item.kind];

    const uploadImage = async (file: File) => {
        // The piece it started on, patched on the design as it is when the upload lands (`patchPiece` reads the latest one).
        const pieceId = item.id;
        setBusy(true);
        setError(null);
        try {
            const url = await upload(file);
            if (url) designer.patchPiece(pieceId, { imageUrl: url });
            else setError(labels.uploadFailed);
        } catch (reason) {
            console.error('[room] the picture could not be stored', reason);
            setError(uploadFailureText(reason, labels));
        }
        setBusy(false);
    };
    return <>
        <label className="aw-rd-field">
            <span>{labels.color}</span>
            <span className="aw-rd-row">
                <input type="color" disabled={locked} value={hexColor(item.color ?? spec.color ?? palette[FURNITURE_ROLE[item.kind]])} onChange={(event) => patchSelected({ color: event.target.value })} />
                {item.color && <button type="button" className="ds-btn sm" disabled={locked} onClick={() => patchSelected({ color: undefined })}>{labels.resetColor}</button>}
            </span>
        </label>
        {spec.takesImage && <>
            <PictureAddressField value={item.imageUrl} disabled={locked} labels={labels} onCommit={(imageUrl) => designer.patchPiece(item.id, { imageUrl })} />
            <div className="aw-rd-row">
                <button type="button" className="ds-btn sm" disabled={busy || locked} onClick={() => imageInput.current?.click()}>{busy ? labels.uploading : labels.uploadImage}</button>
                {item.imageUrl && <button type="button" className="ds-btn sm" disabled={locked} onClick={() => patchSelected({ imageUrl: undefined })}>{labels.clearImage}</button>}
            </div>
            <input ref={imageInput} className="aw-rd-file" type="file" accept="image/*" aria-label={labels.uploadImage}
                onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadImage(file); }} />
            {error && <RailAnswer failed>{error}</RailAnswer>}
        </>}
    </>;
}

/** Enter it, put it inside another or take it out, turn it: the icons over its fields. */
function PieceActions({ item, design, designer, labels, view, onPutInside }: PieceProps & { design: CanvasRoomDesign; view: RoomView | undefined; onPutInside(): void }) {
    const { locked } = designer;
    const turn = (delta: number) => () => designer.rotateSelected(delta);
    const nested = item.parentId !== undefined;
    const actions: RailAction[] = [
        ...(view && view.inside !== item.id && roomPieceChildren(design, item.id).length ? [{ id: 'enter', label: labels.enter, icon: 'enter', run: () => view.enter(item.id) }] : []),
        ...(design.furniture.length > 1 ? [{ id: 'putInside', label: labels.putInside, icon: 'folder', disabled: locked, run: onPutInside }] : []),
        ...(nested ? [{ id: 'takeOut', label: labels.takeOut, icon: 'sign-out', disabled: locked, run: () => { designer.nestSelected(null); } }] : []),
        ...(ROOM_FURNITURE_SPECS[item.kind].wallMounted ? [] : [
            { id: 'turnLeft', label: labels.rotateLeft, icon: 'chevron-left', disabled: locked, run: turn(-ROOM_ROTATE_STEP) },
            { id: 'turnRight', label: labels.rotateRight, icon: 'chevron-right', disabled: locked, run: turn(ROOM_ROTATE_STEP) },
        ]),
    ];
    return <RailActions label={labels.pieceActions} actions={actions} />;
}

/**
 * THE SELECTED PIECE — where it is, how big, what it is inside, whom it belongs to, how it looks; and, folded away, its removal.
 * Every control writes through the designer (`useFurnitureDesigner`) and so through the contract's own mutations. A piece on a locked
 * layer shows all of it and changes none of it.
 */
export function RoomPieceInspector({ designer, design, view, palette, labels, ports }: {
    designer: FurnitureDesigner;
    design: CanvasRoomDesign;
    view?: RoomView | undefined;
    palette: RoomPalette;
    labels: RoomDesignerLabels;
    ports: Pick<RoomDesignerPorts, 'upload' | 'bindings' | 'readModel'>;
}) {
    const inside = useRef<HTMLSelectElement>(null);
    const item = designer.selected;
    if (!item) return <p className="aw-rd-hint">{labels.noSelection}</p>;
    const names = roomPieceNames(design, labels);
    const piece = { item, designer, labels };
    return <>
        <strong>{names.get(item.id)}</strong>
        {designer.locked && <p className="aw-rd-warn" role="status">{labels.pieceLocked}</p>}
        {item.model && ports.readModel && <Suspense fallback={null}><ModelProblem model={item.model} readModel={ports.readModel} labels={labels} /></Suspense>}
        <PieceActions {...piece} design={design} view={view} onPutInside={() => inside.current?.focus()} />
        {/* Keyed by the piece: a number half typed, or a refusal, is not the next piece's. */}
        <PiecePlacementFields key={item.id} {...piece} design={design} names={names} insideRef={inside} />
        {ports.bindings && <PieceBindingField binding={item.binding} disabled={designer.locked} load={ports.bindings} labels={labels} onCommit={(binding) => designer.patchSelected({ binding })} />}
        <PieceLooks key={`looks-${item.id}`} {...piece} palette={palette} upload={ports.upload} />
        <IconBarDanger block label={labels.danger} items={[{ id: 'remove', label: labels.remove, icon: 'trash', disabled: designer.locked, run: designer.removeSelected }]} />
    </>;
}
