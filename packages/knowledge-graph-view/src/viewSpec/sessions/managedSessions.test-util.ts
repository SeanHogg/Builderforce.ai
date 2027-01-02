/** A host whose sessions can be changed, for tests: two on the ground (`1` Plan, entered, and `2` Launch) and one off it (`3` Old). */
import { vi } from 'vitest';
import type { PlacedSessionArea, SessionContents } from '@builderforce/creation-canvas-contract';
import { laySessions, type SessionToLay } from '../../stage/world/sessions/sessionGround';
import { SessionDesk } from './sessionDesk';
import type { SessionManagement } from './sessionManagement';
import type { WorldSessionEntry, WorldSessions } from './worldSessions';

type Row = SessionToLay & Pick<WorldSessionEntry, 'needsYou' | 'running' | 'canEdit'>;
const row = (id: string, title: string, worldArea: Row['worldArea'] = null): Row =>
    ({ id, title, createdAt: `2027-01-0${id}`, worldArea, objectCount: 1, extent: null, needsYou: 0, running: false, canEdit: true });

/** All of them are in `2`; only Ann is in the others. */
const PEOPLE = [{ id: 'ann', name: 'Ann' }, { id: 'bob', name: 'Bob' }, { id: 'cam', name: null }];

const contentsOf = (id: string): SessionContents => ({
    id, title: `Session ${id}`, stamp: `stamp-${id}`, objects: [{ id: `mail-${id}`, title: `Mail ${id}`, kind: 'email' }],
    messages: 4, links: 2, agents: [{ ref: 'a', name: 'Ada' }], people: PEOPLE.slice(0, id === '2' ? 3 : 1), running: false, canEdit: true, canDelete: true,
});

/** `patch`: what one of the entries says instead. */
export function managedSessions(patch: Readonly<Record<string, Partial<WorldSessionEntry>>> = {}) {
    const done = async () => ({ ok: true }) as const;
    const manage = {
        desk: new SessionDesk(),
        create: vi.fn<SessionManagement['create']>(async () => ({ ok: true, id: 'new' })),
        rename: vi.fn<SessionManagement['rename']>(done),
        contents: vi.fn<SessionManagement['contents']>(async (id) => contentsOf(id)),
        merge: vi.fn<SessionManagement['merge']>(async () => ({ ok: true, mergeId: 'm1' })),
        unmerge: vi.fn<SessionManagement['unmerge']>(done),
        archive: vi.fn<SessionManagement['archive']>(done),
        unarchive: vi.fn<SessionManagement['unarchive']>(done),
        remove: vi.fn<SessionManagement['remove']>(done),
        restore: vi.fn<SessionManagement['restore']>(done),
        openChat: vi.fn<SessionManagement['openChat']>(),
        openObject: vi.fn<NonNullable<SessionManagement['openObject']>>(),
    };
    const list: WorldSessionEntry[] = laySessions([row('1', 'Plan'), row('2', 'Launch'), row('3', 'Old', { off: true })]).map((entry) => ({ ...entry, ...patch[entry.id] }));
    return { list, entered: '1' as string | null, taken: [], enter: vi.fn<WorldSessions['enter']>(), setArea: vi.fn<WorldSessions['setArea']>(done), manage };
}

/** Where a session of `managedSessions` stands. */
export function areaOf(sessions: Pick<WorldSessions, 'list'>, id: string): PlacedSessionArea {
    const stand = sessions.list.find((entry) => entry.id === id)?.stand;
    if (stand?.on !== 'ground') throw new Error(`Session ${id} is not on the ground`);
    return stand.area;
}

/** Lets what the host was asked be answered. */
export const answered = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });
