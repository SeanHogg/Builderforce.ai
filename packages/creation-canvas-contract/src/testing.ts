/** Test data the two sides of the board sync share (`@builderforce/creation-canvas-contract/testing`). Never imported by product code. */
import { UNNAMED_SESSION } from './boardName.js';

export { MOVED_TOWN_CASE } from './worldGround/movedTownCase.js';

/** One write of a board's header, as a device sends it, and what the API answers. `base`: the version it is made over. */
export interface BoardHeaderWrite {
  operation: 'create' | 'update';
  payload: Record<string, unknown>;
  base?: number;
  answer: string;
}

/** What the API holds for the board after the writes. `folder`: absent when nobody filed it. */
export interface StoredBoardHeader { version: number; title: string; mode: string; folder?: string }

export interface BoardHeaderCase {
  name: string;
  writes: readonly BoardHeaderWrite[];
  stored: StoredBoardHeader;
  /**
   * What an API from before "a header says what somebody set" does with the same writes, where that is something else: it takes the whole
   * header as it comes. Known, not wanted: a device that is newer than its API meets it until that API is deployed.
   */
  before?: { answers: readonly string[]; stored?: Pick<StoredBoardHeader, 'version' | 'title' | 'mode'> };
}

const create = (payload: Record<string, unknown>, answer = 'accepted'): BoardHeaderWrite => ({ operation: 'create', payload, answer });
const update = (payload: Record<string, unknown>, base = 1, answer = 'accepted'): BoardHeaderWrite => ({ operation: 'update', payload, base, answer });

const TITLE_REFUSED = 'rejected:canvas_board_title_invalid';
const STALE = 'conflict:base_version_conflict';
const TAKEN = 'conflict:entity_already_imported';

/** A board nobody had named, named by somebody else since: version 2. */
const NAMED_SINCE = [create({ title: UNNAMED_SESSION }), update({ title: 'Theirs', titleWas: null })];
const THEIRS = { version: 2, title: 'Theirs', mode: 'chat' };

/** What a device says that gives neither a name nor a folder, and knew none. An older client leaves the two former values out. */
const NOTHING = { title: UNNAMED_SESSION, titleWas: null, folderWas: null };

/** A board nobody had filed, put in a folder by somebody else since: version 2. */
const FILED_SINCE = [create({ title: UNNAMED_SESSION }), update({ ...NOTHING, folder: 'Theirs' })];
const IN_THEIRS = { version: 2, title: UNNAMED_SESSION, mode: 'chat', folder: 'Theirs' };

/** A folder is held to the rule of a name (`folderWas`). */
const REFILE_CASES: readonly BoardHeaderCase[] = [
  {
    name: 'a folder given behind a mode that changes nothing does not replace a folder chosen since',
    writes: [...FILED_SINCE, update({ ...NOTHING, mode: 'chat' }), update({ ...NOTHING, mode: 'chat', folder: 'Mine' }, 2, STALE)],
    stored: IN_THEIRS,
    before: { answers: ['accepted', 'accepted', STALE, 'accepted'], stored: { version: 3, title: UNNAMED_SESSION, mode: 'chat' } },
  },
  {
    name: 'a folder given after a mode was set over a folder not seen yet does not replace it',
    writes: [...FILED_SINCE, update({ ...NOTHING, mode: 'work' }), update({ ...NOTHING, mode: 'work', folder: 'Mine' }, 3, STALE)],
    stored: { ...IN_THEIRS, version: 3, mode: 'work' },
    before: { answers: ['accepted', 'accepted', STALE, STALE], stored: { version: 2, title: UNNAMED_SESSION, mode: 'chat' } },
  },
  {
    name: 'a board is not taken out of a folder its writer never saw',
    writes: [...FILED_SINCE, update({ ...NOTHING, folder: null, folderWas: 'Old' }, 2, STALE)],
    stored: IN_THEIRS,
    before: { answers: ['accepted', 'accepted', 'accepted'], stored: { version: 3, title: UNNAMED_SESSION, mode: 'chat' } },
  },
  {
    name: 'a folder that says it takes the place of the one the board is in replaces it, whatever its case',
    writes: [...FILED_SINCE, update({ ...NOTHING, folder: 'Mine', folderWas: 'theirs' }, 2)],
    stored: { ...IN_THEIRS, version: 3, folder: 'Mine' },
  },
  {
    name: 'a folder from a client that does not say what it takes the place of goes by the version alone',
    writes: [...FILED_SINCE, update({ title: UNNAMED_SESSION, folder: 'Mine' }, 2)],
    stored: { ...IN_THEIRS, version: 3, folder: 'Mine' },
  },
];

/** A client that is out already says nothing of the former name. It is answered as it always was, so a person who was asked still is. */
const OLDER_CLIENT_CASES: readonly BoardHeaderCase[] = [
  {
    name: 'from an older client, a mode that changes nothing over a name given since is a conflict, and the name behind it goes by the version',
    writes: [...NAMED_SINCE, update({ title: UNNAMED_SESSION, mode: 'chat' }, 1, STALE), update({ title: 'Mine', mode: 'chat' }, 2)],
    stored: { version: 3, title: 'Mine', mode: 'chat' },
  },
  {
    name: 'from an older client, a mode over a name given since is a conflict, and so is the name behind it',
    writes: [...NAMED_SINCE, update({ title: UNNAMED_SESSION, mode: 'work' }, 1, STALE), update({ title: 'Mine', mode: 'work' }, 3, STALE)],
    stored: THEIRS,
  },
  {
    name: 'from an older client, an unnamed create over a board somebody has named is a conflict, and the name behind it too',
    writes: [...NAMED_SINCE, create({ title: UNNAMED_SESSION }, TAKEN), update({ title: 'Mine' }, 1, STALE)],
    stored: THEIRS,
  },
  {
    name: 'from an older client, a header in a folder makes a version also when it changes nothing, and the name queued on that version is accepted',
    writes: [create({ title: 'Budget', folder: 'Work' }), update({ title: 'Budget', mode: 'chat', folder: 'Work' }), update({ title: 'Plans', mode: 'chat', folder: 'Work' }, 2)],
    stored: { version: 3, title: 'Plans', mode: 'chat', folder: 'Work' },
  },
];

/** A change that gives a name says which one it takes the place of (`titleWas`): a name its writer never saw is never replaced. */
const RENAME_CASES: readonly BoardHeaderCase[] = [
  {
    name: 'a name queued behind a mode that changes nothing does not replace a name given since',
    writes: [...NAMED_SINCE, update({ ...NOTHING, mode: 'chat' }), update({ title: 'Mine', titleWas: null, mode: 'chat' }, 2, STALE)],
    stored: THEIRS,
    before: { answers: ['accepted', 'accepted', STALE, 'accepted'], stored: { version: 3, title: 'Mine', mode: 'chat' } },
  },
  {
    name: 'a name given after a mode was set over a name not seen yet does not replace it',
    writes: [...NAMED_SINCE, update({ ...NOTHING, mode: 'work' }), update({ title: 'Mine', titleWas: null, mode: 'work' }, 3, STALE)],
    stored: { version: 3, title: 'Theirs', mode: 'work' },
    before: { answers: ['accepted', 'accepted', STALE, STALE], stored: THEIRS },
  },
  {
    name: 'of two names queued, neither replaces a name given since',
    writes: [...NAMED_SINCE, update({ title: 'Mine', titleWas: null }, 1, STALE), update({ title: 'Mine2', titleWas: 'Mine' }, 2, STALE)],
    stored: THEIRS,
    before: { answers: ['accepted', 'accepted', STALE, 'accepted'], stored: { version: 3, title: 'Mine2', mode: 'chat' } },
  },
  {
    name: 'a name given after an unnamed create was accepted over a named board does not replace it',
    writes: [...NAMED_SINCE, create(NOTHING), update({ title: 'Mine', titleWas: null }, 2, STALE)],
    stored: THEIRS,
    before: { answers: ['accepted', 'accepted', TAKEN, 'accepted'], stored: { version: 3, title: 'Mine', mode: 'chat' } },
  },
  {
    name: 'a mode sent with a name that is no longer the board\'s does not bring the old name back',
    writes: [...NAMED_SINCE, update({ title: 'Old', titleWas: 'Old', mode: 'work' }, 2, STALE)],
    stored: THEIRS,
    before: { answers: ['accepted', 'accepted', 'accepted'], stored: { version: 3, title: 'Old', mode: 'work' } },
  },
  {
    name: 'a name that says it takes the place of the one the board has replaces it',
    writes: [...NAMED_SINCE, update({ title: 'Mine', titleWas: 'Theirs' }, 2)],
    stored: { version: 3, title: 'Mine', mode: 'chat' },
  },
  {
    name: 'the name the board has already is accepted as it stands, whatever it was to take the place of',
    writes: [...NAMED_SINCE, update({ title: 'Theirs', titleWas: 'Old' }, 2)],
    stored: THEIRS,
  },
  {
    name: 'a name from a client that does not say what it takes the place of goes by the version alone',
    writes: [...NAMED_SINCE, update({ title: 'Mine' }, 2)],
    stored: { version: 3, title: 'Mine', mode: 'chat' },
  },
  {
    name: 'an empty former name is refused',
    writes: [create({ title: UNNAMED_SESSION }), update({ title: 'Mine', titleWas: '  ' }, 1, TITLE_REFUSED)],
    stored: { version: 1, title: UNNAMED_SESSION, mode: 'chat' },
    before: { answers: ['accepted', 'accepted'], stored: { version: 2, title: 'Mine', mode: 'chat' } },
  },
];

/** A board header's rules, as cases both the real API and the devices' fake of it are held to. */
export const BOARD_HEADER_CASES: readonly BoardHeaderCase[] = [
  {
    name: 'a board nobody named gets the default name and mode',
    writes: [create({ title: UNNAMED_SESSION })],
    stored: { version: 1, title: UNNAMED_SESSION, mode: 'chat' },
  },
  {
    name: 'a create with no title in it is a board nobody named',
    writes: [create({})],
    stored: { version: 1, title: UNNAMED_SESSION, mode: 'chat' },
    before: { answers: [TITLE_REFUSED] },
  },
  ...['Untitled board', 'Unbenannte Sitzung', 'Sesión sin título', 'Session sans titre', '未命名会话'].map((title): BoardHeaderCase => ({
    name: `a default name an older client sent (${title}) is no name`,
    writes: [create({ title })],
    stored: { version: 1, title: UNNAMED_SESSION, mode: 'chat' },
    before: { answers: ['accepted'], stored: { version: 1, title, mode: 'chat' } },
  })),
  {
    name: 'a mode set on a board nobody named leaves the name another device gave it',
    writes: [create({ title: 'Budget' }), update({ title: UNNAMED_SESSION, mode: 'work' })],
    stored: { version: 2, title: 'Budget', mode: 'work' },
    before: { answers: ['accepted', 'accepted'], stored: { version: 2, title: UNNAMED_SESSION, mode: 'work' } },
  },
  {
    name: 'a mode sent with no title leaves the name',
    writes: [create({ title: 'Budget' }), update({ mode: 'work' })],
    stored: { version: 2, title: 'Budget', mode: 'work' },
    before: { answers: ['accepted', TITLE_REFUSED], stored: { version: 1, title: 'Budget', mode: 'chat' } },
  },
  {
    name: 'a name sent with no mode leaves the mode',
    writes: [create({ title: 'Budget', mode: 'work' }), update({ title: 'Plans' })],
    stored: { version: 2, title: 'Plans', mode: 'work' },
    before: { answers: ['accepted', 'accepted'], stored: { version: 2, title: 'Plans', mode: 'chat' } },
  },
  {
    name: 'a header that says nothing of the folder leaves it',
    writes: [create({ title: 'Budget', folder: 'Work' }), update({ title: UNNAMED_SESSION, mode: 'work' })],
    stored: { version: 2, title: 'Budget', mode: 'work', folder: 'Work' },
    before: { answers: ['accepted', 'accepted'], stored: { version: 2, title: UNNAMED_SESSION, mode: 'work' } },
  },
  {
    name: 'a folder alone leaves the name and the mode',
    writes: [create({ title: 'Budget', mode: 'work' }), update({ title: UNNAMED_SESSION, folder: 'Work' })],
    stored: { version: 2, title: 'Budget', mode: 'work', folder: 'Work' },
    before: { answers: ['accepted', 'accepted'], stored: { version: 2, title: UNNAMED_SESSION, mode: 'chat' } },
  },
  {
    name: 'the whole header an older client sends replaces the whole header',
    writes: [create({ title: 'Budget', mode: 'work' }), update({ title: 'Plans', mode: 'chat', folder: 'Work' })],
    stored: { version: 2, title: 'Plans', mode: 'chat', folder: 'Work' },
  },
  {
    name: 'renamed to the default name, a board keeps the name it had',
    writes: [create({ title: 'Budget' }), update({ title: UNNAMED_SESSION })],
    stored: { version: 1, title: 'Budget', mode: 'chat' },
    before: { answers: ['accepted', 'accepted'], stored: { version: 2, title: UNNAMED_SESSION, mode: 'chat' } },
  },
  {
    name: 'an empty title is refused',
    writes: [create({ title: 'Budget' }), update({ title: '  ' }, 1, TITLE_REFUSED)],
    stored: { version: 1, title: 'Budget', mode: 'chat' },
  },
  {
    name: 'a second create that says the same is accepted as it stands',
    writes: [create({ title: 'Budget' }), create({ title: 'Budget', mode: 'chat' })],
    stored: { version: 1, title: 'Budget', mode: 'chat' },
  },
  {
    name: 'a second create that says something else is refused, and changes nothing',
    writes: [create({ title: 'Budget' }), create({ title: 'Plans' }, TAKEN)],
    stored: { version: 1, title: 'Budget', mode: 'chat' },
  },
  {
    name: 'a second create by somebody who set nothing is accepted as the board stands, also once it was changed',
    writes: [create({ title: 'Budget', folder: 'Work' }), update({ title: 'Plans', mode: 'work' }), create(NOTHING), create({ ...NOTHING, mode: 'chat' })],
    stored: { version: 2, title: 'Plans', mode: 'work', folder: 'Work' },
    before: { answers: ['accepted', 'accepted', TAKEN, TAKEN], stored: { version: 2, title: 'Plans', mode: 'work' } },
  },
  {
    name: 'a second create that sets only a mode sets it on the board as it is now',
    writes: [create({ title: 'Budget' }), update({ title: 'Plans' }), create({ ...NOTHING, mode: 'work' })],
    stored: { version: 3, title: 'Plans', mode: 'work' },
    before: { answers: ['accepted', 'accepted', TAKEN], stored: { version: 2, title: 'Plans', mode: 'chat' } },
  },
  {
    name: 'a mode alone is set on the board as it is now, whatever version it was set over',
    writes: [create({ title: 'Budget' }), update({ title: 'Plans' }), update({ ...NOTHING, mode: 'work' })],
    stored: { version: 3, title: 'Plans', mode: 'work' },
    before: { answers: ['accepted', 'accepted', STALE], stored: { version: 2, title: 'Plans', mode: 'chat' } },
  },
  {
    name: 'a header that changes nothing makes no version, in a folder either',
    writes: [create({ title: 'Budget', folder: 'Work' }), update({ title: 'Budget', titleWas: 'Budget' }), update({ title: 'Budget', titleWas: 'Budget', folder: 'Work', folderWas: 'Work' })],
    stored: { version: 1, title: 'Budget', mode: 'chat', folder: 'Work' },
    before: { answers: ['accepted', 'accepted', 'accepted'], stored: { version: 2, title: 'Budget', mode: 'chat' } },
  },
  {
    name: 'a second create that says the same is accepted as it stands, of its folder too',
    writes: [create({ title: 'Budget', folder: 'Work' }), create({ title: 'Budget' }), create({ title: 'Budget', folder: 'Work' })],
    stored: { version: 1, title: 'Budget', mode: 'chat', folder: 'Work' },
    before: { answers: ['accepted', 'accepted', TAKEN], stored: { version: 1, title: 'Budget', mode: 'chat' } },
  },
  {
    name: 'a change over an older version is a conflict',
    writes: [create({ title: 'Budget' }), update({ title: 'Plans' }), update({ title: 'Late' }, 1, STALE)],
    stored: { version: 2, title: 'Plans', mode: 'chat' },
  },
  {
    name: 'a change over a version the board does not have yet is a conflict',
    writes: [create({ title: 'Budget' }), update({ title: 'Early' }, 3, STALE)],
    stored: { version: 1, title: 'Budget', mode: 'chat' },
  },
  {
    name: 'a change that names no version is refused',
    writes: [create({ title: 'Budget' }), { operation: 'update', payload: { title: 'Plans' }, answer: 'rejected:base_version_required' }],
    stored: { version: 1, title: 'Budget', mode: 'chat' },
  },
  ...RENAME_CASES,
  ...REFILE_CASES,
  ...OLDER_CLIENT_CASES,
];
