import { useRef, useState } from 'react';
import { ROOM_FURNITURE_SPECS, ROOM_ROTATE_STEP, type RoomFurniture } from '@builderforce/creation-canvas-contract';
import { hexColor } from '@builderforce/design-system/tokens';
import { FURNITURE_ROLE } from '@builderforce/stage3d/kit';
import type { RoomPalette } from '@builderforce/stage3d';
import type { FurnitureDesigner } from './useFurnitureDesigner';
import type { RoomDesignerLabels, RoomDesignerPorts } from './roomDesignerTypes';

/** The axes a piece can be stretched along, by what kind of piece it is. */
function stretchAxes(item: RoomFurniture): ReadonlyArray<{ axis: 0 | 1 | 2; labelKey: 'pieceWidth' | 'pieceHeight' | 'pieceDepth' }> {
    // A board on a wall is as wide and as tall as you like; its depth is its frame.
    if (ROOM_FURNITURE_SPECS[item.kind].wallMounted) return [{ axis: 0, labelKey: 'pieceWidth' }, { axis: 1, labelKey: 'pieceHeight' }];
    // Everything on the floor keeps its height — a taller table is not a table.
    return [{ axis: 0, labelKey: 'pieceWidth' }, { axis: 2, labelKey: 'pieceDepth' }];
}

const SCALE_MIN = 0.3;
const SCALE_MAX = 4;

/**
 * THE SELECTED PIECE — turn it, stretch it, colour it, put a picture on it, remove it. Every control writes through the designer
 * (`useFurnitureDesigner`) and so through the contract's own mutations. A picture is stored by the host (`ports.upload`) and
 * referenced by URL — never inlined into the design.
 */
export function RoomPieceInspector({ designer, palette, labels, ports }: {
    designer: FurnitureDesigner;
    palette: RoomPalette;
    labels: RoomDesignerLabels;
    ports: Pick<RoomDesignerPorts, 'upload'>;
}) {
    const imageInput = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const item = designer.selected;

    if (!item) return <p className="aw-rd-hint">{labels.noSelection}</p>;
    const spec = ROOM_FURNITURE_SPECS[item.kind];
    const colour = hexColor(item.color ?? spec.color ?? palette[FURNITURE_ROLE[item.kind]]);

    const uploadImage = async (file: File) => {
        // The piece it started on, patched on the design as it is when the upload lands (`patchPiece` reads the latest one).
        const pieceId = item.id;
        setBusy(true);
        setError(null);
        const url = await ports.upload(file);
        setBusy(false);
        if (url) designer.patchPiece(pieceId, { imageUrl: url });
        else setError(labels.uploadFailed);
    };

    return <>
        <strong>{labels.kind[item.kind]}</strong>
        {!spec.wallMounted && <div className="aw-rd-row">
            <button type="button" className="ds-btn sm" onClick={() => designer.rotateSelected(-ROOM_ROTATE_STEP)}>{labels.rotateLeft}</button>
            <button type="button" className="ds-btn sm" onClick={() => designer.rotateSelected(ROOM_ROTATE_STEP)}>{labels.rotateRight}</button>
        </div>}
        {stretchAxes(item).map(({ axis, labelKey }) => (
            <label key={axis} className="aw-rd-field">
                <span>{labels[labelKey]}</span>
                <input type="range" min={SCALE_MIN} max={SCALE_MAX} step={0.05} value={item.scale[axis]} onChange={(event) => {
                    const next: [number, number, number] = [...item.scale];
                    next[axis] = Number(event.target.value);
                    designer.patchSelected({ scale: next });
                }} />
            </label>
        ))}
        <label className="aw-rd-field">
            <span>{labels.color}</span>
            <span className="aw-rd-row">
                <input type="color" value={colour} onChange={(event) => designer.patchSelected({ color: event.target.value })} />
                {item.color && <button type="button" className="ds-btn sm" onClick={() => designer.patchSelected({ color: undefined })}>{labels.resetColor}</button>}
            </span>
        </label>
        {spec.takesImage && <>
            <label className="aw-rd-field">
                <span>{labels.image}</span>
                <input type="url" inputMode="url" value={item.imageUrl ?? ''} placeholder={labels.imagePlaceholder}
                    onChange={(event) => designer.patchSelected({ imageUrl: event.target.value.trim() || undefined })} />
            </label>
            <div className="aw-rd-row">
                <button type="button" className="ds-btn sm" disabled={busy} onClick={() => imageInput.current?.click()}>{busy ? labels.uploading : labels.uploadImage}</button>
                {item.imageUrl && <button type="button" className="ds-btn sm" onClick={() => designer.patchSelected({ imageUrl: undefined })}>{labels.clearImage}</button>}
            </div>
            <input ref={imageInput} className="aw-rd-file" type="file" accept="image/*" aria-label={labels.uploadImage}
                onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void uploadImage(file); }} />
            {error && <p className="aw-rd-error" role="alert">{error}</p>}
        </>}
        <button type="button" className="ds-btn sm danger" onClick={designer.removeSelected}>{labels.remove}</button>
    </>;
}
