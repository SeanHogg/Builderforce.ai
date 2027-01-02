/**
 * The Room designer's English words for 3D models and the building's structure: importing and exporting files, levels, layers,
 * nesting and who a piece belongs to. Part of `ROOM_DESIGNER_LABELS_EN`, in a file of their own. `{name}` marks a value filled in by
 * the designer (`fillTemplate`), in every language. The groups are keyed by the codes the engine and the contract answer with, so a
 * new code without a sentence does not compile.
 */

import type { RoomBindingKind, RoomNestingProblem } from '@builderforce/creation-canvas-contract';
import type { ModelRefusal, ModelWarning, TwinPiecePrivate } from '@builderforce/stage3d/models';
import type { ArrangePart, LeftWhy } from '../stage/world/worldFile/arrangement';

const REFUSAL = {
    'too-large': 'This file is {actual} MB. A model may be at most {limit} MB.',
    'too-many-triangles': 'This model has {actual} triangles. A model may have at most {limit}. Simplify it in your 3D tool and export it again.',
    'too-many-nodes': 'This model has {actual} parts. A model may have at most {limit}. Join some of them in your 3D tool and export it again.',
    'too-many-file-parts': 'This file would have {actual} parts. A file may have at most {limit}. Its largest models are: {subject}. Take one out, or join its parts in your 3D tool, and export again.',
    'too-many-pictures': 'This model has {actual} pictures. A model may have at most {limit}. Combine some of them in your 3D tool and export it again.',
    'texture-too-large': 'The largest picture in this model is {actual} pixels wide or high. With as many pictures as it has, the most is {limit}. Make them smaller in your 3D tool and export it again.',
    'too-many-joints': 'The figures in this model have {actual} joints together. A model may have at most {limit}. Remove some of the figures or their joints in your 3D tool and export it again.',
    'too-many-targets': 'One shape in this model has {actual} shape keys. It may have at most {limit}. Remove some of them in your 3D tool and export it again.',
    'too-many-entries': 'This file holds {actual} separate entries. It may hold at most {limit}. Join parts, or leave out animations and notes, in your 3D tool and export it again.',
    'moving-in-office': 'This office holds {actual} shapes with joints or shape keys, which an office file may not. Take them out in your 3D tool and export it again.',
    'too-deep': 'The parts of this model are {actual} levels deep inside one another. The most is {limit}. Flatten them in your 3D tool and export it again.',
    'too-complex': 'Reading this model takes too long. Simplify it in your 3D tool and export it again.',
    'newer-twin': 'A newer version exported this file, and it is too large to place as one piece. Update to open it as an office.',
    'room-pictures-too-large': 'The pictures of all the models in this room are too large together, so this model is a plain box. Make its pictures smaller in your 3D tool, or remove another model.',
    'too-many-file-triangles': 'The models in this file have more than {limit} triangles together. The largest are: {subject}. Take one out, or simplify it in your 3D tool, and export again.',
    'file-pictures-too-large': 'The pictures in this file are too large together. With as many as it has, each may be at most {limit} pixels wide or high. The models with the most are: {subject}. Take one out, or make its pictures smaller in your 3D tool, and export again.',
    'out-of-memory': 'This model is too large for the memory that is free here. Simplify it, or make its pictures smaller, in your 3D tool and export it again.',
    'external-reference': 'This file points to other files. Export it as one file (GLB) and try again.',
    'unsupported-extension': 'This file uses {subject}, which cannot be read here. Export it without compression and try again.',
    'unsupported-format': 'That file is not a 3D model the room can show. Use STL, OBJ, glTF, GLB or STEP.',
    'unreadable-texture': 'A picture in this model cannot be read. Save it as PNG or JPEG in your 3D tool and export it again.',
    malformed: 'This file is damaged or is not what its name says.',
    'no-geometry': 'There is no shape in this file to show.',
} as const satisfies Record<ModelRefusal, string>;

const WARNING = {
    'axis-assumed': 'The file does not say which way is up, so the usual way for its format was taken.',
    'no-units': 'The file does not say how big it is, so it is drawn 1 m along its longest side. Set its size after you place it.',
    'animation-ignored': 'Its animation does not play.',
    'lights-ignored': 'Its lights are left out.',
    'primitive-skipped': 'Loose points and lines are not drawn.',
    'material-simplified': 'Some surfaces look simpler than in the tool that made them.',
    'newer-twin': 'A newer version exported this file, so its levels and pieces cannot be read. It can be placed as one piece.',
    'newer-world': 'A newer version arranged this World, so where its things stand cannot be read. Update to bring that back.',
    'damaged-world': 'Some of where things stand in this World cannot be read, and is left out.',
} as const satisfies Record<ModelWarning, string>;

const ARRANGE_CHANGE = {
    thing: 'Towns, kiosks, landmarks and buildings: {n}', landscape: 'Pieces of the landscape: {n}', session: 'Sessions: {n}', object: 'Objects: {n}',
} as const satisfies Record<ArrangePart, string>;

const ARRANGE_NAMELESS = {
    thing: 'Things without a name here ({n})', landscape: 'Pieces of the landscape ({n})', session: 'Sessions without a name here ({n})', object: 'Objects without a name here ({n})',
} as const satisfies Record<ArrangePart, string>;

const ARRANGE_WHY = {
    gone: 'not in this World any more',
    goneSession: 'not here any more, or you cannot see it',
    notOnBoard: 'not in the session that is open',
    locked: 'locked',
    notYours: 'you may not move it',
    boardReadOnly: 'you can only look at this session',
    noGround: 'its session has no place on the ground here or in the file',
    city: 'this part of the code city is not on show',
    refused: 'somebody changed it meanwhile, or it could not be saved',
} as const satisfies Record<LeftWhy, string>;

const NESTING = {
    'unknown-parent': 'The piece to put it inside is gone.',
    cycle: 'A piece cannot go inside itself, or inside something that is already in it.',
    'too-deep': 'That would be too many pieces inside one another.',
} as const satisfies Record<RoomNestingProblem, string>;

const BINDING_KIND = { person: 'People', agent: 'Agents', meeting: 'Meetings', session: 'Sessions' } as const satisfies Record<RoomBindingKind, string>;

const TWIN_FIELD = {
    name: 'name', imageUrl: 'picture', modelId: 'what it opens', binding: 'who it belongs to', mesh: '3D model',
} as const satisfies Record<TwinPiecePrivate, string>;

export const ROOM_STRUCTURE_LABELS_EN = {
    cancel: 'Cancel',
    back: 'Back',
    undo: 'Undo',
    models: '3D models',
    metres: '{name} (m)',
    pieceName: '{kind} {n}',

    importDrop: 'Choose a file, or drop one here',
    importAnother: 'Choose another file',
    importReading: 'Reading the file…',
    importPreview: 'Preview of {name}',
    importSize: 'Real size',
    importSizeValue: '{width} × {height} × {depth} m',
    importTriangles: 'Triangles',
    importNotes: 'Good to know',
    importPlace: 'Place as a piece',
    importPlaced: 'Your model is in the room, and it is the selected piece.',
    importOffice: 'Open as the office',
    importOfficeHolds: 'This file holds an office. Levels: {levels}. Layers: {layers}. Pieces: {pieces}.',
    importReplace: 'The office opens as a room of its own, and everyone in this session meets in it. A room you already have stays in the list.',
    importReplaceConfirm: 'Open it',
    importOpened: 'The office from the file is open.',
    importBefore: 'The room before it is still in the list below, as it was.',
    importLeft: '“{name}” was not brought in, because you went to another room. Choose the file again.',
    importDropped: 'Left out, because their models could not be stored: {n}.',
    importOutside: 'Pictures and models left out, because they are not your uploads: {n}.',
    replaceFailed: 'The office could not be opened. Try again.',
    importLeftOut: 'Too large, or made to move, so left out of this office: {names}.',
    refusal: REFUSAL,
    warning: WARNING,

    arrangeTitle: 'The arrangement of the World',
    arrangeHolds: 'This file says where things stand. Towns, kiosks and landmarks: {things}. Sessions: {sessions}. Objects: {objects}. Changes to the landscape: {landscape}.',
    arrangeChanges: 'What will change',
    arrangeChange: ARRANGE_CHANGE,
    arrangeTakesAway: 'Decorations that are here and not in the file, and go: {n}',
    arrangeSame: 'Nothing more can change: what may stand as in the file does.',
    arrangeLeft: 'What stays as it is',
    arrangeLeftLine: '{names}: {why}',
    arrangeMore: '{names} and {n} more',
    arrangeNameless: ARRANGE_NAMELESS,
    arrangeWhy: ARRANGE_WHY,
    arrangeRefused: 'Your role in this workspace cannot change where things stand, so nothing is changed.',
    arrangeApply: 'Arrange this World like the file',
    arranging: 'Arranging the World…',
    arrangeDone: 'The World is arranged like the file. One Undo takes all of it back.',
    arrangeFailed: 'That did not work, and nothing was changed. Try again.',

    exportModel: 'Export a 3D model',
    exportHint: 'You get a GLB file. Other 3D tools can show it, and it opens here again as it is now.',
    exportWhat: 'What to export',
    exportOffice: 'The whole office',
    exportWorld: 'The whole World',
    exportWorldHint: 'The office and the World around it in their real shapes: the towns, the landmarks, your sessions, the objects and the landscape. The code city and the lines between objects are not in it. Opened here again, it can put everything back where it stood.',
    exportCityHint: 'Buildings and districts of the code city were moved. The file keeps their places by ids that contain their paths in the repository.',
    exportWithoutCity: 'Leave their places out',
    exportLevel: 'One level',
    exportPiece: 'One piece',
    exportWhich: 'Which one',
    exportPrepare: 'Prepare the file',
    exportReading: 'Reading models: {n} of {total}',
    exportWriting: 'Writing the file…',
    exportReady: 'Ready. Size: {size} MB. Triangles: {triangles}.',
    exportSave: 'Save the file',
    exportStop: 'Stop',
    exportFailed: 'The file could not be written. Try again.',
    exportOmitted: 'Left out of the file',
    exportNothingOmitted: 'Nothing is left out.',
    exportOmittedField: '{name}: {field}, because it is private',
    exportOmittedModel: '{name}: its 3D model could not be read, so it is a plain box',
    exportOmittedNames: 'Names of private objects around the office: {n}',
    exportOmittedFiles: '3D files of private objects around the office: {n}',
    exportOmittedTitles: 'Titles of sessions you cannot change: {n}',
    exportOmittedSessions: 'Sessions you are not in: {n}',
    exportOmittedCity: 'Places of moved code buildings and districts: {n}',
    exportOmittedCreation: '{name}: its 3D file could not be read, so its plinth is empty',
    twinField: TWIN_FIELD,

    levels: 'Levels',
    wholeBuilding: 'Whole building',
    ground: 'Ground floor',
    addLevel: 'Add a level on top',
    addBasement: 'Add a level below',
    levelName: 'Level {n}',
    basementName: 'Basement {n}',
    levelHeight: 'Height (m)',
    showLevel: 'Show {name}',
    moveUp: 'Move {name} up',
    moveDown: 'Move {name} down',
    levelNotEmpty: 'Pieces still on this level: {n}. Move them to another level first.',
    noMore: 'There is no room for more.',

    layers: 'Layers',
    layersHint: 'Put pieces on a layer to hide or lock them together.',
    addLayer: 'Add a layer',
    layerName: 'Layer {n}',
    nameOf: 'Name of {name}',
    layerVisible: 'Show {name}',
    layerLocked: 'Lock {name}',
    layerIsLocked: 'Unlock this layer to delete it.',
    deleteThis: 'Delete {name}',
    danger: 'Danger zone',
    presetsLocked: 'Some pieces are on a locked layer. Unlock it to start from a layout.',

    pieceActions: 'What to do with this piece',
    elevation: 'Height above its floor (m)',
    rotation: 'Turn (°)',
    scale: 'Scale (%)',
    level: 'Level',
    levelOfParent: 'It is on the level of the piece it is inside.',
    layer: 'Layer',
    noLayer: 'No layer',
    inside: 'Inside',
    notInside: 'Nothing',
    belongsTo: 'Belongs to',
    belongsToNobody: 'Nobody',
    belongsToUnknown: 'Somebody who is not in your lists',
    bindingsLoading: 'Loading your lists…',
    bindingsFailed: 'Some of your lists could not be loaded.',
    bindingKind: BINDING_KIND,
    enter: 'Enter',
    putInside: 'Put inside',
    takeOut: 'Take out',
    nesting: NESTING,
    pieceLocked: 'This piece, or one it is joined to, is on a locked layer. Unlock the layer to change it.',
} as const;

type Words<T> = { -readonly [Key in keyof T]: T[Key] extends string ? string : { [Code in keyof T[Key]]: string } };

/** Every word of {@link ROOM_STRUCTURE_LABELS_EN}, in the host's language. */
export type RoomStructureLabels = Words<typeof ROOM_STRUCTURE_LABELS_EN>;
