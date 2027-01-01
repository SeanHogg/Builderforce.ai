/**
 * Why the picked piece is a plain box and not its uploaded model: a room keeps a piece whose file the engine will not open. The file is
 * read once, by the room or by this. Its own file, so the 3D engine is loaded with the first uploaded model that is picked.
 */

import type { RoomFurnitureModel } from '@builderforce/creation-canvas-contract';
import { useUploadedModel, type ReadModelFile } from '@builderforce/stage3d';
import { fillTemplate } from '../template';
import { refusalText } from './roomWords';
import type { RoomDesignerLabels } from './roomDesignerTypes';

export default function PieceModelProblem({ model, readModel, labels }: { model: RoomFurnitureModel; readModel: ReadModelFile; labels: RoomDesignerLabels }) {
    const read = useUploadedModel(readModel, model);
    // A file that did not arrive is no fault of the model's, and a plain box all the same.
    const reason = read && read.model === null ? refusalText(read.error, labels) ?? fillTemplate(labels.exportOmittedModel, { name: labels.kind.model }) : null;
    return reason && <p className="aw-rd-warn" role="status">{reason}</p>;
}
