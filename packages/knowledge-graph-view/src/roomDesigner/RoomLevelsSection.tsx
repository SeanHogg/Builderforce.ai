import { IconBar } from '@builderforce/design-system/react';
import {
    ROOM_LEVEL_LIMITS, addRoomLevel, canMoveRoomLevel, moveRoomLevel, removeRoomLevel, renameRoomLevel, resizeRoomLevel, roomLevelPieces,
    type CanvasRoomDesign, type RoomLevel,
} from '@builderforce/creation-canvas-contract';
import { fillTemplate } from '../template';
import { NumberField } from './NumberField';
import { DangerZone, IconToggle, NameField } from './railParts';
import type { RoomDesignerLabels } from './roomDesignerTypes';
import type { RoomFullness } from './RoomStructureSections';
import type { RoomLevelChoice, RoomView } from './roomView';
import type { FurnitureDesigner } from './useFurnitureDesigner';

interface SectionProps {
    design: CanvasRoomDesign;
    designer: FurnitureDesigner;
    /** The level the World shows. Absent ⇒ no Show. */
    view: RoomView | undefined;
    labels: RoomDesignerLabels;
}

/** Shows this storey with those above it hidden; pressed again, the whole building. */
function ShowLevel({ name, level, view, labels }: { name: string; level: RoomLevelChoice; view: RoomView | undefined; labels: RoomDesignerLabels }) {
    if (!view) return null;
    const on = view.level === level;
    return <IconToggle item={{ label: fillTemplate(labels.showLevel, { name }), icon: 'eye' }} on={on} onToggle={() => view.showLevel(on ? undefined : level)} />;
}

function LevelRow({ level, design, designer, view, labels }: SectionProps & { level: RoomLevel }) {
    const { id, name } = level;
    const pieces = roomLevelPieces(design, id).length;
    return <li className="aw-rd-entry">
        <div className="aw-rd-row">
            <NameField label={fillTemplate(labels.nameOf, { name })} value={name} onCommit={(next) => designer.editRoom((room) => renameRoomLevel(room, id, next))} />
            <ShowLevel name={name} level={id} view={view} labels={labels} />
            <IconBar className="aw-rd-icons" mode="actions" label={name} value={null} items={[
                { id: 'up', label: fillTemplate(labels.moveUp, { name }), icon: 'arrow-up', disabled: !canMoveRoomLevel(design, id, 1) },
                { id: 'down', label: fillTemplate(labels.moveDown, { name }), icon: 'chevron-down', disabled: !canMoveRoomLevel(design, id, -1) },
            ]} onPick={(to) => designer.editRoom((room) => moveRoomLevel(room, id, to === 'up' ? 1 : -1))} />
        </div>
        <NumberField label={labels.levelHeight} value={level.height} min={ROOM_LEVEL_LIMITS.minHeight} max={ROOM_LEVEL_LIMITS.maxHeight} step={0.1}
            onCommit={(height) => designer.editRoom((room) => resizeRoomLevel(room, id, height))} />
        <DangerZone title={labels.danger}>
            {pieces > 0 && <p className="aw-rd-hint">{fillTemplate(labels.levelNotEmpty, { n: pieces })}</p>}
            <button type="button" className="ds-btn sm danger" disabled={pieces > 0} onClick={() => designer.editRoom((room) => removeRoomLevel(room, id))}>
                {fillTemplate(labels.deleteThis, { name })}
            </button>
        </DangerZone>
    </li>;
}

/** The building's storeys, the highest first, as they stand. The ground has no height of its own: its walls do. */
export function RoomLevelsSection({ full, onAdded, ...props }: SectionProps & RoomFullness) {
    const { design, designer, view, labels } = props;
    const levels = [...(design.levels ?? [])].sort((a, b) => b.elevation - a.elevation);
    const above = levels.filter((level) => level.elevation >= 0);
    const below = levels.filter((level) => level.elevation < 0);
    const add = (where: 'above' | 'below') => {
        // The ground is the first storey, so the level on top of it is the second.
        const name = where === 'above' ? fillTemplate(labels.levelName, { n: above.length + 2 }) : fillTemplate(labels.basementName, { n: below.length + 1 });
        const made = addRoomLevel(design, { name, below: where === 'below' });
        onAdded(made !== null);
        if (!made) return;
        designer.editRoom((room) => addRoomLevel(room, { name, below: where === 'below' })?.design ?? room);
        view?.showLevel(made.level.id);
    };
    return <section className="aw-rd-sect" data-testid="room-levels">
        <h4>{labels.levels}</h4>
        <IconBar className="aw-rd-icons" mode="actions" label={labels.levels} value={null} onPick={(id) => add(id as 'above' | 'below')} items={[
            { id: 'above', label: labels.addLevel, icon: 'plus' }, { id: 'below', label: labels.addBasement, icon: 'drop-to-layers' },
        ]} />
        {full && <p className="aw-rd-error" role="alert">{labels.noMore}</p>}
        {levels.length > 0 && <ul className="aw-rd-entries">
            {above.map((level) => <LevelRow key={level.id} {...props} level={level} />)}
            <li className="aw-rd-entry"><div className="aw-rd-row">
                <strong className="aw-rd-name">{labels.ground}</strong>
                <ShowLevel name={labels.ground} level={null} view={view} labels={labels} />
            </div></li>
            {below.map((level) => <LevelRow key={level.id} {...props} level={level} />)}
        </ul>}
    </section>;
}
