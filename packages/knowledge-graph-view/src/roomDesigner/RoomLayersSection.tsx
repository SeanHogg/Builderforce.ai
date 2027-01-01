import { memo } from 'react';
import { IconBar } from '@builderforce/design-system/react';
import { addRoomLayer, removeRoomLayer, updateRoomLayer, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { fillTemplate } from '../template';
import { DangerZone, IconToggle, NameField } from './railParts';
import type { RoomDesignerLabels } from './roomDesignerTypes';
import type { RoomFullness } from './RoomStructureSections';
import type { FurnitureDesigner } from './useFurnitureDesigner';

/** The room's layers: pieces to hide or lock together (the network gear, the seating). A locked one cannot be deleted. */
export function RoomLayersSection({ design, designer, labels, full, onAdded }: { design: CanvasRoomDesign; designer: FurnitureDesigner; labels: RoomDesignerLabels } & RoomFullness) {
    const layers = design.layers ?? [];
    const add = () => {
        const name = fillTemplate(labels.layerName, { n: layers.length + 1 });
        onAdded(addRoomLayer(design, name) !== null);
        designer.editRoom((room) => addRoomLayer(room, name)?.design ?? room);
    };
    return <section className="aw-rd-sect" data-testid="room-layers">
        <h4>{labels.layers}</h4>
        <IconBar className="aw-rd-icons" mode="actions" label={labels.layers} value={null} onPick={add} items={[{ id: 'add', label: labels.addLayer, icon: 'plus' }]} />
        {full && <p className="aw-rd-error" role="alert">{labels.noMore}</p>}
        {layers.length === 0 && <p className="aw-rd-hint">{labels.layersHint}</p>}
        {layers.length > 0 && <ul className="aw-rd-entries">
            {layers.map((layer) => <LayerRow key={layer.id} layer={layer} labels={labels} editRoom={designer.editRoom} />)}
        </ul>}
    </section>;
}

const LayerRow = memo(function LayerRow({ layer, labels, editRoom }: {
    layer: NonNullable<CanvasRoomDesign['layers']>[number];
    labels: RoomDesignerLabels;
    editRoom: FurnitureDesigner['editRoom'];
}) {
    const { id, name, visible, locked } = layer;
    return <li className="aw-rd-entry">
        <div className="aw-rd-row">
            <NameField label={fillTemplate(labels.nameOf, { name })} value={name} onCommit={(next) => editRoom((room) => updateRoomLayer(room, id, { name: next }))} />
            <IconToggle item={{ label: fillTemplate(labels.layerVisible, { name }), icon: 'eye' }} on={visible}
                onToggle={() => editRoom((room) => updateRoomLayer(room, id, { visible: !visible }))} />
            <IconToggle item={{ label: fillTemplate(labels.layerLocked, { name }), icon: 'lock' }} on={locked}
                onToggle={() => editRoom((room) => updateRoomLayer(room, id, { locked: !locked }))} />
        </div>
        <DangerZone title={labels.danger}>
            {locked && <p className="aw-rd-hint">{labels.layerIsLocked}</p>}
            <button type="button" className="ds-btn sm danger" disabled={locked} onClick={() => editRoom((room) => removeRoomLayer(room, id))}>
                {fillTemplate(labels.deleteThis, { name })}
            </button>
        </DangerZone>
    </li>;
});
