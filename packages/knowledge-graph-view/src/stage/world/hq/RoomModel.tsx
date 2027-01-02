/**
 * An uploaded model in the World's room. When its file cannot be shown, the caption on its box says the reason the Room design tab
 * gives for the same file (`WorldRoom.modelProblem`), and the general words only when there is none.
 */

import { useMemo } from 'react';
import { uploadedModelRenderer, useUploadedModel, type ReadModelFile, type RenderFurnitureModel, type RoomFurnitureModelArgs, type UploadedModelWords } from '@builderforce/stage3d';
import type { AgentWorldCopy, WorldRoom } from '../../../viewSpec/agentWorldTypes';

type Problem = WorldRoom['modelProblem'];
type RoomModelProps = RoomFurnitureModelArgs & { readFile: ReadModelFile; words: UploadedModelWords; problem: Problem };

function RoomModel({ readFile, words, problem, ...args }: RoomModelProps) {
    // The file is read once: this and the model drawn below hold the same one.
    const read = useUploadedModel(readFile, args.model);
    const failed = (read?.model === null && problem?.(read.error)) || words.failed;
    const draw = useMemo(() => uploadedModelRenderer(readFile, { ...words, failed }), [readFile, words, failed]);
    return <>{draw(args)}</>;
}

/** `RoomFurnitureLayer`'s `renderModel` for the World's room. Keep it between renders. */
export const roomModelRenderer = (readFile: ReadModelFile, words: UploadedModelWords, problem?: Problem): RenderFurnitureModel =>
    // Keyed by its file: another model in the same piece starts over.
    (args) => <RoomModel key={args.model.url} readFile={readFile} words={words} problem={problem} {...args} />;

/** How this World draws an uploaded model, in its room and on a plinth alike. Undefined for a host that cannot read files. */
export function useRoomModelRenderer(room: Pick<WorldRoom, 'readModel' | 'modelProblem'> | undefined, { modelLoading: loading, modelFailed: failed }: Pick<AgentWorldCopy, 'modelLoading' | 'modelFailed'>): RenderFurnitureModel | undefined {
    const { readModel, modelProblem } = room ?? {};
    return useMemo(() => readModel && roomModelRenderer(readModel, { loading, failed }, modelProblem), [readModel, loading, failed, modelProblem]);
}
