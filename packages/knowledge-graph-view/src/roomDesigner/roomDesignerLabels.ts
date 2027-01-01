/**
 * The Room designer's English words (the web catalog's `creationCanvas.surface.room.design`, word for word), and the ONE way a host
 * with a flat key → string lookup (the VS Code label bundle) turns them into its own: every string by `<prefix>.<key>`, the
 * layouts and kinds by `<prefix>.layout.<id>` / `<prefix>.kind.<kind>`, the English as the fallback.
 */

import type { RoomDesignerLabels } from './roomDesignerTypes';
import { ROOM_STRUCTURE_LABELS_EN } from './roomStructureLabels';

const plural = (n: number, one: string, other: string) => `${n} ${n === 1 ? one : other}`;

export const ROOM_DESIGNER_LABELS_EN: RoomDesignerLabels = {
    ...ROOM_STRUCTURE_LABELS_EN,
    rail: 'Room designer',
    rooms: 'This room',
    summary: ({ seats, pieces, area }) => `${seats === 0 ? 'No seats' : plural(seats, 'seat', 'seats')} · ${plural(pieces, 'piece', 'pieces')} · ${area} m²`,
    standupNote: 'This is the standup room every session starts in. Pick a layout or add a piece and it becomes this session’s own room.',
    meetHere: 'Meet here',
    meetingHere: 'Meeting here',
    presets: 'Start from',
    presetHint: 'A layout replaces the furniture in this room. Undo brings it back.',
    layout: { standup: 'Standup room', boardroom: 'Boardroom', kitchen: 'Office kitchen', openPlan: 'Open floor plan', custom: 'Custom room' },
    furniture: 'Add furniture',
    kind: {
        tableRound: 'Round table', tableLong: 'Long table', desk: 'Desk', counter: 'Counter', chair: 'Chair', stool: 'Stool', sofa: 'Sofa',
        partition: 'Partition', whiteboard: 'Whiteboard', screen: 'Screen', poster: 'Poster', shelf: 'Shelf', fridge: 'Fridge',
        plant: 'Plant', lamp: 'Lamp', rug: 'Rug', model: 'Your model',
    },
    uploadModel: 'Upload a 3D model',
    uploadModelHint: 'STL, OBJ, glTF, GLB or STEP. Pieces can stand anywhere in the world: drag them out of HQ.',
    uploading: 'Uploading…',
    uploadFailed: 'The upload did not go through. Try again.',
    uploadNeedsAccount: 'Nothing was added: uploaded files are kept in your workspace. Sign in, then try again.',
    selected: 'Selected piece',
    noSelection: 'Click a piece in the world to pick it up. Drag to move it, R to turn it, Delete to remove it.',
    rotateLeft: 'Turn left',
    rotateRight: 'Turn right',
    pieceWidth: 'Width',
    pieceHeight: 'Height',
    pieceDepth: 'Depth',
    color: 'Colour',
    resetColor: 'Default colour',
    image: 'Picture',
    imagePlaceholder: 'https://… an image to show on it',
    uploadImage: 'Upload a picture',
    clearImage: 'Remove picture',
    imageRefused: 'This address cannot be used. Enter one that starts with https://.',
    remove: 'Remove piece',
    room: 'Walls and floor',
    floorWidth: 'Floor width (m)',
    floorDepth: 'Floor depth (m)',
    wallHeight: 'Wall height (m)',
    floorColor: 'Floor colour',
    wallColor: 'Wall colour',
    resetColors: 'Default colours',
    share: 'Share this room',
    download: 'Download design',
    uploadDesign: 'Upload design',
    uploadDesignFailed: 'That file is not a room design.',
    uploadDesignTooBig: 'That file is too big to be a room design.',
    newerVersion: 'This room was saved by a newer version, so it can only be viewed here. Update to change it.',
    sell: 'Sell in the marketplace',
    sellHint: 'Other teams install a copy of this room and meet in it.',
    saveFirst: 'Change anything in the room and it becomes a design you can sell.',
};

/**
 * The labels through a host's flat lookup (`lookup(key, englishFallback)`), keyed `<prefix>.<name>` and, for a group of words (the
 * layouts, the kinds, the refusals), `<prefix>.<group>.<id>`. A host whose catalog knows plurals gives its own `summary`.
 */
export function roomDesignerLabelsFrom(
    lookup: (key: string, fallback: string) => string, prefix: string, summary: RoomDesignerLabels['summary'] = summaryFrom(lookup, prefix),
): RoomDesignerLabels {
    const words = (group: object, at: string): Record<string, unknown> => Object.fromEntries(Object.entries(group).flatMap<[string, unknown]>(([id, word]: [string, unknown]) =>
        typeof word === 'string' ? [[id, lookup(`${at}.${id}`, word)]] : typeof word === 'object' && word ? [[id, words(word, `${at}.${id}`)]] : []));
    return { ...words(ROOM_DESIGNER_LABELS_EN, prefix), summary } as RoomDesignerLabels;
}

/** The summary's words, keyed `<prefix>.summary.<form>`: a flat bundle has no plural rules, so it carries none / one / many forms. */
export const ROOM_SUMMARY_FORMS_EN = {
    noSeats: 'No seats',
    seat: '{n} seat',
    seats: '{n} seats',
    piece: '{n} piece',
    pieces: '{n} pieces',
    area: '{area} m²',
} as const;

function summaryFrom(lookup: (key: string, fallback: string) => string, prefix: string): RoomDesignerLabels['summary'] {
    const form = (name: keyof typeof ROOM_SUMMARY_FORMS_EN) => lookup(`${prefix}.summary.${name}`, ROOM_SUMMARY_FORMS_EN[name]);
    const count = (n: number, one: string, other: string) => (n === 1 ? one : other).replace('{n}', String(n));
    return ({ seats, pieces, area }) => [
        seats === 0 ? form('noSeats') : count(seats, form('seat'), form('seats')),
        count(pieces, form('piece'), form('pieces')),
        form('area').replace('{area}', String(area)),
    ].join(' · ');
}
