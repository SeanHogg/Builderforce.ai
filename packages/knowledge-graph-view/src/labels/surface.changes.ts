/** The Changes sheet's words (what the agent is writing right now): the interface and its English defaults (a host overrides them per key). */

export interface ChangesLabels {
    /** `{count}`; `{files}` is `fileOne` / `fileMany`; `{id}`; `{agent}`; `{ticket}`. */
    changes: Record<
        'chipTitle' | 'writing' | 'finished' | 'fileOne' | 'fileMany' | 'chipWriting' | 'statusAdded' | 'statusModified' | 'statusDeleted' | 'statusRenamed'
        | 'sourceWorkingTree' | 'sourceCloud' | 'empty' | 'ticket' | 'showInPicture' | 'openDiff' | 'openBranch' | 'newFile' | 'loadingDiff' | 'noDiff' | 'diffFailed'
        | 'keepTitle' | 'keepBody' | 'keepAction' | 'lightsEdits' | 'lightsClosed' | 'lightsNeedStage' | 'lightsStageFailed',
        string
    >;
}

export const CHANGES_DEFAULTS: ChangesLabels = {
    changes: {
        chipTitle: 'Changes: what the agent has written and not yet committed',
        writing: 'Agent writing',
        finished: 'Run finished',
        fileOne: '1 file',
        fileMany: '{count} files',
        chipWriting: 'Agent writing · {files}',
        statusAdded: 'added',
        statusModified: 'changed',
        statusDeleted: 'deleted',
        statusRenamed: 'renamed',
        sourceWorkingTree: 'From this folder’s working tree, not yet committed.',
        sourceCloud: 'From the cloud runs on this project’s tickets.',
        lightsEdits: 'Edited shapes are lit in the picture.',
        lightsClosed: 'Close the comparison to light the edited shapes in the picture.',
        lightsNeedStage: 'Open a 3D or map view to see the edited shapes lit in the picture.',
        lightsStageFailed: 'The picture can’t be drawn here, so edited shapes aren’t lit.',
        empty: 'Nothing written yet. When an agent edits a file it shows here, and in the picture.',
        ticket: 'Ticket #{id}',
        showInPicture: 'Show in the picture',
        openDiff: 'Open the diff',
        openBranch: 'Open on the branch',
        newFile: 'New file: in the picture after the next review',
        loadingDiff: 'Loading the diff…',
        noDiff: 'No diff to show for this file.',
        diffFailed: 'The diff could not be read.',
        keepTitle: 'Keep the review current',
        keepBody: 'The answers were read before these edits.',
        keepAction: 'Update review · {files}',
    },
};
